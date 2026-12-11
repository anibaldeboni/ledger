package domain

import (
	"math"
	"strings"
	"testing"
)

func shopeeChannel() ChannelSnapshot {
	return ChannelSnapshot{
		ID:                1,
		Name:              "Shopee",
		CommissionPercent: 0.14,
		FixedFee:          4,
	}
}

func mercadoLivreChannel() ChannelSnapshot {
	return ChannelSnapshot{
		ID:                2,
		Name:              "Mercado Livre",
		CommissionPercent: 0.16,
		FixedFee:          6,
	}
}

func baseMEIInput() CalcInput {
	return CalcInput{
		PrinterPowerW:   250,
		PrinterPurchase: 4500,
		PrinterResale:   0,
		LifespanHours:   5000,
		KwhPrice:        0.8,
		Filaments:       []FilamentUsage{{PricePerKg: 99, WeightG: 10, TimeHours: 1}},
		MarginPercent:   25,
		Pricing: PricingSnapshot{
			TaxesEnabled:         true,
			Regime:               RegimeMEI,
			DasMonthlyMEI:        76,
			ProductiveHoursMonth: 160,
			NCMReduction:         NCMStandard,
			Channel:              shopeeChannel(),
		},
	}
}

func baseSimplesInput() CalcInput {
	in := baseMEIInput()
	in.Pricing = PricingSnapshot{
		TaxesEnabled:  true,
		Regime:        RegimeSimples,
		FiscalRate:    0.045,
		FiscalRateName: "Anexo II — Indústria",
		NCMReduction:  NCMStandard,
		Channel:       shopeeChannel(),
	}
	return in
}

func baseHybridInput() CalcInput {
	in := baseSimplesInput()
	in.Pricing.HybridEnabled = true
	in.Pricing.CBSRate = 0.09
	in.Pricing.IBSRate = 0.05
	in.Pricing.ReducedDasRate = 0.01
	in.Pricing.InputCreditPercent = 0.10
	return in
}

func TestProductionCostComponents(t *testing.T) {
	in := baseMEIInput()
	in.MaintenancePerHour = 1.20
	in.FixedCosts = []FixedCost{{CategoryName: "Embalagem", Value: 2.5}}
	in.Pricing.FailureRate = 0.05

	c := Calculate(in)

	if round(c.Filament) != 0.99 {
		t.Errorf("filamento: esperado 0.99, obtido %.2f", c.Filament)
	}
	if round(c.Energy) != 0.20 {
		t.Errorf("energia: esperado 0.20, obtido %.2f", c.Energy)
	}
	if round(c.Amortization) != 0.90 {
		t.Errorf("amortização: esperado 0.90, obtido %.2f", c.Amortization)
	}
	if round(c.Maintenance) != 1.20 {
		t.Errorf("manutenção: esperado 1.20, obtido %.2f", c.Maintenance)
	}
	if round(c.Failure) != 0.16 {
		t.Errorf("falha: esperado 0.16, obtido %.2f", c.Failure)
	}
	if round(c.Extras) != 2.50 {
		t.Errorf("extras: esperado 2.50, obtido %.2f", c.Extras)
	}
	if round(c.MEIDas) != 0.48 {
		t.Errorf("DAS-MEI rateado: esperado 0.48, obtido %.2f", c.MEIDas)
	}
	if round(c.ProductionCost) != 6.43 {
		t.Errorf("C3D: esperado 6.43, obtido %.2f", c.ProductionCost)
	}
}

func TestMEIForwardPrice(t *testing.T) {
	c := Calculate(baseMEIInput())

	if round(c.Selected.FinalPrice) != 10.76 {
		t.Errorf("PV MEI: esperado 10.76, obtido %.2f", c.Selected.FinalPrice)
	}
	if round(c.Selected.Commission) != 1.51 {
		t.Errorf("comissão: esperado 1.51, obtido %.2f", c.Selected.Commission)
	}
	if round(c.Selected.FixedFee) != 4 {
		t.Errorf("taxa fixa: esperado 4.00, obtido %.2f", c.Selected.FixedFee)
	}
	if round(c.Selected.Profit) != 2.69 {
		t.Errorf("lucro: esperado 2.69, obtido %.2f", c.Selected.Profit)
	}
	if c.Selected.Das != 0 || c.Selected.Taxes != 0 {
		t.Errorf("MEI não deve ter imposto percentual: DAS=%.2f impostos=%.2f", c.Selected.Das, c.Selected.Taxes)
	}
	if c.Selected.MarginPercent != 25 || round(c.Selected.RealMarginPercent) != 25 {
		t.Errorf("margem MEI: entrada=%.2f real=%.2f", c.Selected.MarginPercent, c.Selected.RealMarginPercent)
	}
}

