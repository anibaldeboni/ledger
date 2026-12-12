package domain

import (
	"math"
	"strings"
)

const (
	maxTierIterations = 10
	// moneyScale keeps fractional cents during production-cost math and rounds
	// to Cents only when a value is exposed or used in a fee comparison.
	moneyScale int64 = 10000
)

// FilamentUsage é um filamento usado no cálculo: preço, peso e tempo.
type FilamentUsage struct {
	PricePerKg Cents   // centavos por kg
	WeightG    float64 // gramas
	TimeHours  float64 // horas
}

// FixedCost é um custo fixo aplicado ao cálculo (acabamento/embalagem).
type FixedCost struct {
	CategoryName string
	Value        Cents
}

// CalcInput reúne as entradas do cálculo de um orçamento.
type CalcInput struct {
	PrinterPowerW      float64
	PrinterPurchase    Cents
	PrinterResale      Cents
	LifespanHours      float64
	MaintenancePerHour Cents
	KwhPrice           Cents
	Filaments          []FilamentUsage
	FixedCosts         []FixedCost
	MarginPercent      BasisPoints
	FinalPrice         Cents // > 0 calcula o detalhamento nesse preço (margem inversa)
	Pricing            PricingSnapshot
	AvailableChannels  []ChannelSnapshot
}

// Costs é o detalhamento de custos e preço do orçamento.
type Costs struct {
	Filament          Cents          `json:"filament"`
	Energy            Cents          `json:"energy"`
	Amortization      Cents          `json:"amortization"`
	Maintenance       Cents          `json:"maintenance"`
	Extras            Cents          `json:"extras"`
	Failure           Cents          `json:"failure"`
	MEIDas            Cents          `json:"meiDas"`
	ProductionCost    Cents          `json:"productionCost"`
	Credit            Cents          `json:"credit"`
	NetProductionCost Cents          `json:"netProductionCost"`
	Selected          ChannelCosts   `json:"selected"`
	Channels          []ChannelCosts `json:"channels"`
}

// ChannelCosts é o resultado de um canal de venda.
type ChannelCosts struct {
	ID                int64                `json:"id"`
	MarketplaceID     int64                `json:"marketplaceId,omitempty"`
	Name              string               `json:"name"`
	Commission        Cents                `json:"commission"`
	FixedFee          Cents                `json:"fixedFee"`
	Freight           Cents                `json:"freight"`
	Das               Cents                `json:"das"`
	CBS               Cents                `json:"cbs"`
	IBS               Cents                `json:"ibs"`
	Taxes             Cents                `json:"taxes"`
	Profit            Cents                `json:"profit"`
	FinalPrice        Cents                `json:"finalPrice"`
	MarginPercent     BasisPoints          `json:"marginPercent"`
	RealMarginPercent BasisPoints          `json:"realMarginPercent"`
	FixedFeePercent   BasisPoints          `json:"fixedFeePercent"`
	FixedFeeWarning   bool                 `json:"fixedFeeWarning"`
	TierThreshold     *Cents               `json:"tierThreshold,omitempty"`
	FeeItems          []ItemTarifa         `json:"feeItems,omitempty"`
	Warnings          []MarketplaceWarning `json:"warnings,omitempty"`
	Error             string               `json:"error"`
}

