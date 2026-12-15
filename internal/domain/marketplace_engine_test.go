package domain

import "testing"

func shopeeSnapshot() MarketplaceSnapshot {
	rules := []MarketplaceRule{
		{ID: 1, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 2000, PriceMaxCents: 899, Enabled: true},
		{ID: 2, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 2000, PriceMinCents: 900, PriceMaxCents: 7999, Enabled: true},
		{ID: 3, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 1400, PriceMinCents: 8000, PriceMaxCents: 9999, Enabled: true},
		{ID: 4, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 1400, PriceMinCents: 10000, PriceMaxCents: 19999, Enabled: true},
		{ID: 5, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 1400, PriceMinCents: 20000, Enabled: true},
		{ID: 6, GroupKey: "fee_base", Kind: "fee", Calc: "percent_of_price", Label: "Taxa Fixa Unitária", RateBP: 5000, PriceMaxCents: 899, PerUnit: true, Enabled: true},
		{ID: 7, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 450, PriceMinCents: 900, PriceMaxCents: 7999, PerUnit: true, Enabled: true},
		{ID: 8, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 1600, PriceMinCents: 8000, PriceMaxCents: 9999, PerUnit: true, Enabled: true},
		{ID: 9, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 2000, PriceMinCents: 10000, PriceMaxCents: 19999, PerUnit: true, Enabled: true},
		{ID: 10, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 2600, PriceMinCents: 20000, PerUnit: true, Enabled: true},
		{ID: 11, GroupKey: "commission_campaign", Kind: "commission", Calc: "percent", Label: "Campanha", RateBP: 250, CampaignOnly: true, Enabled: true},
		{ID: 12, GroupKey: "fee_cpf", Kind: "fee", Calc: "percent_of_price", Label: "Adicional CPF regressivo", RateBP: 2500, AccountType: "cpf", MinOrders90d: 450, PriceMaxCents: 1199, PerUnit: true, Enabled: true},
		{ID: 13, GroupKey: "fee_cpf", Kind: "fee", Calc: "fixed_per_unit", Label: "Adicional CPF", AmountCents: 300, AccountType: "cpf", MinOrders90d: 450, PriceMinCents: 1200, PerUnit: true, Enabled: true},
	}
	return MarketplaceSnapshot{MarketplaceID: 2, MarketplaceName: "Shopee", VersionLabel: "test", Rules: rules}
}

func mlEnvioProprioSnapshot() MarketplaceSnapshot {
	return MarketplaceSnapshot{
		MarketplaceID: 1, MarketplaceName: "Mercado Livre", VersionLabel: "test",
		Rules: []MarketplaceRule{
			{ID: 1, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 1400, Enabled: true},
			{ID: 6, GroupKey: "commission_premium", Kind: "commission", Calc: "percent", Label: "Premium", RateBP: 500, ListingType: "premium", Enabled: true},
			{ID: 2, GroupKey: "fee_base", Kind: "fee", Calc: "percent_of_price", Label: "Taxa Fixa Unitária", RateBP: 5000, ShippingMode: "envio_proprio", PriceMaxCents: 1249, PerUnit: true, Enabled: true},
			{ID: 3, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 625, ShippingMode: "envio_proprio", PriceMinCents: 1250, PriceMaxCents: 2899, PerUnit: true, Enabled: true},
			{ID: 4, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 650, ShippingMode: "envio_proprio", PriceMinCents: 2900, PriceMaxCents: 4999, PerUnit: true, Enabled: true},
			{ID: 5, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 675, ShippingMode: "envio_proprio", PriceMinCents: 5000, PriceMaxCents: 7899, PerUnit: true, Enabled: true},
		},
	}
}

func mlWeightSnapshot() MarketplaceSnapshot {
	return MarketplaceSnapshot{
		MarketplaceID: 1, MarketplaceName: "Mercado Livre", VersionLabel: "test",
		Rules: []MarketplaceRule{
			{ID: 1, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 1400, Enabled: true},
			{ID: 2, GroupKey: "fee_base", Kind: "fee", Calc: "weight_table", Label: "Custo Operacional", WeightTableID: 1, PriceMaxCents: 7899, PerUnit: true, Enabled: true},
			{ID: 3, GroupKey: "fee_cap_50", Kind: "fee_cap", Calc: "fee_cap", Label: "Teto 50%", TargetGroup: "fee_base", CapBP: 5000, CapBase: "unit", PriceMaxCents: 1899, Enabled: true},
		},
		WeightTables: []MarketplaceWeightTable{{ID: 1, Name: "Mercado Envios", Rows: []MarketplaceWeightRow{
			{ID: 1, TableID: 1, AmountCents: 1445},
		}}},
	}
}

