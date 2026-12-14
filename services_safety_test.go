package main

import (
	"testing"

	"ledger/internal/domain"
)

func TestMarketplaceDefaultInputsParsesStrictly(t *testing.T) {
	inputs := marketplaceDefaultInputs([]domain.MarketplaceInputField{
		{Key: "quantity", Default: "2"},
		{Key: "ordersLast90d", Default: "12abc"},
		{Key: "weightG", Default: " 1500 "},
		{Key: "heightMm", Default: "not-a-number"},
	})
	if inputs.Quantity != 2 || inputs.OrdersLast90d != 0 || inputs.WeightG != 1500 || inputs.HeightMM != 0 {
		t.Fatalf("unexpected parsed defaults: %+v", inputs)
	}
	fallback := marketplaceDefaultInputs([]domain.MarketplaceInputField{{Key: "quantity", Default: "bad"}})
	if fallback.Quantity != 1 {
		t.Fatalf("expected invalid quantity to fall back to 1, got %d", fallback.Quantity)
	}
}
