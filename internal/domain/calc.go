package domain

import (
	"math"
	"strings"
)

const (
	maxTierIterations = 10
	tierEpsilon       = 1e-9
)

// FilamentUsage é um filamento usado no cálculo: preço, peso e tempo.
type FilamentUsage struct {
	PricePerKg float64 // R$/kg
	WeightG    float64 // gramas
	TimeHours  float64 // horas
}

// FixedCost é um custo fixo aplicado ao cálculo (acabamento/embalagem).
type FixedCost struct {
	CategoryName string
	Value        float64
}

// CalcInput reúne as entradas do cálculo de um orçamento.
type CalcInput struct {
	PrinterPowerW      float64
	PrinterPurchase    float64
	PrinterResale      float64
	LifespanHours      float64
	MaintenancePerHour float64
	KwhPrice           float64
	Filaments          []FilamentUsage
	FixedCosts         []FixedCost
	MarginPercent      float64
	FinalPrice         float64 // > 0 calcula o detalhamento nesse preço (margem inversa)
	Pricing            PricingSnapshot
	AvailableChannels  []ChannelSnapshot
}

// Costs é o detalhamento de custos e preço do orçamento.
type Costs struct {
	Filament          float64        `json:"filament"`
	Energy            float64        `json:"energy"`
	Amortization      float64        `json:"amortization"`
	Maintenance       float64        `json:"maintenance"`
	Extras            float64        `json:"extras"`
	Failure           float64        `json:"failure"`
	MEIDas            float64        `json:"meiDas"`
	ProductionCost    float64        `json:"productionCost"`
	Credit            float64        `json:"credit"`
	NetProductionCost float64        `json:"netProductionCost"`
	Selected          ChannelCosts   `json:"selected"`
	Channels          []ChannelCosts `json:"channels"`
}

// ChannelCosts é o resultado de um canal de venda.
type ChannelCosts struct {
	ID                int64    `json:"id"`
	Name              string   `json:"name"`
	Commission        float64  `json:"commission"`
	FixedFee          float64  `json:"fixedFee"`
	Freight           float64  `json:"freight"`
	Das               float64  `json:"das"`
	CBS               float64  `json:"cbs"`
	IBS               float64  `json:"ibs"`
	Taxes             float64  `json:"taxes"`
	Profit            float64  `json:"profit"`
	FinalPrice        float64  `json:"finalPrice"`
	MarginPercent     float64  `json:"marginPercent"`
	RealMarginPercent float64  `json:"realMarginPercent"`
	FixedFeePercent   float64  `json:"fixedFeePercent"`
	FixedFeeWarning   bool     `json:"fixedFeeWarning"`
	TierThreshold     *float64 `json:"tierThreshold,omitempty"`
	Error             string   `json:"error"`
}

type productionResult struct {
	filament          float64
	energy            float64
	amortization      float64
	maintenance       float64
	extras            float64
	failure           float64
	meiDas            float64
	productionCost    float64
	credit            float64
	netProductionCost float64
}

// Calculate avalia as regras de custo de produção, impostos e canais de venda.
// O erro de negócio (denominador inválido/configuração fiscal ausente) fica em
// Selected.Error para que a comparação entre canais continue disponível.
func Calculate(in CalcInput) Costs {
	prod := productionCosts(in)
	costs := Costs{
		Filament:          prod.filament,
		Energy:            prod.energy,
		Amortization:      prod.amortization,
		Maintenance:       prod.maintenance,
		Extras:            prod.extras,
		Failure:           prod.failure,
		MEIDas:            prod.meiDas,
		ProductionCost:    prod.productionCost,
		Credit:            prod.credit,
		NetProductionCost: prod.netProductionCost,
	}

	configErr := validatePricing(in.Pricing)
	selected := calculateChannel(prod, in, in.Pricing.Channel)
	if configErr != "" {
		selected.Error = configErr
	}
	costs.Selected = selected

	seen := make(map[int64]bool, len(in.AvailableChannels))
	costs.Channels = make([]ChannelCosts, 0, len(in.AvailableChannels))
	for _, channel := range in.AvailableChannels {
		if seen[channel.ID] {
			continue
		}
		seen[channel.ID] = true
		cc := calculateChannel(prod, in, channel)
		if configErr != "" {
			cc.Error = configErr
		}
		costs.Channels = append(costs.Channels, cc)
	}
	return costs
}

