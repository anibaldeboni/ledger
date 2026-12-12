package domain

import (
	"math"
	"testing"
)

func brl(v float64) Cents {
	return Cents(math.Round(v * 100))
}

func percent(v float64) BasisPoints {
	return BasisPoints(math.Round(v * float64(BasisPointsPerPercent)))
}

// round converts integer cents or basis points to the decimal value the legacy
// tests compare against (both use a 1/100 scale).
func round[T ~int64](v T) float64 {
	return float64(v) / 100
}

func requireCents(t *testing.T, label string, got Cents, want float64) {
	t.Helper()
	if got != brl(want) {
		t.Errorf("%s: esperado %s, obtido %s", label, brl(want), got)
	}
}

// Deve reproduzir o caso de referência do calc3d (revenda zero = regra original).
func TestCalculateCalc3dReference(t *testing.T) {
	c := Calculate(CalcInput{
		PrinterPowerW:   250,
		PrinterPurchase: brl(4500),
		PrinterResale:   0,
		LifespanHours:   5000,
		KwhPrice:        brl(0.8),
		Filaments:       []FilamentUsage{{PricePerKg: brl(99), WeightG: 10, TimeHours: 1}},
		MarginPercent:   percent(50),
	})

	requireCents(t, "Filamento", c.Filament, 0.99)
	requireCents(t, "Energia", c.Energy, 0.20)
	requireCents(t, "Amortização", c.Amortization, 0.90)
	requireCents(t, "Custo de produção", c.ProductionCost, 2.09)
	requireCents(t, "Preço final", c.Selected.FinalPrice, 4.18)
	requireCents(t, "Lucro", c.Selected.Profit, 2.09)
}

// Multi-filamento: custos somados por filamento, tempo total soma dos tempos.
func TestCalculateMultiFilament(t *testing.T) {
	c := Calculate(CalcInput{
		PrinterPowerW:   250,
		PrinterPurchase: brl(4500),
		PrinterResale:   brl(500),
		LifespanHours:   5000,
		KwhPrice:        brl(0.8),
		Filaments: []FilamentUsage{
			{PricePerKg: brl(99), WeightG: 10, TimeHours: 1},
			{PricePerKg: brl(120), WeightG: 25, TimeHours: 0.5},
		},
		FixedCosts: []FixedCost{
			{CategoryName: "Mão de Obra", Value: brl(2)},
			{CategoryName: "Embalagem", Value: brl(1)},
		},
		MarginPercent: percent(50),
	})

	requireCents(t, "Filamento", c.Filament, 3.99) // 0.99 + 3.00
	requireCents(t, "Energia", c.Energy, 0.30)     // 250W * 1.5h / 1000 * 0.8
	requireCents(t, "Amortização", c.Amortization, 1.20)
	requireCents(t, "Extras", c.Extras, 3)
	requireCents(t, "Custo de produção", c.ProductionCost, 8.49)
	requireCents(t, "Preço final", c.Selected.FinalPrice, 16.98)
}

// Margem >= 100 bloqueia o cálculo pelo denominador inválido (regra S7).
func TestCalculateMargem100Blocks(t *testing.T) {
	c := Calculate(CalcInput{
		PrinterPowerW: 250, PrinterPurchase: brl(4500), LifespanHours: 5000, KwhPrice: brl(0.8),
		Filaments:     []FilamentUsage{{PricePerKg: brl(99), WeightG: 10, TimeHours: 1}},
		MarginPercent: percent(100),
	})
	if c.Selected.Error != MarketplaceNoPriceError {
		t.Errorf("erro: esperado %q, obtido %q", MarketplaceNoPriceError, c.Selected.Error)
	}
	if c.Selected.FinalPrice != 0 {
		t.Errorf("Margem 100: preço final deveria ser 0, obtido %s", c.Selected.FinalPrice)
	}
}

// Revenda maior que a compra não gera amortização negativa.
func TestCalculateRevendaMaiorQueCompra(t *testing.T) {
	c := Calculate(CalcInput{
		PrinterPowerW: 250, PrinterPurchase: brl(1000), PrinterResale: brl(2000), LifespanHours: 5000, KwhPrice: brl(0.8),
		Filaments: []FilamentUsage{{PricePerKg: brl(99), WeightG: 10, TimeHours: 1}},
	})
	if c.Amortization != 0 {
		t.Errorf("Amortização deveria ser 0, obtido %s", c.Amortization)
	}
}

// Vida útil zero não pode dividir por zero.
func TestCalculateVidaUtilZero(t *testing.T) {
	c := Calculate(CalcInput{
		PrinterPowerW: 250, PrinterPurchase: brl(4500), LifespanHours: 0, KwhPrice: brl(0.8),
		Filaments: []FilamentUsage{{PricePerKg: brl(99), WeightG: 10, TimeHours: 1}},
	})
	if c.Amortization != 0 {
		t.Errorf("Amortização com vida útil 0 deveria ser 0, obtido %s", c.Amortization)
	}
}

func TestNegativeFailureRateIsClamped(t *testing.T) {
	in := baseMEIInput()
	in.Pricing.FailureRate = percent(-5)
	c := Calculate(in)
	if c.Failure != 0 {
		t.Fatalf("falha negativa deveria ser zero, obtido %v", c.Failure)
	}
}