func elo7Snapshot() MarketplaceSnapshot {
	return MarketplaceSnapshot{
		MarketplaceID: 3, MarketplaceName: "Elo7", VersionLabel: "test",
		Rules: []MarketplaceRule{
			{ID: 1, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 1800, Exposure: "padrao", Enabled: true},
			{ID: 2, GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: 2000, Exposure: "maxima", Enabled: true},
			{ID: 3, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: 399, PerUnit: true, Enabled: true},
			{ID: 4, GroupKey: "shipping_base", Kind: "shipping", Calc: "fixed_per_order", Label: "Subsídio Frete", AmountCents: 600, OrderMinCents: 7991, FreightOnly: true, Enabled: true},
		},
	}
}

func TestShopeeStepAt80(t *testing.T) {
	snapshot := shopeeSnapshot()
	inputs := MarketplaceInputs{Quantity: 1}
	before := EvaluateMarketplace(snapshot, inputs, 7999)
	after := EvaluateMarketplace(snapshot, inputs, 8000)
	if before.NetCents != 5949 {
		t.Fatalf("net at 79.99 = %v, want 59.49", before.NetCents)
	}
	if before.FeesCents != 2050 || after.FeesCents != 2720 {
		t.Fatalf("fees = %v/%v, want 20.50/27.20", before.FeesCents, after.FeesCents)
	}
	if after.NetCents != 5280 {
		t.Fatalf("net at 80.00 = %v, want 52.80", after.NetCents)
	}
	warnings := MarketplaceDeadZones(snapshot, inputs)
	if len(warnings) == 0 {
		t.Fatal("expected a dead-zone warning")
	}
	if warnings[0].AtCents != 8000 || warnings[0].RecoverAtCents != 8778 {
		t.Fatalf("warning = %+v, want step 8000 recovery 8778", warnings[0])
	}
}

func TestMLFixedFeeBandsAndCut(t *testing.T) {
	snapshot := mlEnvioProprioSnapshot()
	inputs := MarketplaceInputs{ListingType: "classico", ShippingMode: "envio_proprio", Quantity: 1}
	cases := []struct {
		price Cents
		fees  Cents
	}{
		{1000, 640},  // 14% + 50%
		{1250, 800},  // 175 + 625
		{2900, 1056}, // 406 + 650
		{5000, 1375}, // 700 + 675
		{7900, 1106}, // 14%, no fixed fee
	}
	for _, tc := range cases {
		result := EvaluateMarketplace(snapshot, inputs, tc.price)
		if result.FeesCents != tc.fees {
			t.Errorf("fees at %v = %v, want %v", tc.price, result.FeesCents, tc.fees)
		}
	}
}

func TestMLWeightCapAndCubage(t *testing.T) {
	snapshot := mlWeightSnapshot()
	inputs := MarketplaceInputs{Quantity: 1, WeightG: 1000, HeightMM: 200, WidthMM: 200, LengthMM: 200}
	if got := ChargeableWeightG(inputs); got != 1333 {
		t.Fatalf("chargeable weight = %d, want 1333 g", got)
	}
	at10 := EvaluateMarketplace(snapshot, inputs, 1000)
	if at10.FeesCents != 640 { // 14% + capped 50% (5.00)
		t.Fatalf("fees at 10.00 = %v, want 6.40", at10.FeesCents)
	}
	at1899 := EvaluateMarketplace(snapshot, inputs, 1899)
	if at1899.FeesCents != 1216 { // 266 + capped 950
		t.Fatalf("fees at 18.99 = %v, want 12.16", at1899.FeesCents)
	}
	at19 := EvaluateMarketplace(snapshot, inputs, 1900)
	if at19.FeesCents != 1711 { // 266 + full 1445
		t.Fatalf("fees at 19.00 = %v, want 17.11", at19.FeesCents)
	}
}

func TestElo7CartAndFreight(t *testing.T) {
	snapshot := elo7Snapshot()
	inputs := MarketplaceInputs{Exposure: "padrao", Quantity: 2, FreightEligible: true}
	result := EvaluateMarketplace(snapshot, inputs, 4000)
	// gross 80.00; commission 18% = 14.40; fixed 3.99 × 2 = 7.98; freight 6.00.
	if result.GrossCents != 8000 || result.FeesCents != 2838 || result.NetCents != 5162 {
		t.Fatalf("Elo7 cart = %+v, want gross 8000 fees 2838 net 5162", result)
	}
	below := EvaluateMarketplace(snapshot, MarketplaceInputs{Exposure: "padrao", Quantity: 1, FreightEligible: true}, 7990)
	if below.FeesCents != 1837 { // 14.38 + 3.99, no freight
		t.Fatalf("Elo7 below threshold fees = %v, want 18.37", below.FeesCents)
	}
	atThreshold := EvaluateMarketplace(snapshot, MarketplaceInputs{Exposure: "padrao", Quantity: 1, FreightEligible: true}, 7991)
	if atThreshold.FeesCents != 2437 {
		t.Fatalf("Elo7 at threshold fees = %v, want 24.37", atThreshold.FeesCents)
	}
}