func productionCosts(in CalcInput) productionResult {
	var material, totalTime float64
	for _, f := range in.Filaments {
		material += (f.PricePerKg / 1000.0) * f.WeightG
		totalTime += f.TimeHours
	}

	energy := (in.PrinterPowerW * totalTime) / 1000.0 * in.KwhPrice

	var amortization float64
	if netLoss := in.PrinterPurchase - in.PrinterResale; netLoss > 0 && in.LifespanHours > 0 {
		amortization = (netLoss / in.LifespanHours) * totalTime
	}

	maintenance := in.MaintenancePerHour * totalTime

	failureRate := in.Pricing.FailureRate
	if failureRate < 0 {
		failureRate = 0
	}
	failure := (material + energy + amortization + maintenance) * failureRate

	var extras float64
	for _, fc := range in.FixedCosts {
		extras += fc.Value
	}

	var meiDas float64
	if in.Pricing.TaxesEnabled && in.Pricing.Regime == RegimeMEI && in.Pricing.ProductiveHoursMonth > 0 {
		meiDas = (in.Pricing.DasMonthlyMEI / in.Pricing.ProductiveHoursMonth) * totalTime
	}

	productionCost := material + energy + amortization + maintenance + failure + extras + meiDas

	var credit float64
	if in.Pricing.TaxesEnabled && in.Pricing.Regime == RegimeSimples && in.Pricing.HybridEnabled {
		base := material + energy
		credit = base * in.Pricing.InputCreditPercent
		if credit < 0 {
			credit = 0
		}
		if credit > base {
			credit = base
		}
	}

	net := productionCost - credit
	if net < 0 {
		net = 0
	}

	return productionResult{
		filament:          material,
		energy:            energy,
		amortization:      amortization,
		maintenance:       maintenance,
		extras:            extras,
		failure:           failure,
		meiDas:            meiDas,
		productionCost:    productionCost,
		credit:            credit,
		netProductionCost: net,
	}
}

func calculateChannel(prod productionResult, in CalcInput, channel ChannelSnapshot) ChannelCosts {
	if strings.TrimSpace(channel.Name) == "" && channel.ID == 0 {
		channel.Name = "Venda direta"
	}

	if in.FinalPrice > 0 {
		fee, freight, tier := resolveChannel(channel, in.FinalPrice)
		return channelResult(prod, in, channel, in.FinalPrice, fee, freight, tier)
	}

	fee, freight := channel.FixedFee, channel.SellerFreight
	var tier *SalesChannelTier
	for i := 0; i < maxTierIterations; i++ {
		price, ok := forwardPrice(prod, in, channel, fee, freight)
		if !ok {
			return ChannelCosts{ID: channel.ID, Name: channel.Name, Error: DenominatorError}
		}
		nextFee, nextFreight, nextTier := resolveChannel(channel, price)
		if nearlyEqual(nextFee, fee) && nearlyEqual(nextFreight, freight) {
			return channelResult(prod, in, channel, price, nextFee, nextFreight, nextTier)
		}
		fee, freight, tier = nextFee, nextFreight, nextTier
	}

	// Oscilou: usa a opção mais cara entre a base e as faixas, para não subprecificar.
	fee, freight, tier = mostExpensiveOption(channel)
	price, ok := forwardPrice(prod, in, channel, fee, freight)
	if !ok {
		return ChannelCosts{ID: channel.ID, Name: channel.Name, Error: DenominatorError}
	}
	return channelResult(prod, in, channel, price, fee, freight, tier)
}

