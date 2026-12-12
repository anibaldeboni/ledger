package store

import (
	"database/sql"
	"errors"
	"math"
	"strings"
	"testing"

	"ledger/internal/domain"
)

func cents(v float64) domain.Cents { return domain.Cents(math.Round(v * 100)) }

func bp(v float64) domain.BasisPoints { return domain.BasisPoints(math.Round(v * 100)) }

func TestFiscalProfileRoundTrip(t *testing.T) {
	s := newTestStore(t)

	empty, err := s.GetFiscalProfile()
	if err != nil {
		t.Fatal(err)
	}
	if empty.Regime != "" || empty.DasMonthlyMEI != 0 {
		t.Fatalf("perfil inicial deveria ser zero: %+v", empty)
	}

	rate := domain.FiscalRate{Name: "Anexo II — Indústria", Rate: bp(4.5)}
	if err := s.SaveFiscalRate(&rate); err != nil {
		t.Fatal(err)
	}

	profile := domain.FiscalProfile{
		Regime:               domain.RegimeSimples,
		DasMonthlyMEI:        cents(76),
		ProductiveHoursMonth: 160,
		HybridEnabled:        true,
		CBSRate:              bp(9),
		IBSRate:              bp(5),
		ReducedDasRate:       bp(1),
		InputCreditPercent:   bp(10),
		DefaultFiscalRateID:  rate.ID,
	}
	if err := s.SaveFiscalProfile(&profile); err != nil {
		t.Fatal(err)
	}

	got, err := s.GetFiscalProfile()
	if err != nil {
		t.Fatal(err)
	}
	if got != profile {
		t.Fatalf("perfil divergente:\n got %+v\nwant %+v", got, profile)
	}
}

func TestFiscalRatesCRUDAndDefaultClear(t *testing.T) {
	s := newTestStore(t)

	rate := domain.FiscalRate{Name: "Anexo II — Indústria", Rate: bp(4.5)}
	if err := s.SaveFiscalRate(&rate); err != nil {
		t.Fatal(err)
	}
	if rate.ID == 0 {
		t.Fatal("SaveFiscalRate deveria atribuir ID")
	}

	list, err := s.ListFiscalRates()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].Name != rate.Name || list[0].Rate != rate.Rate {
		t.Fatalf("lista de alíquotas divergente: %+v", list)
	}

	profile := domain.FiscalProfile{Regime: domain.RegimeSimples, DefaultFiscalRateID: rate.ID}
	if err := s.SaveFiscalProfile(&profile); err != nil {
		t.Fatal(err)
	}

	rate.Rate = bp(5)
	if err := s.SaveFiscalRate(&rate); err != nil {
		t.Fatal(err)
	}
	list, _ = s.ListFiscalRates()
	if list[0].Rate != bp(5) {
		t.Fatalf("alíquota atualizada = %v, want 0.05", list[0].Rate)
	}

	if err := s.DeleteFiscalRate(rate.ID); err != nil {
		t.Fatal(err)
	}
	list, _ = s.ListFiscalRates()
	if len(list) != 0 {
		t.Fatalf("alíquota deveria ter sido removida: %+v", list)
	}
	got, _ := s.GetFiscalProfile()
	if got.DefaultFiscalRateID != 0 {
		t.Fatalf("padrão deveria ser limpo ao remover a alíquota, obtido %d", got.DefaultFiscalRateID)
	}

	if err := s.DeleteFiscalRate(rate.ID); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("remover alíquota inexistente: esperado sql.ErrNoRows, obtido %v", err)
	}
}

func TestPrinterMaintenanceRoundTrip(t *testing.T) {
	s := newTestStore(t)
	printer := domainPrinter()
	printer.MaintenancePerHour = cents(1.20)
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	list, err := s.ListPrinters()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].MaintenancePerHour != cents(1.20) {
		t.Fatalf("manutenção da impressora não persistiu: %+v", list)
	}
}