type productionResult struct {
	filament          Cents
	energy            Cents
	amortization      Cents
	maintenance       Cents
	extras            Cents
	failure           Cents
	meiDas            Cents
	productionCost    Cents
	credit            Cents
	netProductionCost Cents
	netMicro          int64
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
	if in.Pricing.Marketplace != nil {
		selected := calculateMarketplace(prod, in, *in.Pricing.Marketplace)
		if configErr != "" {
			selected.Error = configErr
		}
		costs.Selected = selected
		costs.Channels = []ChannelCosts{selected}
		return costs
	}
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

func secondsFromHours(hours float64) int64 {
	if hours <= 0 || math.IsNaN(hours) || math.IsInf(hours, 0) {
		return 0
	}
	return int64(math.Round(hours * 3600))
}

func gramsToMilligrams(grams float64) int64 {
	if grams <= 0 || math.IsNaN(grams) || math.IsInf(grams, 0) {
		return 0
	}
	return int64(math.Round(grams * 1000))
}

func wattsToMilliwatts(watts float64) int64 {
	if watts <= 0 || math.IsNaN(watts) || math.IsInf(watts, 0) {
		return 0
	}
	return int64(math.Round(watts * 1000))
}

func microToCents(micro int64) Cents {
	return Cents(RoundDiv(micro, moneyScale))
}

func productionCosts(in CalcInput) productionResult {
	var materialMicro, totalSeconds int64
	for _, f := range in.Filaments {
		milligrams := gramsToMilligrams(f.WeightG)
		materialMicro += int64(f.PricePerKg) * milligrams * moneyScale / 1_000_000
		totalSeconds += secondsFromHours(f.TimeHours)
	}

	milliwatts := wattsToMilliwatts(in.PrinterPowerW)
	energyMicro := MulDiv(milliwatts*totalSeconds, int64(in.KwhPrice)*moneyScale, 3_600_000_000)

	var amortizationMicro int64
	if netLoss := int64(in.PrinterPurchase) - int64(in.PrinterResale); netLoss > 0 {
		if lifespanSeconds := secondsFromHours(in.LifespanHours); lifespanSeconds > 0 {
			amortizationMicro = MulDiv(netLoss*totalSeconds, moneyScale, lifespanSeconds)
		}
	}

	maintenanceMicro := MulDiv(int64(in.MaintenancePerHour)*totalSeconds, moneyScale, 3600)

	failureRate := int64(in.Pricing.FailureRate)
	if failureRate < 0 {
		failureRate = 0
	}
	failureMicro := MulDiv(materialMicro+energyMicro+amortizationMicro+maintenanceMicro, failureRate, BasisPointsScale)

	var extrasMicro int64
	for _, fc := range in.FixedCosts {
		extrasMicro += int64(fc.Value) * moneyScale
	}

	var meiDasMicro int64
	if in.Pricing.TaxesEnabled && in.Pricing.Regime == RegimeMEI {
		if productiveSeconds := secondsFromHours(in.Pricing.ProductiveHoursMonth); productiveSeconds > 0 {
			meiDasMicro = MulDiv(int64(in.Pricing.DasMonthlyMEI)*totalSeconds, moneyScale, productiveSeconds)
		}
	}

	productionMicro := materialMicro + energyMicro + amortizationMicro + maintenanceMicro + failureMicro + extrasMicro + meiDasMicro

	var creditMicro int64
	if in.Pricing.TaxesEnabled && in.Pricing.Regime == RegimeSimples && in.Pricing.HybridEnabled {
		base := materialMicro + energyMicro
		creditMicro = MulDiv(base, int64(in.Pricing.InputCreditPercent), BasisPointsScale)
		if creditMicro < 0 {
			creditMicro = 0
		}
		if creditMicro > base {
			creditMicro = base
		}
	}

	netMicro := productionMicro - creditMicro
	if netMicro < 0 {
		netMicro = 0
	}

	return productionResult{
		filament:          microToCents(materialMicro),
		energy:            microToCents(energyMicro),
		amortization:      microToCents(amortizationMicro),
		maintenance:       microToCents(maintenanceMicro),
		extras:            microToCents(extrasMicro),
		failure:           microToCents(failureMicro),
		meiDas:            microToCents(meiDasMicro),
		productionCost:    microToCents(productionMicro),
		credit:            microToCents(creditMicro),
		netProductionCost: microToCents(netMicro),
		netMicro:          netMicro,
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
		if nextFee == fee && nextFreight == freight {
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

func channelResult(prod productionResult, in CalcInput, channel ChannelSnapshot, price, fee, freight Cents, tier *SalesChannelTier) ChannelCosts {
	p := in.Pricing
	commission := ApplyBP(price, channel.CommissionPercent)

	var das, cbs, ibs Cents
	if p.TaxesEnabled {
		switch p.Regime {
		case RegimeSimples:
			if p.HybridEnabled {
				cRate, iRate := p.EffectiveCBIRates()
				base := Cents(RoundDiv(int64(price)*BasisPointsScale, BasisPointsScale+int64(cRate)+int64(iRate)))
				das = ApplyBP(base, p.ReducedDasRate)
				cbs = ApplyBP(base, cRate)
				ibs = ApplyBP(base, iRate)
			} else {
				das = ApplyBP(price, p.FiscalRate)
			}
		}
	}
	taxes := das + cbs + ibs
	profit := price - prod.netProductionCost - fee - freight - commission - taxes

	margin := in.MarginPercent
	if in.FinalPrice > 0 {
		if p.TaxesEnabled && p.Regime == RegimeSimples && p.HybridEnabled {
			cRate, iRate := p.EffectiveCBIRates()
			base := Cents(RoundDiv(int64(price)*BasisPointsScale, BasisPointsScale+int64(cRate)+int64(iRate)))
			if base > 0 {
				margin = BasisPoints(RoundDiv(int64(profit)*BasisPointsScale, int64(base)))
			}
		} else if price > 0 {
			margin = BasisPoints(RoundDiv(int64(profit)*BasisPointsScale, int64(price)))
		}
	}

	realMargin := BasisPoints(0)
	if price > 0 {
		realMargin = BasisPoints(RoundDiv(int64(profit)*BasisPointsScale, int64(price)))
	}
	fixedFeePercent := BasisPoints(0)
	if price > 0 {
		fixedFeePercent = BasisPoints(RoundDiv(int64(fee)*BasisPointsScale, int64(price)))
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
		FixedFeeWarning:   fixedFeePercent > 3000,
	}
	if tier != nil {
		threshold := tier.Threshold
		cc.TierThreshold = &threshold
	}
	return cc
}

func forwardPrice(prod productionResult, in CalcInput, channel ChannelSnapshot, fee, freight Cents) (Cents, bool) {
	p := in.Pricing
	margin := int64(in.MarginPercent)
	commission := int64(channel.CommissionPercent)
	nMicro := prod.netMicro + (int64(fee)+int64(freight))*moneyScale

	denominator := int64(BasisPointsScale) - margin - commission
	if p.TaxesEnabled {
		switch p.Regime {
		case RegimeSimples:
			if p.HybridEnabled {
				cRate, iRate := p.EffectiveCBIRates()
				fraction := RoundDiv((margin+int64(p.ReducedDasRate)+int64(cRate)+int64(iRate))*BasisPointsScale, BasisPointsScale+int64(cRate)+int64(iRate))
				denominator = BasisPointsScale - commission - fraction
			} else {
				denominator = BasisPointsScale - margin - commission - int64(p.FiscalRate)
			}
		}
	}
	if denominator <= 0 {
		return 0, false
	}
	price := Cents(RoundDiv(nMicro*BasisPointsScale, denominator*moneyScale))
	if price <= 0 {
		return 0, false
	}
	return price, true
}

func resolveChannel(channel ChannelSnapshot, price Cents) (fee, freight Cents, tier *SalesChannelTier) {
	fee, freight = channel.FixedFee, channel.SellerFreight
	for i := range channel.Tiers {
		t := &channel.Tiers[i]
		if price >= t.Threshold && (tier == nil || t.Threshold > tier.Threshold) {
			tier = t
		}
	}
	if tier != nil {
		fee, freight = tier.FixedFee, tier.SellerFreight
	}
	return fee, freight, tier
}

func mostExpensiveOption(channel ChannelSnapshot) (fee, freight Cents, tier *SalesChannelTier) {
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