func channelResult(prod productionResult, in CalcInput, channel ChannelSnapshot, price, fee, freight float64, tier *SalesChannelTier) ChannelCosts {
	p := in.Pricing
	commission := price * channel.CommissionPercent

	var das, cbs, ibs float64
	if p.TaxesEnabled {
		switch p.Regime {
		case RegimeSimples:
			if p.HybridEnabled {
				cRate, iRate := p.EffectiveCBIRates()
				base := price / (1 + cRate + iRate)
				das = base * p.ReducedDasRate
				cbs = base * cRate
				ibs = base * iRate
			} else {
				das = price * p.FiscalRate
			}
		}
	}
	taxes := das + cbs + ibs
	profit := price - prod.netProductionCost - fee - freight - commission - taxes

	margin := in.MarginPercent
	if in.FinalPrice > 0 {
		if p.TaxesEnabled && p.Regime == RegimeSimples && p.HybridEnabled {
			cRate, iRate := p.EffectiveCBIRates()
			base := price / (1 + cRate + iRate)
			margin = profit / base * 100
		} else {
			margin = profit / price * 100
		}
	}

	realMargin := 0.0
	if price > 0 {
		realMargin = profit / price * 100
	}
	fixedFeePercent := 0.0
	if price > 0 {
		fixedFeePercent = fee / price * 100
	}

	cc := ChannelCosts{
		ID:                channel.ID,
		Name:              channel.Name,
		Commission:        commission,
		FixedFee:          fee,
		Freight:           freight,
		Das:               das,
		CBS:               cbs,
		IBS:               ibs,
		Taxes:             taxes,
		Profit:            profit,
		FinalPrice:        price,
		MarginPercent:     margin,
		RealMarginPercent: realMargin,
		FixedFeePercent:   fixedFeePercent,
		FixedFeeWarning:   fixedFeePercent > 30,
	}
	if tier != nil {
		threshold := tier.Threshold
		cc.TierThreshold = &threshold
	}
	return cc
}

func forwardPrice(prod productionResult, in CalcInput, channel ChannelSnapshot, fee, freight float64) (float64, bool) {
	p := in.Pricing
	margin := in.MarginPercent / 100
	commission := channel.CommissionPercent
	n := prod.netProductionCost + fee + freight

	denominator := 1 - (margin + commission)
	if p.TaxesEnabled {
		switch p.Regime {
		case RegimeSimples:
			if p.HybridEnabled {
				cRate, iRate := p.EffectiveCBIRates()
				denominator = 1 - (commission + (margin+p.ReducedDasRate+cRate+iRate)/(1+cRate+iRate))
			} else {
				denominator = 1 - (margin + commission + p.FiscalRate)
			}
		}
	}
	if denominator <= 0 {
		return 0, false
	}
	return n / denominator, true
}

func resolveChannel(channel ChannelSnapshot, price float64) (fee, freight float64, tier *SalesChannelTier) {
	fee, freight = channel.FixedFee, channel.SellerFreight
	for i := range channel.Tiers {
		t := &channel.Tiers[i]
		if price+tierEpsilon >= t.Threshold && (tier == nil || t.Threshold > tier.Threshold) {
			tier = t
		}
	}
	if tier != nil {
		fee, freight = tier.FixedFee, tier.SellerFreight
	}
	return fee, freight, tier
}

func mostExpensiveOption(channel ChannelSnapshot) (fee, freight float64, tier *SalesChannelTier) {
	fee, freight = channel.FixedFee, channel.SellerFreight
	best := fee + freight
	for i := range channel.Tiers {
		t := &channel.Tiers[i]
		if sum := t.FixedFee + t.SellerFreight; sum > best {
			fee, freight, tier, best = t.FixedFee, t.SellerFreight, t, sum
		}
	}
	return fee, freight, tier
}

func nearlyEqual(a, b float64) bool {
	return math.Abs(a-b) < tierEpsilon
}