func TestMarketplaceSolvePrice(t *testing.T) {
	snapshot := shopeeSnapshot()
	inputs := MarketplaceInputs{Quantity: 1}
	pricing := PricingSnapshot{}
	price, result, err := SolveMarketplacePrice(snapshot, inputs, 1000*int64(moneyScale), 2000, pricing)
	if err != nil {
		t.Fatal(err)
	}
	if price != 2417 {
		t.Fatalf("solved price = %v, want 24.17", price)
	}
	// 20% commission + 4.50 fixed on a 10.00 cost, 20% margin.
	if result.FeesCents != 933 {
		t.Fatalf("solved fees = %v, want 9.33", result.FeesCents)
	}
}

func TestCalculateUsesMarketplaceSnapshot(t *testing.T) {
	snapshot := shopeeSnapshot()
	snapshot.Inputs = MarketplaceInputs{Quantity: 1}
	costs := Calculate(CalcInput{
		Filaments:     []FilamentUsage{{PricePerKg: 100000, WeightG: 10, TimeHours: 0}},
		MarginPercent: 2000,
		Pricing:       PricingSnapshot{Marketplace: &snapshot},
	})
	if costs.Selected.Error != "" {
		t.Fatal(costs.Selected.Error)
	}
	if costs.Selected.FinalPrice != 2417 {
		t.Fatalf("marketplace final price = %v, want 24.17", costs.Selected.FinalPrice)
	}
	if len(costs.Selected.FeeItems) != 2 {
		t.Fatalf("marketplace fee items = %+v, want 2", costs.Selected.FeeItems)
	}
	if costs.Selected.Commission != 483 || costs.Selected.FixedFee != 450 {
		t.Fatalf("marketplace parts = commission %v fixed %v, want 4.83/4.50", costs.Selected.Commission, costs.Selected.FixedFee)
	}
	if costs.Selected.Profit != 484 {
		t.Fatalf("marketplace profit = %v, want 4.84", costs.Selected.Profit)
	}
}

func TestReverseUsesMarketplaceSnapshot(t *testing.T) {
	snapshot := shopeeSnapshot()
	snapshot.Inputs = MarketplaceInputs{Quantity: 1}
	pricing := PricingSnapshot{Marketplace: &snapshot}
	result, err := Reverse(ReverseInput{
		ProductName:          "Marketplace",
		ProductFinalPrice:    2417,
		ProductMarginPercent: 2000,
		Pricing:            pricing,
		CompetitorPrice:    2417,
	})
	if err != nil {
		t.Fatal(err)
	}
	if result.ProductionCost != 1001 {
		t.Fatalf("reverse marketplace cost = %v, want 10.01", result.ProductionCost)
	}
	if result.Profit != 483 || result.Loss {
		t.Fatalf("reverse marketplace profit = %v loss=%v, want 4.83 false", result.Profit, result.Loss)
	}
}

func TestShopeeCPFCampaignAndPremium(t *testing.T) {
	shopee := shopeeSnapshot()
	withCPF := EvaluateMarketplace(shopee, MarketplaceInputs{Quantity: 1, AccountType: "cpf", OrdersLast90d: 450}, 1000)
	// commission 2.00 + fee 4.50 + CPF regressivo 2.50
	if withCPF.FeesCents != 900 {
		t.Fatalf("CPF fees = %v, want 9.00", withCPF.FeesCents)
	}
	withoutCPF := EvaluateMarketplace(shopee, MarketplaceInputs{Quantity: 1, AccountType: "cpf", OrdersLast90d: 449}, 1000)
	if withoutCPF.FeesCents != 650 {
		t.Fatalf("CPF exemption fees = %v, want 6.50", withoutCPF.FeesCents)
	}
	campaign := EvaluateMarketplace(shopee, MarketplaceInputs{Quantity: 1, CampaignActive: true}, 1000)
	if campaign.FeesCents != 700 { // 2.25 + 4.50 + 0.25 campaign? 22.5% of 1000 = 225 + 450 = 675
		if campaign.FeesCents != 675 {
			t.Fatalf("campaign fees = %v, want 6.75", campaign.FeesCents)
		}
	}
	ml := mlEnvioProprioSnapshot()
	premium := EvaluateMarketplace(ml, MarketplaceInputs{Quantity: 1, ListingType: "premium", ShippingMode: "envio_proprio"}, 1000)
	if premium.FeesCents != 690 { // 19% + 50%
		t.Fatalf("ML premium fees = %v, want 6.90", premium.FeesCents)
	}
}
