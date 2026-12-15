package domain

import (
	"math"
	"testing"
)

func TestConversionsClampExtremeFloats(t *testing.T) {
	if got := secondsFromHours(math.MaxFloat64); got != maxCalcSeconds {
		t.Fatalf("secondsFromHours(MaxFloat64) = %d, want %d", got, maxCalcSeconds)
	}
	if got := gramsToMilligrams(math.MaxFloat64); got != maxCalcMilligrams {
		t.Fatalf("gramsToMilligrams(MaxFloat64) = %d, want %d", got, maxCalcMilligrams)
	}
	if got := wattsToMilliwatts(math.MaxFloat64); got != maxCalcMilliwatts {
		t.Fatalf("wattsToMilliwatts(MaxFloat64) = %d, want %d", got, maxCalcMilliwatts)
	}
	if got := secondsFromHours(math.NaN()); got != 0 {
		t.Fatalf("secondsFromHours(NaN) = %d, want 0", got)
	}
}

func TestMoneyHelpersSaturateOnOverflow(t *testing.T) {
	if got := MulDiv(math.MaxInt64, 2, 1); got != math.MaxInt64 {
		t.Fatalf("MulDiv overflow = %d, want MaxInt64", got)
	}
	if got := RoundDiv(math.MinInt64, 2); got != math.MinInt64/2 {
		t.Fatalf("RoundDiv(MinInt64, 2) = %d, want %d", got, math.MinInt64/2)
	}
	if got := CeilDiv(math.MaxInt64, 1); got != math.MaxInt64 {
		t.Fatalf("CeilDiv(MaxInt64, 1) = %d, want MaxInt64", got)
	}
	if got := satMul(math.MinInt64, -1); got != math.MaxInt64 {
		t.Fatalf("satMul overflow = %d, want MaxInt64", got)
	}
	if got := Cents(math.MinInt64).String(); got != "-92233720368547758.08" {
		t.Fatalf("Cents(MinInt64).String() = %q", got)
	}
}

func TestCalculateWithExtremeInputsStaysNonNegative(t *testing.T) {
	costs := Calculate(CalcInput{
		PrinterPowerW:      math.MaxFloat64,
		PrinterPurchase:    Cents(math.MaxInt64),
		PrinterResale:      Cents(math.MinInt64),
		LifespanHours:      math.MaxFloat64,
		MaintenancePerHour: Cents(math.MaxInt64),
		KwhPrice:           Cents(math.MaxInt64),
		Filaments:          []FilamentUsage{{PricePerKg: Cents(math.MaxInt64), WeightG: math.MaxFloat64, TimeHours: math.MaxFloat64}},
		FixedCosts:         []FixedCost{{Value: Cents(math.MaxInt64)}},
		MarginPercent:      BasisPoints(math.MaxInt64),
	})
	if costs.ProductionCost < 0 || costs.NetProductionCost < 0 || costs.Filament < 0 {
		t.Fatalf("extreme inputs produced negative costs: %+v", costs)
	}
	if costs.Selected.Error == "" {
		// Denominator is negative for this margin; the selected channel must report it.
		t.Fatalf("expected pricing/denominator error, got %+v", costs.Selected)
	}
}

func TestEvaluateMarketplaceSaturatesGross(t *testing.T) {
	result := EvaluateMarketplace(MarketplaceSnapshot{}, MarketplaceInputs{Quantity: math.MaxInt}, Cents(math.MaxInt64/2))
	if result.GrossCents <= 0 {
		t.Fatalf("gross overflowed to %d", result.GrossCents)
	}
}

func TestProductEditorClonesSlices(t *testing.T) {
	editor := ProductEditor{
		Filaments:  []ProductEditorFilament{{FilamentID: 1, PrintTime: "1h", WeightG: 10}},
		FixedCosts: []ProductFixedCost{{CategoryID: 1, Value: 500}},
		Pricing: PricingSnapshot{
			Marketplace: &MarketplaceSnapshot{
				Fields:       []MarketplaceInputField{{Key: "k", Options: []string{"a", "b"}}},
				Rules:        []MarketplaceRule{{ID: 1, Label: "rule"}},
				WeightTables: []MarketplaceWeightTable{{ID: 1, Rows: []MarketplaceWeightRow{{ID: 1}}}},
			},
		},
	}
	product, err := ProductFromEditor(editor)
	if err != nil {
		t.Fatal(err)
	}
	editor.FixedCosts[0].Value = 999
	editor.Pricing.Marketplace.Fields[0].Options[0] = "mutated"
	editor.Pricing.Marketplace.Rules[0].Label = "mutated"
	editor.Pricing.Marketplace.WeightTables[0].Rows[0].ID = 99
	if product.FixedCosts[0].Value != 500 ||
		product.Pricing.Marketplace.Fields[0].Options[0] != "a" ||
		product.Pricing.Marketplace.Rules[0].Label != "rule" ||
		product.Pricing.Marketplace.WeightTables[0].Rows[0].ID != 1 {
		t.Fatalf("ProductFromEditor shared slices with editor: %+v", product)
	}

	back := ProductEditorFromProduct(product)
	product.FixedCosts[0].Value = 777
	product.Pricing.Marketplace.Rules[0].Label = "changed"
	if back.FixedCosts[0].Value != 500 || back.Pricing.Marketplace.Rules[0].Label != "rule" {
		t.Fatalf("ProductEditorFromProduct shared slices with product: %+v", back)
	}
}
