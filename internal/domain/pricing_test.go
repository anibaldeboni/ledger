package domain

import (
	"math"
	"testing"
)

func shopeeMarketplace() *MarketplaceSnapshot {
	return &MarketplaceSnapshot{
		MarketplaceName: "Shopee",
		Inputs:          MarketplaceInputs{Quantity: 1},
		Rules: []MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: percent(14), Enabled: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: brl(4), PerUnit: true, Enabled: true},
		},
	}
}

func mercadoLivreMarketplace() *MarketplaceSnapshot {
	return &MarketplaceSnapshot{
		MarketplaceName: "Mercado Livre",
		Inputs:          MarketplaceInputs{Quantity: 1},
		Rules: []MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: percent(16), Enabled: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: brl(6), PerUnit: true, Enabled: true},
		},
	}
}

func flatMarketplace(name string, commission BasisPoints, fixed, freight Cents) *MarketplaceSnapshot {
	rules := []MarketplaceRule{}
	if commission != 0 {
		rules = append(rules, MarketplaceRule{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: commission, Enabled: true})
	}
	if fixed != 0 {
		rules = append(rules, MarketplaceRule{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: fixed, PerUnit: true, Enabled: true})
	}
	if freight != 0 {
		rules = append(rules, MarketplaceRule{GroupKey: "shipping_base", Kind: "shipping", Calc: "fixed_per_order", Label: "Frete do Vendedor", AmountCents: freight, Enabled: true})
	}
	return &MarketplaceSnapshot{MarketplaceName: name, Inputs: MarketplaceInputs{Quantity: 1}, Rules: rules}
}

func baseMEIInput() CalcInput {
	return CalcInput{
		PrinterPowerW:   250,
		PrinterPurchase: brl(4500),
		PrinterResale:   0,
		LifespanHours:   5000,
		KwhPrice:        brl(0.8),
		Filaments:       []FilamentUsage{{PricePerKg: brl(99), WeightG: 10, TimeHours: 1}},
		MarginPercent:   percent(25),
		Pricing: PricingSnapshot{
			TaxesEnabled:         true,
			Regime:               RegimeMEI,
			DasMonthlyMEI:        brl(76),
			ProductiveHoursMonth: 160,
			NCMReduction:         NCMStandard,
			Marketplace:          shopeeMarketplace(),
		},
	}
}

func baseSimplesInput() CalcInput {
	in := baseMEIInput()
	in.Pricing = PricingSnapshot{
		TaxesEnabled:   true,
		Regime:         RegimeSimples,
		FiscalRate:     percent(4.5),
		FiscalRateName: "Anexo II — Indústria",
		NCMReduction:   NCMStandard,
		Marketplace:    shopeeMarketplace(),
	}
	return in
}

func baseHybridInput() CalcInput {
	in := baseSimplesInput()
	in.Pricing.HybridEnabled = true
	in.Pricing.CBSRate = percent(9)
	in.Pricing.IBSRate = percent(5)
	in.Pricing.ReducedDasRate = percent(1)
	in.Pricing.InputCreditPercent = percent(10)
	return in
}

func TestProductionCostComponents(t *testing.T) {
	in := baseMEIInput()
	in.MaintenancePerHour = brl(1.20)
	in.FixedCosts = []FixedCost{{CategoryName: "Embalagem", Value: brl(2.5)}}
	in.Pricing.FailureRate = percent(5)

	c := Calculate(in)

	if round(c.Filament) != 0.99 {
		t.Errorf("filamento: esperado 0.99, obtido %v", c.Filament)
	}
	if round(c.Energy) != 0.20 {
		t.Errorf("energia: esperado 0.20, obtido %v", c.Energy)
	}
	if round(c.Amortization) != 0.90 {
		t.Errorf("amortização: esperado 0.90, obtido %v", c.Amortization)
	}
	if round(c.Maintenance) != 1.20 {
		t.Errorf("manutenção: esperado 1.20, obtido %v", c.Maintenance)
	}
	if round(c.Failure) != 0.16 {
		t.Errorf("falha: esperado 0.16, obtido %v", c.Failure)
	}
	if round(c.Extras) != 2.50 {
		t.Errorf("extras: esperado 2.50, obtido %v", c.Extras)
	}
	if round(c.MEIDas) != 0.48 {
		t.Errorf("DAS-MEI rateado: esperado 0.48, obtido %v", c.MEIDas)
	}
	if round(c.ProductionCost) != 6.43 {
		t.Errorf("C3D: esperado 6.43, obtido %v", c.ProductionCost)
	}
}

