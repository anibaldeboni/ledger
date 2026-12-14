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

const (
	maxCalcSeconds    int64 = 1 << 50
	maxCalcMilligrams int64 = 1 << 50
	maxCalcMilliwatts int64 = 1 << 50
)

func roundedClamped(value, scale float64, maxValue int64) int64 {
	if value <= 0 || math.IsNaN(value) || math.IsInf(value, 0) {
		return 0
	}
	scaled := math.Round(value * scale)
	if math.IsInf(scaled, 0) || scaled >= float64(maxValue) {
		return maxValue
	}
	return int64(scaled)
}

func secondsFromHours(hours float64) int64 {
	return roundedClamped(hours, 3600, maxCalcSeconds)
}

func gramsToMilligrams(grams float64) int64 {
	return roundedClamped(grams, 1000, maxCalcMilligrams)
}

func wattsToMilliwatts(watts float64) int64 {
	return roundedClamped(watts, 1000, maxCalcMilliwatts)
}

func microToCents(micro int64) Cents {
	return Cents(RoundDiv(micro, moneyScale))
}

func productionCosts(in CalcInput) productionResult {
	var materialMicro, totalSeconds int64
	for _, f := range in.Filaments {
		milligrams := gramsToMilligrams(f.WeightG)
		materialMicro = satAdd(materialMicro, mulDivTruncAll(1_000_000, int64(f.PricePerKg), milligrams, moneyScale))
		totalSeconds = satAdd(totalSeconds, secondsFromHours(f.TimeHours))
	}

	milliwatts := wattsToMilliwatts(in.PrinterPowerW)
	energyMicro := mulDivAll(3_600_000_000, milliwatts, totalSeconds, int64(in.KwhPrice), moneyScale)

	var amortizationMicro int64
	if netLoss := satSub(int64(in.PrinterPurchase), int64(in.PrinterResale)); netLoss > 0 {
		if lifespanSeconds := secondsFromHours(in.LifespanHours); lifespanSeconds > 0 {
			amortizationMicro = mulDivAll(lifespanSeconds, netLoss, totalSeconds, moneyScale)
		}
	}

	maintenanceMicro := mulDivAll(3600, int64(in.MaintenancePerHour), totalSeconds, moneyScale)

	failureRate := max(int64(in.Pricing.FailureRate), 0)
	failureMicro := MulDiv(satAdd(satAdd(materialMicro, energyMicro), satAdd(amortizationMicro, maintenanceMicro)), failureRate, BasisPointsScale)

	var extrasMicro int64
	for _, fc := range in.FixedCosts {
		extrasMicro = satAdd(extrasMicro, satMul(int64(fc.Value), moneyScale))
	}

	var meiDasMicro int64
	if in.Pricing.TaxesEnabled && in.Pricing.Regime == RegimeMEI {
		if productiveSeconds := secondsFromHours(in.Pricing.ProductiveHoursMonth); productiveSeconds > 0 {
			meiDasMicro = mulDivAll(productiveSeconds, int64(in.Pricing.DasMonthlyMEI), totalSeconds, moneyScale)
		}
	}

	productionMicro := satAdd(satAdd(satAdd(satAdd(satAdd(satAdd(materialMicro, energyMicro), amortizationMicro), maintenanceMicro), failureMicro), extrasMicro), meiDasMicro)

	var creditMicro int64
	if in.Pricing.TaxesEnabled && in.Pricing.Regime == RegimeSimples && in.Pricing.HybridEnabled {
		base := satAdd(materialMicro, energyMicro)
		creditMicro = min(max(MulDiv(base, int64(in.Pricing.InputCreditPercent), BasisPointsScale), 0), base)
	}

	netMicro := max(satSub(productionMicro, creditMicro), 0)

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