func TestSimplesForwardPrice(t *testing.T) {
	c := Calculate(baseSimplesInput())

	if round(c.Selected.FinalPrice) != 10.78 {
		t.Errorf("PV Simples: esperado 10.78, obtido %.2f", c.Selected.FinalPrice)
	}
	if round(c.Selected.Das) != 0.49 {
		t.Errorf("DAS: esperado 0.49, obtido %.2f", c.Selected.Das)
	}
	if round(c.Selected.Commission) != 1.51 {
		t.Errorf("comissão: esperado 1.51, obtido %.2f", c.Selected.Commission)
	}
	if round(c.Selected.Profit) != 2.69 {
		t.Errorf("lucro: esperado 2.69, obtido %.2f", c.Selected.Profit)
	}
	if round(c.Selected.Taxes) != round(c.Selected.Das) {
		t.Errorf("impostos devem ser o DAS: impostos=%.2f DAS=%.2f", c.Selected.Taxes, c.Selected.Das)
	}
}

func TestHybridForwardPriceAndDecomposition(t *testing.T) {
	c := Calculate(baseHybridInput())

	if round(c.Credit) != 0.12 {
		t.Errorf("crédito: esperado 0.12, obtido %.2f", c.Credit)
	}
	if round(c.NetProductionCost) != 1.97 {
		t.Errorf("C3D líquido: esperado 1.97, obtido %.2f", c.NetProductionCost)
	}
	if round(c.Selected.FinalPrice) != 11.73 {
		t.Errorf("PV híbrido: esperado 11.73, obtido %.2f", c.Selected.FinalPrice)
	}
	if round(c.Selected.Das) != 0.10 {
		t.Errorf("DAS reduzido: esperado 0.10, obtido %.2f", c.Selected.Das)
	}
	if round(c.Selected.CBS) != 0.93 {
		t.Errorf("CBS: esperado 0.93, obtido %.2f", c.Selected.CBS)
	}
	if round(c.Selected.IBS) != 0.51 {
		t.Errorf("IBS: esperado 0.51, obtido %.2f", c.Selected.IBS)
	}
	if round(c.Selected.Profit) != 2.57 {
		t.Errorf("lucro híbrido: esperado 2.57, obtido %.2f", c.Selected.Profit)
	}
	if c.Selected.MarginPercent != 25 {
		t.Errorf("margem de entrada híbrida: esperado 25, obtido %.2f", c.Selected.MarginPercent)
	}
	if round(c.Selected.RealMarginPercent) != 21.93 {
		t.Errorf("margem real híbrida: esperado 21.93, obtido %.2f", c.Selected.RealMarginPercent)
	}

	pvBase := c.Selected.FinalPrice / 1.14
	if round(c.Selected.Profit) != round(pvBase*0.25) {
		t.Errorf("lucro deve ser margem × PV_base: lucro=%.2f base=%.2f", c.Selected.Profit, pvBase)
	}

	sum := c.NetProductionCost + c.Selected.FixedFee + c.Selected.Freight +
		c.Selected.Commission + c.Selected.Das + c.Selected.CBS + c.Selected.IBS + c.Selected.Profit
	if round(sum) != round(c.Selected.FinalPrice) {
		t.Errorf("decomposição híbrida não fecha: soma=%.2f PV=%.2f", sum, c.Selected.FinalPrice)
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

	standardBase := standard.Selected.FinalPrice / 1.14
	reducedBase := reduced.Selected.FinalPrice / 1.056
	if round(reduced.Selected.CBS) != round(reducedBase*0.09*0.40) {
		t.Errorf("CBS com redução 60%%: esperado %.2f, obtido %.2f", reducedBase*0.09*0.40, reduced.Selected.CBS)
	}
	if round(reduced.Selected.IBS) != round(reducedBase*0.05*0.40) {
		t.Errorf("IBS com redução 60%%: esperado %.2f, obtido %.2f", reducedBase*0.05*0.40, reduced.Selected.IBS)
	}
	if exempt.Selected.CBS != 0 || exempt.Selected.IBS != 0 {
		t.Errorf("isento deve zerar CBS/IBS: CBS=%.2f IBS=%.2f", exempt.Selected.CBS, exempt.Selected.IBS)
	}
	if !(standard.Selected.FinalPrice > reduced.Selected.FinalPrice && reduced.Selected.FinalPrice > exempt.Selected.FinalPrice) {
		t.Errorf("PV deve cair com a redução: standard=%.2f reduzido=%.2f isento=%.2f",
			standard.Selected.FinalPrice, reduced.Selected.FinalPrice, exempt.Selected.FinalPrice)
	}
	if standardBase <= 0 {
		t.Fatal("PV_base padrão inválido")
	}
}

func TestCreditUsesPreFailureInputs(t *testing.T) {
	in := baseHybridInput()
	in.Pricing.FailureRate = 0.10
	c := Calculate(in)

	// material + energy = 1.19; 10% = 0.119, independente da falha.
	if math.Abs(c.Credit-0.119) > 1e-9 {
		t.Errorf("crédito deve usar material+energia antes da falha: esperado 0.119, obtido %.6f", c.Credit)
	}
	if round(c.ProductionCost) != 2.30 {
		t.Errorf("C3D com falha: esperado 2.30, obtido %.2f", c.ProductionCost)
	}
	if round(c.NetProductionCost) != 2.18 {
		t.Errorf("C3D líquido com falha: esperado 2.18, obtido %.2f", c.NetProductionCost)
	}
}

func TestDenominatorGuard(t *testing.T) {
	cases := []struct {
		name string
		in   CalcInput
	}{
		{"MEI", func() CalcInput { in := baseMEIInput(); in.MarginPercent = 90; return in }()},
		{"Simples", func() CalcInput { in := baseSimplesInput(); in.MarginPercent = 90; return in }()},
		{"Híbrido", func() CalcInput { in := baseHybridInput(); in.MarginPercent = 90; return in }()},
	}
	for _, tc := range cases {
		t.Run(tc.name, func(t *testing.T) {
			c := Calculate(tc.in)
			if c.Selected.Error != DenominatorError {
				t.Errorf("erro: esperado %q, obtido %q", DenominatorError, c.Selected.Error)
			}
			if c.Selected.FinalPrice != 0 {
				t.Errorf("preço deve ser 0 quando o denominador é inválido, obtido %.2f", c.Selected.FinalPrice)
			}
		})
	}
}

func TestFixedFeeWarning(t *testing.T) {
	in := baseMEIInput()
	in.MarginPercent = 20
	in.Pricing.Channel = ChannelSnapshot{ID: 3, Name: "Canal", CommissionPercent: 0, FixedFee: 4}
	high := Calculate(in)
	if !high.Selected.FixedFeeWarning {
		t.Errorf("taxa fixa de 4 em PV %.2f deveria alertar", high.Selected.FinalPrice)
	}

	in.Pricing.Channel = ChannelSnapshot{ID: 3, Name: "Canal", CommissionPercent: 0, FixedFee: 1}
	low := Calculate(in)
	if low.Selected.FixedFeeWarning {
		t.Errorf("taxa fixa de 1 em PV %.2f não deveria alertar", low.Selected.FinalPrice)
	}
}

func TestTierCrossing(t *testing.T) {
	in := CalcInput{
		Filaments:     []FilamentUsage{{PricePerKg: 1000, WeightG: 10, TimeHours: 1}},
		MarginPercent: 25,
		Pricing: PricingSnapshot{
			Channel: ChannelSnapshot{
				ID:       4,
				Name:     "Com faixa",
				FixedFee: 4,
				Tiers: []SalesChannelTier{
					{Threshold: 10, FixedFee: 0, SellerFreight: 20},
				},
			},
		},
	}
	c := Calculate(in)
	if round(c.Selected.FinalPrice) != 40 {
		t.Errorf("PV com faixa: esperado 40.00, obtido %.2f", c.Selected.FinalPrice)
	}
	if c.Selected.FixedFee != 0 || c.Selected.Freight != 20 {
		t.Errorf("faixa deve substituir taxa/frete: fixa=%.2f frete=%.2f", c.Selected.FixedFee, c.Selected.Freight)
	}
	if c.Selected.TierThreshold == nil || *c.Selected.TierThreshold != 10 {
		t.Errorf("faixa aplicada deve ser registrada: %v", c.Selected.TierThreshold)
	}
}

func TestTierBelowThresholdKeepsBase(t *testing.T) {
	in := CalcInput{
		Filaments:     []FilamentUsage{{PricePerKg: 1000, WeightG: 10, TimeHours: 1}},
		MarginPercent: 25,
		Pricing: PricingSnapshot{
			Channel: ChannelSnapshot{
				ID:       4,
				Name:     "Com faixa",
				FixedFee: 4,
				Tiers: []SalesChannelTier{
					{Threshold: 50, FixedFee: 0, SellerFreight: 20},
				},
			},
		},
	}
	c := Calculate(in)
	if round(c.Selected.FinalPrice) != 18.67 {
		t.Errorf("PV abaixo da faixa: esperado 18.67, obtido %.2f", c.Selected.FinalPrice)
	}
	if c.Selected.TierThreshold != nil {
		t.Errorf("nenhuma faixa deveria ser aplicada: %v", c.Selected.TierThreshold)
	}
}

func TestTierOscillationUsesMostExpensiveOption(t *testing.T) {
	in := CalcInput{
		Filaments:     []FilamentUsage{{PricePerKg: 99, WeightG: 10, TimeHours: 1}},
		PrinterPowerW: 250, PrinterPurchase: 4500, LifespanHours: 5000, KwhPrice: 0.8,
		MarginPercent: 25,
		Pricing: PricingSnapshot{
			Channel: ChannelSnapshot{
				ID:       4,
				Name:     "Oscilante",
				FixedFee: 4,
				Tiers: []SalesChannelTier{
					{Threshold: 8, FixedFee: 0, SellerFreight: 0},
				},
			},
		},
	}
	c := Calculate(in)
	if round(c.Selected.FinalPrice) != 8.12 {
		t.Errorf("oscilação deve usar a opção mais cara: esperado 8.12, obtido %.2f", c.Selected.FinalPrice)
	}
	if c.Selected.FixedFee != 4 || c.Selected.Freight != 0 {
		t.Errorf("opção mais cara: fixa=%.2f frete=%.2f", c.Selected.FixedFee, c.Selected.Freight)
	}
}

func TestInverseMargin(t *testing.T) {
	t.Run("MEI", func(t *testing.T) {
		in := baseMEIInput()
		in.FinalPrice = 100
		c := Calculate(in)
		if round(c.Selected.MarginPercent) != 79.44 {
			t.Errorf("margem derivada MEI: esperado 79.44, obtido %.2f", c.Selected.MarginPercent)
		}
		if round(c.Selected.Profit) != 79.44 {
			t.Errorf("lucro inverso MEI: esperado 79.44, obtido %.2f", c.Selected.Profit)
		}
	})

	t.Run("Simples", func(t *testing.T) {
		in := baseSimplesInput()
		in.FinalPrice = 100
		c := Calculate(in)
		if round(c.Selected.MarginPercent) != 75.41 {
			t.Errorf("margem derivada Simples: esperado 75.41, obtido %.2f", c.Selected.MarginPercent)
		}
		if round(c.Selected.Das) != 4.50 {
			t.Errorf("DAS inverso: esperado 4.50, obtido %.2f", c.Selected.Das)
		}
	})

	t.Run("Híbrido", func(t *testing.T) {
		in := baseHybridInput()
		in.FinalPrice = 100
		c := Calculate(in)
		if round(c.Selected.MarginPercent) != 76.23 {
			t.Errorf("margem derivada híbrida: esperado 76.23, obtido %.2f", c.Selected.MarginPercent)
		}
		if round(c.Selected.Profit) != 66.87 {
			t.Errorf("lucro inverso híbrido: esperado 66.87, obtido %.2f", c.Selected.Profit)
		}
		if round(c.Selected.RealMarginPercent) != 66.87 {
			t.Errorf("margem real híbrida: esperado 66.87, obtido %.2f", c.Selected.RealMarginPercent)
		}

		forward := in
		forward.FinalPrice = 0
		forward.MarginPercent = c.Selected.MarginPercent
		recalculated := Calculate(forward)
		if round(recalculated.Selected.FinalPrice) != 100 {
			t.Errorf("margem derivada deve reproduzir o preço: esperado 100.00, obtido %.2f", recalculated.Selected.FinalPrice)
		}
	})
}

func TestChannelComparison(t *testing.T) {
	in := baseMEIInput()
	in.AvailableChannels = []ChannelSnapshot{shopeeChannel(), mercadoLivreChannel(), DirectChannel()}
	c := Calculate(in)

	if len(c.Channels) != 3 {
		t.Fatalf("comparação: esperado 3 canais, obtido %d", len(c.Channels))
	}
	if c.Channels[0].Name != "Shopee" || c.Channels[1].Name != "Mercado Livre" || c.Channels[2].Name != "Venda direta" {
		t.Fatalf("ordem dos canais: %+v", c.Channels)
	}
	if round(c.Channels[0].FinalPrice) != 10.76 {
		t.Errorf("PV Shopee: esperado 10.76, obtido %.2f", c.Channels[0].FinalPrice)
	}
	if round(c.Channels[1].FinalPrice) != 14.52 {
		t.Errorf("PV Mercado Livre: esperado 14.52, obtido %.2f", c.Channels[1].FinalPrice)
	}
	if round(c.Channels[2].FinalPrice) != 3.42 {
		t.Errorf("PV direto: esperado 3.42, obtido %.2f", c.Channels[2].FinalPrice)
	}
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
			QuoteFinalPrice:    price,
			QuoteMarginPercent: 25,
			Pricing:            in.Pricing,
			Channel:            shopeeChannel(),
			CompetitorPrice:    price,
		})
		if err != nil {
			t.Fatal(err)
		}
		if round(r.ProductionCost) != 2.57 {
			t.Errorf("C3D reconstruído: esperado 2.57, obtido %.2f", r.ProductionCost)
		}
		if round(r.Profit) != 2.69 || round(r.RealMarginPercent) != 25 {
			t.Errorf("reverso MEI: lucro=%.2f margem=%.2f", r.Profit, r.RealMarginPercent)
		}
		if r.Loss {
			t.Error("não deveria marcar prejuízo")
		}
	})

	t.Run("Simples", func(t *testing.T) {
		in := baseSimplesInput()
		price := Calculate(in).Selected.FinalPrice
		r, err := Reverse(ReverseInput{
			QuoteFinalPrice:    price,
			QuoteMarginPercent: 25,
			Pricing:            in.Pricing,
			Channel:            shopeeChannel(),
			CompetitorPrice:    price,
		})
		if err != nil {
			t.Fatal(err)
		}
		if round(r.ProductionCost) != 2.09 {
			t.Errorf("C3D reconstruído: esperado 2.09, obtido %.2f", r.ProductionCost)
		}
		if round(r.Das) != 0.49 || round(r.Taxes) != 0.49 {
			t.Errorf("DAS reverso: %.2f impostos: %.2f", r.Das, r.Taxes)
		}
		if round(r.RealMarginPercent) != 25 {
			t.Errorf("margem real: esperado 25, obtido %.2f", r.RealMarginPercent)
		}
	})

	t.Run("Prejuízo", func(t *testing.T) {
		in := baseMEIInput()
		price := Calculate(in).Selected.FinalPrice
		r, err := Reverse(ReverseInput{
			QuoteFinalPrice:    price,
			QuoteMarginPercent: 25,
			Pricing:            in.Pricing,
			Channel:            shopeeChannel(),
			CompetitorPrice:    5,
		})
		if err != nil {
			t.Fatal(err)
		}
		if r.Profit >= 0 || !r.Loss {
			t.Errorf("preço abaixo do custo deve marcar prejuízo: lucro=%.2f loss=%v", r.Profit, r.Loss)
		}
	})

	t.Run("Híbrido fora da v1", func(t *testing.T) {
		in := baseHybridInput()
		price := Calculate(in).Selected.FinalPrice
		_, err := Reverse(ReverseInput{
			QuoteFinalPrice:    price,
			QuoteMarginPercent: 25,
			Pricing:            in.Pricing,
			Channel:            shopeeChannel(),
			CompetitorPrice:    price,
		})
		if err == nil || !strings.Contains(err.Error(), "Simples Híbrido") {
			t.Errorf("híbrido deveria recusar o reverso, erro=%v", err)
		}
	})

	t.Run("Legado sem impostos", func(t *testing.T) {
		r, err := Reverse(ReverseInput{
			QuoteFinalPrice:    10,
			QuoteMarginPercent: 25,
			Pricing:            PricingSnapshot{Channel: DirectChannel()},
			Channel:            DirectChannel(),
			CompetitorPrice:    10,
		})
		if err != nil {
			t.Fatal(err)
		}
		if round(r.ProductionCost) != 7.5 {
			t.Errorf("C3D legado: esperado 7.50, obtido %.2f", r.ProductionCost)
		}
		if round(r.Profit) != 2.5 || round(r.RealMarginPercent) != 25 {
			t.Errorf("reverso legado: lucro=%.2f margem=%.2f", r.Profit, r.RealMarginPercent)
		}
	})

	t.Run("Faixa no reverso", func(t *testing.T) {
		ch := ChannelSnapshot{
			ID: 4, Name: "Com faixa", CommissionPercent: 0.14, FixedFee: 4,
			Tiers: []SalesChannelTier{{Threshold: 10, FixedFee: 0, SellerFreight: 20}},
		}
		pricing := PricingSnapshot{Channel: ch}
		forward := Calculate(CalcInput{
			Filaments:     []FilamentUsage{{PricePerKg: 1000, WeightG: 10, TimeHours: 1}},
			MarginPercent: 25,
			Pricing:       pricing,
		})
		quotePrice := forward.Selected.FinalPrice
		if round(quotePrice) != 49.18 {
			t.Fatalf("preço de referência com faixa: esperado 49.18, obtido %.2f", quotePrice)
		}
		r, err := Reverse(ReverseInput{
			QuoteFinalPrice:    quotePrice,
			QuoteMarginPercent: 25,
			Pricing:            pricing,
			Channel:            ch,
			CompetitorPrice:    quotePrice,
		})
		if err != nil {
			t.Fatal(err)
		}
		if round(r.ProductionCost) != 10 {
			t.Errorf("C3D com faixa: esperado 10.00, obtido %.2f", r.ProductionCost)
		}
		if r.FixedFee != 0 || r.Freight != 20 {
			t.Errorf("faixa no reverso: fixa=%.2f frete=%.2f", r.FixedFee, r.Freight)
		}
		if round(r.Profit) != 12.30 {
			t.Errorf("lucro com faixa: esperado 12.30, obtido %.2f", r.Profit)
		}
	})
}