func TestMEIForwardPrice(t *testing.T) {
	c := Calculate(baseMEIInput())

	if round(c.Selected.FinalPrice) != 10.77 {
		t.Errorf("PV MEI: esperado 10.77, obtido %v", c.Selected.FinalPrice)
	}
	if round(c.Selected.Commission) != 1.51 {
		t.Errorf("comissão: esperado 1.51, obtido %v", c.Selected.Commission)
	}
	if round(c.Selected.FixedFee) != 4 {
		t.Errorf("taxa fixa: esperado 4.00, obtido %v", c.Selected.FixedFee)
	}
	if c.Selected.Profit != brl(2.69) {
		t.Errorf("lucro: esperado 2.69, obtido %v", c.Selected.Profit)
	}
	if c.Selected.Das != 0 || c.Selected.Taxes != 0 {
		t.Errorf("MEI não deve ter imposto percentual: DAS=%v impostos=%v", c.Selected.Das, c.Selected.Taxes)
	}
	if c.Selected.MarginPercent != percent(25) || round(c.Selected.RealMarginPercent) != 24.98 {
		t.Errorf("margem MEI: entrada=%v real=%v", c.Selected.MarginPercent, c.Selected.RealMarginPercent)
	}
}

func TestSimplesForwardPrice(t *testing.T) {
	c := Calculate(baseSimplesInput())

	if round(c.Selected.FinalPrice) != 10.79 {
		t.Errorf("PV Simples: esperado 10.79, obtido %v", c.Selected.FinalPrice)
	}
	if round(c.Selected.Das) != 0.49 {
		t.Errorf("DAS: esperado 0.49, obtido %v", c.Selected.Das)
	}
	if round(c.Selected.Commission) != 1.51 {
		t.Errorf("comissão: esperado 1.51, obtido %v", c.Selected.Commission)
	}
	if c.Selected.Profit != brl(2.70) {
		t.Errorf("lucro: esperado 2.70, obtido %v", c.Selected.Profit)
	}
	if c.Selected.Taxes != c.Selected.Das {
		t.Errorf("impostos devem ser o DAS: impostos=%v DAS=%v", c.Selected.Taxes, c.Selected.Das)
	}
}