func TestQuotePricingSnapshotRoundTrip(t *testing.T) {
	s := newTestStore(t)

	printer := domainPrinter()
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domainTariff()
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domainFilament()
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	category := domainCategory()
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}

	marketplace := &domain.MarketplaceSnapshot{
		MarketplaceName: "Shopee", VersionLabel: "Teste",
		Inputs: domain.MarketplaceInputs{Quantity: 1},
		Rules: []domain.MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: bp(14), Enabled: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", AmountCents: cents(4), PerUnit: true, Enabled: true},
		},
	}
	quote := domainQuote(printer.ID, tariff.ID, filament.ID, category.ID)
	quote.MarginPercent = bp(25)
	quote.Pricing = domain.PricingSnapshot{
		TaxesEnabled:         true,
		Regime:               domain.RegimeMEI,
		FiscalRateID:         1,
		FiscalRateName:       "Anexo II — Indústria",
		FiscalRate:           bp(4.5),
		DasMonthlyMEI:        cents(76),
		ProductiveHoursMonth: 160,
		FailureRate:          bp(5),
		NCM:                  "3926.90.90",
		NCMReduction:         domain.NCMStandard,
		Marketplace:          marketplace,
	}
	if err := s.SaveQuote(&quote); err != nil {
		t.Fatal(err)
	}
	if quote.FinalPrice <= 0 {
		t.Fatalf("preço final deveria ser calculado, obtido %v", quote.FinalPrice)
	}

	got, err := s.GetQuote(quote.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Pricing.SchemaVersion != 2 ||
		got.Pricing.TaxesEnabled != true ||
		got.Pricing.Regime != domain.RegimeMEI ||
		got.Pricing.DasMonthlyMEI != cents(76) ||
		got.Pricing.FailureRate != bp(5) ||
		got.Pricing.NCM != "3926.90.90" ||
		got.Pricing.Marketplace == nil ||
		got.Pricing.Marketplace.MarketplaceName != "Shopee" ||
		len(got.Pricing.Marketplace.Rules) != 2 {
		t.Fatalf("snapshot do orçamento divergente: %+v", got.Pricing)
	}
	if got.FinalPrice != quote.FinalPrice || got.MarginPercent != quote.MarginPercent {
		t.Fatalf("preço/margem divergentes: got %v/%v want %v/%v",
			got.FinalPrice, got.MarginPercent, quote.FinalPrice, quote.MarginPercent)
	}
}

func TestSaveQuoteBlocksInvalidPricing(t *testing.T) {
	s := newTestStore(t)

	printer := domainPrinter()
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domainTariff()
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domainFilament()
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	category := domainCategory()
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}

	quote := domainQuote(printer.ID, tariff.ID, filament.ID, category.ID)
	quote.Pricing = domain.PricingSnapshot{
		TaxesEnabled:         true,
		Regime:               domain.RegimeMEI,
		ProductiveHoursMonth: 160,
	}
	err := s.SaveQuote(&quote)
	if err == nil || !strings.Contains(err.Error(), domain.MissingMEIDasError) {
		t.Fatalf("erro: esperado %q, obtido %v", domain.MissingMEIDasError, err)
	}
	quotes, _ := s.ListQuotes()
	if len(quotes) != 0 {
		t.Fatalf("orçamento inválido não deveria persistir: %+v", quotes)
	}
}

func TestSaveQuoteBlocksDenominator(t *testing.T) {
	s := newTestStore(t)

	printer := domainPrinter()
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domainTariff()
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domainFilament()
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	category := domainCategory()
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}

	quote := domainQuote(printer.ID, tariff.ID, filament.ID, category.ID)
	quote.MarginPercent = bp(90)
	quote.Pricing.Marketplace = &domain.MarketplaceSnapshot{
		MarketplaceName: "Canal",
		Inputs:          domain.MarketplaceInputs{Quantity: 1},
		Rules: []domain.MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base", RateBP: bp(14), Enabled: true},
		},
	}
	err := s.SaveQuote(&quote)
	if err == nil || !strings.Contains(err.Error(), domain.MarketplaceNoPriceError) {
		t.Fatalf("erro: esperado %q, obtido %v", domain.MarketplaceNoPriceError, err)
	}
	quotes, _ := s.ListQuotes()
	if len(quotes) != 0 {
		t.Fatalf("orçamento com denominador inválido não deveria persistir: %+v", quotes)
	}
}

func TestQuoteSnapshotKeepsFailureRateForTaxesOffDirect(t *testing.T) {
	s := newTestStore(t)

	printer := domainPrinter()
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domainTariff()
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domainFilament()
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	category := domainCategory()
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}

	q := domainQuote(printer.ID, tariff.ID, filament.ID, category.ID)
	q.Pricing = domain.PricingSnapshot{
		TaxesEnabled: false,
		FailureRate:  bp(5),
	}
	if err := s.SaveQuote(&q); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetQuote(q.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Pricing.FailureRate != bp(5) {
		t.Fatalf("snapshot taxes-off/direto não persistiu: %+v", got.Pricing)
	}
}