func TestReverseAllowsTaxesOffHybridFlag(t *testing.T) {
	in := baseHybridInput()
	in.Pricing.TaxesEnabled = false
	f := Calculate(in).Selected
	r, err := Reverse(ReverseInput{
		QuoteFinalPrice:    f.FinalPrice,
		QuoteMarginPercent: 25,
		Pricing:            in.Pricing,
		Channel:            in.Pricing.Channel,
		CompetitorPrice:    f.FinalPrice,
	})
	if err != nil || r.Das != 0 {
		t.Fatalf("reverso taxes-off com flag híbrida deve funcionar: err=%v das=%.4f", err, r.Das)
	}
}

func TestTierHighestThresholdWins(t *testing.T) {
	in := CalcInput{
		Filaments:     []FilamentUsage{{PricePerKg: 1000, WeightG: 100}},
		MarginPercent: 25,
		Pricing: PricingSnapshot{Channel: ChannelSnapshot{
			ID: 3, Name: "C",
			Tiers: []SalesChannelTier{{Threshold: 20, FixedFee: 2}, {Threshold: 50, FixedFee: 5}},
		}},
	}
	c := Calculate(in)
	if c.Selected.TierThreshold == nil || *c.Selected.TierThreshold != 50 || c.Selected.FixedFee != 5 {
		t.Errorf("faixa de maior threshold: tier=%v taxa=%.2f", c.Selected.TierThreshold, c.Selected.FixedFee)
	}
}

func TestFixedFeeWarningStrictlyAboveThirtyPercent(t *testing.T) {
	mk := func(fee, margin float64) CalcInput {
		return CalcInput{
			MarginPercent: margin,
			Pricing: PricingSnapshot{Channel: ChannelSnapshot{ID: 9, Name: "Canal", FixedFee: fee}},
		}
	}
	if Calculate(mk(4, 75)).Selected.FixedFeeWarning {
		t.Error("25% da taxa fixa não deveria alertar")
	}
	if !Calculate(mk(4, 60)).Selected.FixedFeeWarning {
		t.Error("40% da taxa fixa deveria alertar")
	}
}