func TestHybridForwardPriceAndDecomposition(t *testing.T) {
	c := Calculate(baseHybridInput())

	if round(c.Credit) != 0.12 {
		t.Errorf("crédito: esperado 0.12, obtido %v", c.Credit)
	}
	if round(c.NetProductionCost) != 1.97 {
		t.Errorf("C3D líquido: esperado 1.97, obtido %v", c.NetProductionCost)
	}
	if round(c.Selected.FinalPrice) != 11.73 {
		t.Errorf("PV híbrido: esperado 11.73, obtido %v", c.Selected.FinalPrice)
	}
	if round(c.Selected.Das) != 0.10 {
		t.Errorf("DAS reduzido: esperado 0.10, obtido %v", c.Selected.Das)
	}
	if round(c.Selected.CBS) != 0.93 {
		t.Errorf("CBS: esperado 0.93, obtido %v", c.Selected.CBS)
	}
	if round(c.Selected.IBS) != 0.51 {
		t.Errorf("IBS: esperado 0.51, obtido %v", c.Selected.IBS)
	}
	if round(c.Selected.Profit) != 2.58 {
		t.Errorf("lucro híbrido: esperado 2.57, obtido %v", c.Selected.Profit)
	}
	if c.Selected.MarginPercent != percent(25) {
		t.Errorf("margem de entrada híbrida: esperado 25, obtido %v", c.Selected.MarginPercent)
	}
	if round(c.Selected.RealMarginPercent) != 21.99 {
		t.Errorf("margem real híbrida: esperado 21.99, obtido %v", c.Selected.RealMarginPercent)
	}

	pvBase := float64(c.Selected.FinalPrice) / 100 / 1.14
	if math.Abs(round(c.Selected.Profit)-math.Round(pvBase*0.25*100)/100) > 0.02 {
		t.Errorf("lucro deve ser margem × PV_base: lucro=%v base=%v", c.Selected.Profit, pvBase)
	}

	sum := c.NetProductionCost + c.Selected.FixedFee + c.Selected.Freight +
		c.Selected.Commission + c.Selected.Das + c.Selected.CBS + c.Selected.IBS + c.Selected.Profit
	if round(sum) != round(c.Selected.FinalPrice) {
		t.Errorf("decomposição híbrida não fecha: soma=%v PV=%v", sum, c.Selected.FinalPrice)
	}
}

func TestHybridNCMFactors(t *testing.T) {
	standard := Calculate(baseHybridInput())

	reducedIn := baseHybridInput()
	reducedIn.Pricing.NCMReduction = NCMReduced60
	reduced := Calculate(reducedIn)

	exemptIn := baseHybridInput()
	exemptIn.Pricing.NCMReduction = NCMExempt
	exempt := Calculate(exemptIn)

	standardBase := float64(standard.Selected.FinalPrice) / 100 / 1.14
	reducedBase := float64(reduced.Selected.FinalPrice) / 100 / 1.056
	if math.Abs(round(reduced.Selected.CBS)-math.Round(reducedBase*0.09*0.40*100)/100) > 0.001 {
		t.Errorf("CBS com redução 60%%: esperado %v, obtido %v", reducedBase*0.09*0.40, reduced.Selected.CBS)
	}
	if math.Abs(round(reduced.Selected.IBS)-math.Round(reducedBase*0.05*0.40*100)/100) > 0.001 {
		t.Errorf("IBS com redução 60%%: esperado %v, obtido %v", reducedBase*0.05*0.40, reduced.Selected.IBS)
	}
	if exempt.Selected.CBS != 0 || exempt.Selected.IBS != 0 {
		t.Errorf("isento deve zerar CBS/IBS: CBS=%v IBS=%v", exempt.Selected.CBS, exempt.Selected.IBS)
	}
	if !(standard.Selected.FinalPrice > reduced.Selected.FinalPrice && reduced.Selected.FinalPrice > exempt.Selected.FinalPrice) {
		t.Errorf("PV deve cair com a redução: standard=%v reduzido=%v isento=%v",
			standard.Selected.FinalPrice, reduced.Selected.FinalPrice, exempt.Selected.FinalPrice)
	}
	if standardBase <= 0 {
		t.Fatal("PV_base padrão inválido")
	}
}

func TestCreditUsesPreFailureInputs(t *testing.T) {
	in := baseHybridInput()
	in.Pricing.FailureRate = percent(10)
	c := Calculate(in)

	// material + energy = 1.19; 10% = 0.119, independente da falha.
	requireCents(t, "crédito", c.Credit, 0.12)
	if round(c.ProductionCost) != 2.30 {
		t.Errorf("C3D com falha: esperado 2.30, obtido %v", c.ProductionCost)
	}
	if round(c.NetProductionCost) != 2.18 {
		t.Errorf("C3D líquido com falha: esperado 2.18, obtido %v", c.NetProductionCost)
	}
}

