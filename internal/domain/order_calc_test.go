package domain

import "testing"

func testDirectChannel() SalesChannel {
	return SalesChannel{ID: 0, Name: SalesChannelDirectName, ChannelType: SalesChannelDirect, IsDefault: true}
}

func testMarketplaceChannel() SalesChannel {
	return SalesChannel{ID: 10, Name: "Marketplace", ChannelType: SalesChannelMarketplace, MarketplaceID: 10}
}

func testPixMethod(fixed Cents) PaymentMethod {
	return PaymentMethod{ID: 1, Name: "Pix", FixedFeePerOrder: fixed}
}

func testCardMethod(gateway BasisPoints, anticipation, fixed Cents) PaymentMethod {
	return PaymentMethod{
		ID: 2, Name: "Cartão",
		PaymentGatewayRate: gateway, AnticipationFee: anticipation, FixedFeePerOrder: fixed,
	}
}

func simplesPricing(rate BasisPoints) PricingSnapshot {
	return PricingSnapshot{TaxesEnabled: true, Regime: RegimeSimples, FiscalRate: rate, FiscalRateName: "Anexo II"}
}

func TestOrderCalculatorAllocatesDiscountProportionallyAndRemainderOnLastItem(t *testing.T) {
	in := OrderCalculationInput{
		Items: []OrderCalculationItem{
			{ProductName: "A", Quantity: 1, UnitPrice: 100, ProductionCost: 40, Pricing: PricingSnapshot{}},
			{ProductName: "B", Quantity: 1, UnitPrice: 200, ProductionCost: 80, Pricing: PricingSnapshot{}},
			{ProductName: "C", Quantity: 1, UnitPrice: 300, ProductionCost: 120, Pricing: PricingSnapshot{}},
		},
		Channel:        testDirectChannel(),
		PaymentMethod:  testPixMethod(0),
		DiscountAmount: 100,
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	wantAlloc := []Cents{16, 33, 51}
	for i, want := range wantAlloc {
		if res.Items[i].DiscountAllocated != want {
			t.Fatalf("item %d discount = %d, want %d", i, res.Items[i].DiscountAllocated, want)
		}
	}
	if res.ItemsSubtotal != 600 || res.TotalPaidByCustomer != 500 {
		t.Fatalf("subtotal/paid = %d/%d, want 600/500", res.ItemsSubtotal, res.TotalPaidByCustomer)
	}
	if res.TotalProductionCost != 240 || res.NetProfit != 260 {
		t.Fatalf("production/profit = %d/%d, want 240/260", res.TotalProductionCost, res.NetProfit)
	}
}

func TestOrderCalculatorDiscountRemainderRespectsItemCapacity(t *testing.T) {
	in := OrderCalculationInput{
		Items: []OrderCalculationItem{
			{ProductName: "A", Quantity: 1, UnitPrice: 1, Pricing: PricingSnapshot{}},
			{ProductName: "B", Quantity: 1, UnitPrice: 1, Pricing: PricingSnapshot{}},
			{ProductName: "C", Quantity: 1, UnitPrice: 1, Pricing: PricingSnapshot{}},
		},
		Channel:        testDirectChannel(),
		PaymentMethod:  testPixMethod(0),
		DiscountAmount: 2,
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	var sum Cents
	for _, item := range res.Items {
		if item.DiscountAllocated < 0 || item.DiscountAllocated > 1 {
			t.Fatalf("allocated discount exceeded item subtotal: %d", item.DiscountAllocated)
		}
		sum += item.DiscountAllocated
	}
	if sum != 2 {
		t.Fatalf("allocated discount sum = %d, want 2", sum)
	}
	if res.Items[2].DiscountAllocated != 1 || res.Items[1].DiscountAllocated != 1 || res.Items[0].DiscountAllocated != 0 {
		t.Fatalf("unexpected allocation order: %+v", res.Items)
	}
}

func TestOrderCalculatorMovesMatchingFixedCostsFromItemsToOrder(t *testing.T) {
	in := OrderCalculationInput{
		Items: []OrderCalculationItem{
			{
				ProductName: "A", Quantity: 1, UnitPrice: 10000, BaseUnitPrice: 10000,
				ProductionCost: 4000,
				FixedCosts:     []OrderItemFixedCost{{CategoryID: 1, CategoryName: "Embalagem", Value: 300}},
				Pricing:        PricingSnapshot{},
			},
			{
				ProductName: "B", Quantity: 2, UnitPrice: 5000, BaseUnitPrice: 5000,
				ProductionCost: 2000,
				FixedCosts:     []OrderItemFixedCost{{CategoryID: 1, CategoryName: "Embalagem", Value: 200}},
				Pricing:        PricingSnapshot{},
			},
		},
		FixedCosts:    []OrderFixedCost{{CategoryID: 1, CategoryName: "Embalagem", Value: 500}},
		Channel:       testDirectChannel(),
		PaymentMethod: testPixMethod(0),
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.Items[0].BaseUnitPrice != 10000 || res.Items[0].UnitPrice != 9700 {
		t.Fatalf("item A base/unit = %d/%d, want 10000/9700", res.Items[0].BaseUnitPrice, res.Items[0].UnitPrice)
	}
	if res.Items[1].BaseUnitPrice != 5000 || res.Items[1].UnitPrice != 4800 {
		t.Fatalf("item B base/unit = %d/%d, want 5000/4800", res.Items[1].BaseUnitPrice, res.Items[1].UnitPrice)
	}
	if res.Items[0].ProductionCostSnapshot != 3700 || res.Items[1].ProductionCostSnapshot != 1800 {
		t.Fatalf("item production costs = %d/%d, want 3700/1800",
			res.Items[0].ProductionCostSnapshot, res.Items[1].ProductionCostSnapshot)
	}
	if res.ItemsSubtotal != 19300 || res.FixedCostsTotal != 500 || res.TotalPaidByCustomer != 19800 {
		t.Fatalf("subtotal/fixed/total = %d/%d/%d, want 19300/500/19800",
			res.ItemsSubtotal, res.FixedCostsTotal, res.TotalPaidByCustomer)
	}
	if res.TotalProductionCost != 7800 || res.NetProfit != 12000 {
		t.Fatalf("production/profit = %d/%d, want 7800/12000", res.TotalProductionCost, res.NetProfit)
	}
}

func TestOrderCalculatorKeepsMatchingFixedCostInItemWhenSelected(t *testing.T) {
	base := OrderCalculationInput{
		Items: []OrderCalculationItem{{
			ProductName: "A", Quantity: 2, UnitPrice: 10000, BaseUnitPrice: 10000,
			ProductionCost: 4000,
			FixedCosts: []OrderItemFixedCost{{
				CategoryID: 1, CategoryName: "Embalagem", Value: 300, Kept: true,
			}},
			Pricing: PricingSnapshot{},
		}},
		FixedCosts:    []OrderFixedCost{{CategoryID: 1, CategoryName: "Embalagem", Value: 300}},
		Channel:       testDirectChannel(),
		PaymentMethod: testPixMethod(0),
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(base)
	if err != nil {
		t.Fatal(err)
	}
	if res.Items[0].UnitPrice != 10000 || res.Items[0].ProductionCostSnapshot != 4000 {
		t.Fatalf("kept fixed cost changed item: %+v", res.Items[0])
	}
	if res.ItemsSubtotal != 20000 || res.FixedCostsTotal != 300 || res.TotalPaidByCustomer != 20300 {
		t.Fatalf("subtotal/fixed/total = %d/%d/%d, want 20000/300/20300",
			res.ItemsSubtotal, res.FixedCostsTotal, res.TotalPaidByCustomer)
	}
	if res.TotalProductionCost != 8300 || res.NetProfit != 12000 {
		t.Fatalf("production/profit = %d/%d, want 8300/12000", res.TotalProductionCost, res.NetProfit)
	}
}

func TestOrderCalculatorRejectsInvalidInputs(t *testing.T) {
	base := OrderCalculationInput{
		Items:         []OrderCalculationItem{{ProductName: "A", Quantity: 1, UnitPrice: 100, Pricing: PricingSnapshot{}}},
		Channel:       testDirectChannel(),
		PaymentMethod: testPixMethod(0),
	}
	tests := []struct {
		name   string
		mutate func(*OrderCalculationInput)
	}{
		{"empty items", func(in *OrderCalculationInput) { in.Items = nil }},
		{"zero quantity", func(in *OrderCalculationInput) { in.Items[0].Quantity = 0 }},
		{"negative price", func(in *OrderCalculationInput) { in.Items[0].UnitPrice = -1 }},
		{"negative discount", func(in *OrderCalculationInput) { in.DiscountAmount = -1 }},
		{"discount above subtotal", func(in *OrderCalculationInput) { in.DiscountAmount = 101 }},
		{"negative customer shipping", func(in *OrderCalculationInput) { in.CustomerShippingPaid = -1 }},
		{"negative seller shipping", func(in *OrderCalculationInput) { in.ShippingCostPaidBySeller = -1 }},
		{"negative subsidy", func(in *OrderCalculationInput) { in.SellerShippingSubsidy = -1 }},
		{"negative order fixed cost", func(in *OrderCalculationInput) {
			in.FixedCosts = []OrderFixedCost{{CategoryID: 1, Value: -1}}
		}},
		{"negative item fixed cost", func(in *OrderCalculationInput) {
			in.Items[0].FixedCosts = []OrderItemFixedCost{{CategoryID: 1, Value: -1}}
		}},
		{"missing channel", func(in *OrderCalculationInput) { in.Channel = SalesChannel{} }},
		{"invalid channel type", func(in *OrderCalculationInput) { in.Channel.ChannelType = "OTHER" }},
		{"missing payment method", func(in *OrderCalculationInput) { in.PaymentMethod = PaymentMethod{} }},
		{"missing marketplace snapshot", func(in *OrderCalculationInput) {
			in.Channel = testMarketplaceChannel()
			in.Marketplace = nil
		}},
	}
	for _, tt := range tests {
		t.Run(tt.name, func(t *testing.T) {
			in := base
			in.Items = append([]OrderCalculationItem(nil), base.Items...)
			tt.mutate(&in)
			if _, err := (OrderFinancialCalculatorService{}).Calculate(in); err == nil {
				t.Fatal("expected validation error")
			}
		})
	}
}

func TestOrderCalculatorMEITaxIsZero(t *testing.T) {
	pricing := PricingSnapshot{TaxesEnabled: true, Regime: RegimeMEI, DasMonthlyMEI: 7600, ProductiveHoursMonth: 160}
	in := OrderCalculationInput{
		Items:         []OrderCalculationItem{{ProductName: "A", Quantity: 2, UnitPrice: 5000, ProductionCost: 1000, Pricing: pricing}},
		Channel:       testDirectChannel(),
		PaymentMethod: testPixMethod(0),
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.TotalTaxAmount != 0 || res.Items[0].TaxAmount != 0 || res.Items[0].TaxRateSnapshot != 0 {
		t.Fatalf("MEI variable tax should be zero: %+v", res)
	}
}

func TestOrderCalculatorSimplesTraditionalTaxUsesNetItemBase(t *testing.T) {
	in := OrderCalculationInput{
		Items:          []OrderCalculationItem{{ProductName: "A", Quantity: 1, UnitPrice: 10000, ProductionCost: 1000, Pricing: simplesPricing(percent(4.5))}},
		Channel:        testDirectChannel(),
		PaymentMethod:  testPixMethod(0),
		DiscountAmount: 1000,
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.Items[0].DiscountAllocated != 1000 || res.Items[0].TaxAmount != 405 {
		t.Fatalf("tax on net base = %+v, want 405", res.Items[0])
	}
	if res.Items[0].TaxRateSnapshot != percent(4.5) || res.TotalTaxAmount != 405 {
		t.Fatalf("tax snapshot/total = %+v / %d", res.Items[0], res.TotalTaxAmount)
	}
}

func TestOrderCalculatorSimplesHybridTaxReusesDASCBSIBSWithNCMReduction(t *testing.T) {
	pricing := PricingSnapshot{
		TaxesEnabled: true, Regime: RegimeSimples, HybridEnabled: true,
		CBSRate: percent(9), IBSRate: percent(5), ReducedDasRate: percent(1),
		NCM: "39269090", NCMReduction: NCMReduced60,
	}
	in := OrderCalculationInput{
		Items:         []OrderCalculationItem{{ProductName: "A", Quantity: 1, UnitPrice: 10000, Pricing: pricing}},
		Channel:       testDirectChannel(),
		PaymentMethod: testPixMethod(0),
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	wantDAS, wantCBS, wantIBS := marketplaceTaxParts(10000, pricing)
	item := res.Items[0]
	if item.DasAmount != wantDAS || item.CbsAmount != wantCBS || item.IbsAmount != wantIBS {
		t.Fatalf("hybrid components = %d/%d/%d, want %d/%d/%d", item.DasAmount, item.CbsAmount, item.IbsAmount, wantDAS, wantCBS, wantIBS)
	}
	if item.TaxAmount != wantDAS+wantCBS+wantIBS || res.TotalTaxAmount != item.TaxAmount {
		t.Fatalf("hybrid total = %d, want %d", item.TaxAmount, wantDAS+wantCBS+wantIBS)
	}
	if item.TaxRateSnapshot != percent(1)+percent(3.6)+percent(2) {
		t.Fatalf("hybrid effective rate snapshot = %d", item.TaxRateSnapshot)
	}
}

func TestOrderCalculatorTaxesDisabledMeansZeroTaxEvenOnSimples(t *testing.T) {
	pricing := PricingSnapshot{TaxesEnabled: false, Regime: RegimeSimples, FiscalRate: percent(4.5)}
	in := OrderCalculationInput{
		Items:         []OrderCalculationItem{{ProductName: "A", Quantity: 1, UnitPrice: 10000, Pricing: pricing}},
		Channel:       testDirectChannel(),
		PaymentMethod: testPixMethod(0),
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.TotalTaxAmount != 0 {
		t.Fatalf("taxes disabled produced tax %d", res.TotalTaxAmount)
	}
}

func TestOrderCalculatorChannelAndPaymentMethodFees(t *testing.T) {
	items := []OrderCalculationItem{{ProductName: "A", Quantity: 2, UnitPrice: 10000, ProductionCost: 1000, Pricing: PricingSnapshot{}}}
	base := OrderCalculationInput{
		Items: items, Channel: testDirectChannel(), DiscountAmount: 1000, CustomerShippingPaid: 2000,
	}

	pixIn := base
	pixIn.PaymentMethod = testPixMethod(350)
	pix, err := (OrderFinancialCalculatorService{}).Calculate(pixIn)
	if err != nil {
		t.Fatal(err)
	}
	if pix.TotalPaidByCustomer != 21000 || pix.TotalFeesAmount != 350 || pix.PaymentFixedFeeSnapshot != 350 || pix.FixedFeeSnapshot != 0 {
		t.Fatalf("pix result = %+v", pix)
	}

	cardIn := base
	cardIn.PaymentMethod = testCardMethod(percent(2.5), 200, 150)
	card, err := (OrderFinancialCalculatorService{}).Calculate(cardIn)
	if err != nil {
		t.Fatal(err)
	}
	if card.TotalFeesAmount != 875 || card.PaymentFeesAmount != 875 {
		t.Fatalf("card fees = %d, want 875", card.TotalFeesAmount)
	}
	if card.PaymentGatewayRateSnapshot != percent(2.5) || card.AnticipationFeeSnapshot != 200 || card.PaymentFixedFeeSnapshot != 150 {
		t.Fatalf("card snapshots = %+v", card)
	}
}

func TestOrderCalculatorNetProfitSubtractsAllComponents(t *testing.T) {
	in := OrderCalculationInput{
		Items: []OrderCalculationItem{{
			ProductName: "A", Quantity: 2, UnitPrice: 10000, ProductionCost: 2000, Pricing: simplesPricing(percent(5)),
		}},
		Channel:                  testDirectChannel(),
		PaymentMethod:            testPixMethod(300),
		DiscountAmount:           1000,
		CustomerShippingPaid:     1500,
		ShippingCostPaidBySeller: 400,
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.TotalPaidByCustomer != 20500 {
		t.Fatalf("total paid = %d, want 20500", res.TotalPaidByCustomer)
	}
	if res.TotalProductionCost != 4000 {
		t.Fatalf("production total = %d, want 4000", res.TotalProductionCost)
	}
	if res.TotalTaxAmount != 950 {
		t.Fatalf("tax total = %d, want 950", res.TotalTaxAmount)
	}
	if res.NetProfit != 20500-4000-950-300-400 {
		t.Fatalf("net profit = %d, want %d", res.NetProfit, 20500-4000-950-300-400)
	}
}

func TestOrderCalculatorMarketplaceConsolidatedFeesAndSubsidyOverride(t *testing.T) {
	snapshot := &MarketplaceSnapshot{
		MarketplaceID: 10, VersionID: 20, MarketplaceName: "Marketplace",
		Inputs: MarketplaceInputs{Quantity: 4, WeightG: 999},
		Rules: []MarketplaceRule{
			{ID: 1, GroupKey: "commission_base", Kind: "commission", Calc: "percent", RateBP: percent(10), Enabled: true},
			{ID: 2, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", AmountCents: 400, PerUnit: true, Enabled: true},
			{ID: 3, GroupKey: "shipping_base", Kind: "shipping", Calc: "fixed_per_order", AmountCents: 500, Enabled: true},
		},
	}
	items := []OrderCalculationItem{
		{ProductName: "A", Quantity: 2, UnitPrice: 5000, WeightG: 60, Pricing: PricingSnapshot{}},
		{ProductName: "B", Quantity: 1, UnitPrice: 10000, WeightG: 30, Pricing: PricingSnapshot{}},
	}
	base := OrderCalculationInput{
		Items: items, Channel: testMarketplaceChannel(), Marketplace: snapshot,
		PaymentMethod: testPixMethod(0), DiscountAmount: 1000, CustomerShippingPaid: 1000,
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(base)
	if err != nil {
		t.Fatal(err)
	}
	if res.TotalPaidByCustomer != 20000 {
		t.Fatalf("fee base = %d, want 20000", res.TotalPaidByCustomer)
	}
	if res.CommissionAmount != 2000 || res.FixedFeeAmount != 400 || res.SellerShippingSubsidy != 500 {
		t.Fatalf("marketplace parts = %+v", res)
	}
	if res.TotalFeesAmount != 2900 {
		t.Fatalf("marketplace fees = %d, want 2900", res.TotalFeesAmount)
	}
	if res.CommissionRateSnapshot != percent(10) || res.FixedFeeSnapshot != 400 {
		t.Fatalf("marketplace snapshots = %+v", res)
	}
	if res.ChannelSnapshot == nil || res.ChannelSnapshot.Marketplace == nil || res.ChannelSnapshot.Marketplace.Inputs.Quantity != 1 {
		t.Fatalf("marketplace snapshot was not frozen with consolidated inputs: %+v", res.ChannelSnapshot)
	}
	if res.ChannelSnapshot.Marketplace.Inputs.WeightG != 150 {
		t.Fatalf("consolidated weight = %d, want 150", res.ChannelSnapshot.Marketplace.Inputs.WeightG)
	}

	override := base
	override.SellerShippingSubsidyOverride = true
	override.SellerShippingSubsidy = 250
	res, err = (OrderFinancialCalculatorService{}).Calculate(override)
	if err != nil {
		t.Fatal(err)
	}
	if res.SellerShippingSubsidy != 250 || res.TotalFeesAmount != 2650 {
		t.Fatalf("override fees = %+v", res)
	}
}

func TestOrderCalculatorMarketplacePlusPaymentMethodFees(t *testing.T) {
	snapshot := &MarketplaceSnapshot{
		MarketplaceID: 10, VersionID: 20, MarketplaceName: "Marketplace",
		Inputs: MarketplaceInputs{Quantity: 1},
		Rules: []MarketplaceRule{
			{ID: 1, GroupKey: "commission_base", Kind: "commission", Calc: "percent", RateBP: percent(10), Enabled: true},
			{ID: 2, GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", AmountCents: 400, PerUnit: true, Enabled: true},
		},
	}
	in := OrderCalculationInput{
		Items:          []OrderCalculationItem{{ProductName: "A", Quantity: 2, UnitPrice: 5000, ProductionCost: 1000, Pricing: PricingSnapshot{}}},
		Channel:        testMarketplaceChannel(),
		Marketplace:    snapshot,
		PaymentMethod:  testCardMethod(percent(2.5), 200, 150),
		DiscountAmount: 1000, CustomerShippingPaid: 1000,
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.TotalPaidByCustomer != 10000 {
		t.Fatalf("fee base = %d, want 10000", res.TotalPaidByCustomer)
	}
	if res.CommissionAmount != 1000 || res.FixedFeeAmount != 400 {
		t.Fatalf("marketplace channel fees = %d/%d, want 1000/400", res.CommissionAmount, res.FixedFeeAmount)
	}
	if res.PaymentFeesAmount != 600 || res.PaymentFixedFeeSnapshot != 150 ||
		res.PaymentGatewayRateSnapshot != percent(2.5) || res.AnticipationFeeSnapshot != 200 {
		t.Fatalf("payment method fees/snapshots = %+v", res)
	}
	if res.TotalFeesAmount != 2000 || res.NetProfit != 6000 {
		t.Fatalf("total fees/net profit = %d/%d, want 2000/6000", res.TotalFeesAmount, res.NetProfit)
	}
}

func TestOrderCalculatorMarketplaceWeightTableUsesConsolidatedWeight(t *testing.T) {
	snapshot := &MarketplaceSnapshot{
		MarketplaceID: 10, VersionID: 20, MarketplaceName: "Marketplace",
		Inputs: MarketplaceInputs{Quantity: 1},
		WeightTables: []MarketplaceWeightTable{{
			ID: 7, Name: "Peso",
			Rows: []MarketplaceWeightRow{
				{ID: 1, WeightMaxG: 100, AmountCents: 200},
				{ID: 2, WeightMinG: 101, WeightMaxG: 500, AmountCents: 500},
			},
		}},
		Rules: []MarketplaceRule{
			{ID: 1, GroupKey: "fee_weight", Kind: "fee", Calc: "weight_table", WeightTableID: 7, Enabled: true},
		},
	}
	in := OrderCalculationInput{
		Items: []OrderCalculationItem{
			{ProductName: "A", Quantity: 2, UnitPrice: 5000, WeightG: 80, Pricing: PricingSnapshot{}},
			{ProductName: "B", Quantity: 1, UnitPrice: 5000, WeightG: 30, Pricing: PricingSnapshot{}},
		},
		Channel: testMarketplaceChannel(), Marketplace: snapshot,
		PaymentMethod: testPixMethod(0),
	}
	res, err := (OrderFinancialCalculatorService{}).Calculate(in)
	if err != nil {
		t.Fatal(err)
	}
	if res.TotalFeesAmount != 500 {
		t.Fatalf("weight table fees = %d, want 500 for 190g", res.TotalFeesAmount)
	}
}
