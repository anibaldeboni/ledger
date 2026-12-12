package domain

import (
	"math"
)

const (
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
	var selected ChannelCosts
	if in.Pricing.Marketplace != nil {
		selected = calculateMarketplace(prod, in, *in.Pricing.Marketplace)
	} else {
		selected = calculateDirect(prod, in)
	}
	if configErr != "" {
		selected.Error = configErr
	}
	costs.Selected = selected
	costs.Channels = []ChannelCosts{selected}
	return costs
}