func TestDenominatorGuard(t *testing.T) {
	cases := []struct {
		name string
		in   CalcInput
	}{
		{"MEI", func() CalcInput { in := baseMEIInput(); in.MarginPercent = percent(90); return in }()},
		{"Simples", func() CalcInput { in := baseSimplesInput(); in.MarginPercent = percent(90); return in }()},
		{"Híbrido", func() CalcInput { in := baseHybridInput(); in.MarginPercent = percent(90); return in }()},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c := Calculate(tc.in)
			if c.Selected.Error != MarketplaceNoPriceError {
				t.Errorf("erro: esperado %q, obtido %q", MarketplaceNoPriceError, c.Selected.Error)
			}
			if c.Selected.FinalPrice != 0 {
				t.Errorf("preço deve ser 0 quando o denominador é inválido, obtido %v", c.Selected.FinalPrice)
			}
		})
	}
}

func TestFixedFeeWarning(t *testing.T) {
	in := baseMEIInput()
	in.MarginPercent = percent(20)
	in.Pricing.Marketplace = flatMarketplace("Canal", 0, brl(4), 0)
	high := Calculate(in)
	if !high.Selected.FixedFeeWarning {
		t.Errorf("taxa fixa de 4 em PV %v deveria alertar", high.Selected.FinalPrice)
	}

	in.Pricing.Marketplace = flatMarketplace("Canal", 0, brl(1), 0)
	low := Calculate(in)
	if low.Selected.FixedFeeWarning {
		t.Errorf("taxa fixa de 1 em PV %v não deveria alertar", low.Selected.FinalPrice)
	}
}

func TestInverseMargin(t *testing.T) {
	t.Run("MEI", func(t *testing.T) {
		in := baseMEIInput()
		in.FinalPrice = brl(100)
		c := Calculate(in)
		if round(c.Selected.MarginPercent) != 79.43 {
			t.Errorf("margem derivada MEI: esperado 79.44, obtido %v", c.Selected.MarginPercent)
		}
		if round(c.Selected.Profit) != 79.43 {
			t.Errorf("lucro inverso MEI: esperado 79.44, obtido %v", c.Selected.Profit)
		}
	})

	t.Run("Simples", func(t *testing.T) {
		in := baseSimplesInput()
		in.FinalPrice = brl(100)
		c := Calculate(in)
		if round(c.Selected.MarginPercent) != 75.41 {
			t.Errorf("margem derivada Simples: esperado 75.41, obtido %v", c.Selected.MarginPercent)
		}
		if round(c.Selected.Das) != 4.50 {
			t.Errorf("DAS inverso: esperado 4.50, obtido %v", c.Selected.Das)
		}
	})

	t.Run("Híbrido", func(t *testing.T) {
		in := baseHybridInput()
		in.FinalPrice = brl(100)
		c := Calculate(in)
		if round(c.Selected.MarginPercent) != 76.23 {
			t.Errorf("margem derivada híbrida: esperado 76.23, obtido %v", c.Selected.MarginPercent)
		}
		if round(c.Selected.Profit) != 66.87 {
			t.Errorf("lucro inverso híbrido: esperado 66.87, obtido %v", c.Selected.Profit)
		}
		if round(c.Selected.RealMarginPercent) != 66.87 {
			t.Errorf("margem real híbrida: esperado 66.87, obtido %v", c.Selected.RealMarginPercent)
		}

		forward := in
		forward.FinalPrice = 0
		forward.MarginPercent = c.Selected.MarginPercent
		recalculated := Calculate(forward)
		if math.Abs(round(recalculated.Selected.FinalPrice)-100) > 0.02 {
			t.Errorf("margem derivada deve reproduzir o preço: esperado 100.00, obtido %v", recalculated.Selected.FinalPrice)
		}
	})
}

func TestMissingPricingConfig(t *testing.T) {
	cases := []struct {
		name string
		in   CalcInput
		want string
	}{
		{
			name: "MEI sem DAS",
			in: func() CalcInput {
				in := baseMEIInput()
				in.Pricing.DasMonthlyMEI = 0
				return in
			}(),
			want: "Informe o valor do DAS-MEI nas configurações fiscais.",
		},
		{
			name: "MEI sem horas",
			in: func() CalcInput {
				in := baseMEIInput()
				in.Pricing.ProductiveHoursMonth = 0
				return in
			}(),
			want: "Informe as horas produtivas por mês nas configurações fiscais.",
		},
		{
			name: "Simples sem alíquota",
			in: func() CalcInput {
				in := baseSimplesInput()
				in.Pricing.FiscalRate = 0
				return in
			}(),
			want: "Selecione uma alíquota efetiva do Simples Nacional.",
		},
		{
			name: "Híbrido sem CBS/IBS",
			in: func() CalcInput {
				in := baseHybridInput()
				in.Pricing.CBSRate = 0
				return in
			}(),
			want: "Informe as alíquotas de CBS e IBS nas configurações fiscais.",
		},
		{
			name: "Sem regime",
			in: func() CalcInput {
				in := baseMEIInput()
				in.Pricing.Regime = ""
				return in
			}(),
			want: "Selecione o regime tributário nas configurações fiscais.",
		},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c := Calculate(tc.in)
			if c.Selected.Error != tc.want {
				t.Errorf("erro: esperado %q, obtido %q", tc.want, c.Selected.Error)
			}
		})
	}

	t.Run("Impostos desligados", func(t *testing.T) {
		in := baseMEIInput()
		in.Pricing.TaxesEnabled = false
		in.Pricing.DasMonthlyMEI = 0
		in.Pricing.ProductiveHoursMonth = 0
		c := Calculate(in)
		if c.Selected.Error != "" {
			t.Errorf("sem impostos não deve validar configuração: %q", c.Selected.Error)
		}
	})
}

func TestReverse(t *testing.T) {
	t.Run("MEI", func(t *testing.T) {
		in := baseMEIInput()
		price := Calculate(in).Selected.FinalPrice
		r, err := Reverse(ReverseInput{
			ProductFinalPrice:    price,
			ProductMarginPercent: percent(25),
			Pricing:            in.Pricing,
			CompetitorPrice:    price,
		})
		if err != nil {
			t.Fatal(err)
		}
		if r.ProductionCost != brl(2.57) {
			t.Errorf("C3D reconstruído: esperado 2.57, obtido %v", r.ProductionCost)
		}
		if r.Profit != brl(2.69) || r.RealMarginPercent != percent(24.98) {
			t.Errorf("reverso MEI: lucro=%v margem=%v", r.Profit, r.RealMarginPercent)
		}
		if r.Loss {
			t.Error("não deveria marcar prejuízo")
		}
	})

	t.Run("Simples", func(t *testing.T) {
		in := baseSimplesInput()
		price := Calculate(in).Selected.FinalPrice
		r, err := Reverse(ReverseInput{
			ProductFinalPrice:    price,
			ProductMarginPercent: percent(25),
			Pricing:            in.Pricing,
			CompetitorPrice:    price,
		})
		if err != nil {
			t.Fatal(err)
		}
		if r.ProductionCost != brl(2.09) {
			t.Errorf("C3D reconstruído: esperado 2.09, obtido %v", r.ProductionCost)
		}
		if r.Das != brl(0.49) || r.Taxes != brl(0.49) {
			t.Errorf("DAS reverso: %v impostos: %v", r.Das, r.Taxes)
		}
		if r.RealMarginPercent != percent(25.02) {
			t.Errorf("margem real: esperado 25.02, obtido %v", r.RealMarginPercent)
		}
	})

	t.Run("Prejuízo", func(t *testing.T) {
		in := baseMEIInput()
		price := Calculate(in).Selected.FinalPrice
		r, err := Reverse(ReverseInput{
			ProductFinalPrice:    price,
			ProductMarginPercent: percent(25),
			Pricing:            in.Pricing,
			CompetitorPrice:    brl(5),
		})
		if err != nil {
			t.Fatal(err)
		}
		if r.Profit >= 0 || !r.Loss {
			t.Errorf("preço abaixo do custo deve marcar prejuízo: lucro=%v loss=%v", r.Profit, r.Loss)
		}
	})

	t.Run("Legado sem impostos", func(t *testing.T) {
		r, err := Reverse(ReverseInput{
			ProductFinalPrice:    brl(10),
			ProductMarginPercent: percent(25),
			Pricing:            PricingSnapshot{},
			CompetitorPrice:    brl(10),
		})
		if err != nil {
			t.Fatal(err)
		}
		if round(r.ProductionCost) != 7.5 {
			t.Errorf("C3D legado: esperado 7.50, obtido %v", r.ProductionCost)
		}
		if round(r.Profit) != 2.5 || round(r.RealMarginPercent) != 25 {
			t.Errorf("reverso legado: lucro=%v margem=%v", r.Profit, r.RealMarginPercent)
		}
	})

}

func TestReverseAllowsTaxesOffHybridFlag(t *testing.T) {
	in := baseHybridInput()
	in.Pricing.TaxesEnabled = false
	f := Calculate(in).Selected
	r, err := Reverse(ReverseInput{
		ProductFinalPrice:    f.FinalPrice,
		ProductMarginPercent: percent(25),
		Pricing:            in.Pricing,
		CompetitorPrice:    f.FinalPrice,
	})
	if err != nil || r.Das != 0 {
		t.Fatalf("reverso taxes-off com flag híbrida deve funcionar: err=%v das=%v", err, r.Das)
	}
}

func TestReverseHybridDecomposesCBSAndIBS(t *testing.T) {
	in := baseHybridInput()
	selected := Calculate(in).Selected
	if selected.Error != "" {
		t.Fatal(selected.Error)
	}
	r, err := Reverse(ReverseInput{
		ProductFinalPrice:    selected.FinalPrice,
		ProductMarginPercent: percent(25),
		Pricing:            in.Pricing,
		CompetitorPrice:    selected.FinalPrice,
	})
	if err != nil {
		t.Fatal(err)
	}
	if r.Das <= 0 || r.CBS <= 0 || r.IBS <= 0 {
		t.Fatalf("hybrid reverse components = das %v cbs %v ibs %v", r.Das, r.CBS, r.IBS)
	}
	if r.Das+r.CBS+r.IBS != r.Taxes {
		t.Fatalf("das(%v)+cbs(%v)+ibs(%v) != taxes(%v)", r.Das, r.CBS, r.IBS, r.Taxes)
	}
	if r.Das != selected.Das || r.CBS != selected.CBS || r.IBS != selected.IBS || r.Taxes != selected.Taxes {
		t.Fatalf("reverse taxes = %v/%v/%v/%v, want %v/%v/%v/%v",
			r.Das, r.CBS, r.IBS, r.Taxes,
			selected.Das, selected.CBS, selected.IBS, selected.Taxes)
	}
}

func TestFixedFeeWarningStrictlyAboveThirtyPercent(t *testing.T) {
	mk := func(fee, margin float64) CalcInput {
		return CalcInput{
			MarginPercent: percent(margin),
			Pricing:       PricingSnapshot{Marketplace: flatMarketplace("Canal", 0, brl(fee), 0)},
		}
	}
	if Calculate(mk(4, 75)).Selected.FixedFeeWarning {
		t.Error("25% da taxa fixa não deveria alertar")
	}
	if !Calculate(mk(4, 60)).Selected.FixedFeeWarning {
		t.Error("40% da taxa fixa deveria alertar")
	}
}
