package main

import (
	"math"
	"path/filepath"
	"testing"

	"ledger/internal/domain"
	"ledger/internal/store"
)

func newTestQuoteService(t *testing.T) *LedgerService {
	t.Helper()
	s, err := store.Open(filepath.Join(t.TempDir(), "ledger.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() {
		if err := s.Close(); err != nil {
			t.Errorf("close test store: %v", err)
		}
	})
	return &LedgerService{store: s}
}

func seedQuoteService(t *testing.T, service *LedgerService) (domain.Printer, domain.Tariff, domain.Filament) {
	t.Helper()
	printer := domain.Printer{Name: "Test printer", PurchasePrice: 10000, ResalePrice: 10000, LifespanHours: 1000, PowerWatts: 1000}
	if err := service.store.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domain.Tariff{Name: "Test tariff", KwhPrice: 100}
	if err := service.store.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domain.Filament{Name: "Test filament", PricePerKg: 100000, Source: "manual"}
	if err := service.store.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	return printer, tariff, filament
}

func TestQuoteServiceConvertsDurationAtBoundary(t *testing.T) {
	service := newTestQuoteService(t)
	printer, tariff, filament := seedQuoteService(t, service)
	form := domain.QuoteEditor{
		Name:       "Duration test",
		PrinterID:  printer.ID,
		TariffID:   tariff.ID,
		Filaments:  []domain.QuoteEditorFilament{{FilamentID: filament.ID, PrintTime: "1h57m", WeightG: 1}},
		FixedCosts: []domain.QuoteFixedCost{},
	}

	costs, err := service.CalculateQuote(form)
	if err != nil {
		t.Fatal(err)
	}
	if costs.Energy != 195 {
		t.Fatalf("energy cost = %v, want 1.95", costs.Energy)
	}

	saved, err := service.SaveQuote(form)
	if err != nil {
		t.Fatal(err)
	}
	if saved.ID == 0 || saved.Filaments[0].PrintTime != "1h57m" {
		t.Fatalf("SaveQuote returned unexpected form: %+v", saved)
	}

	stored, err := service.store.GetQuote(saved.ID)
	if err != nil {
		t.Fatal(err)
	}
	if math.Abs(stored.Filaments[0].PrintTimeHours-1.95) > 1e-12 {
		t.Fatalf("stored print time = %.12f hours, want 1.95", stored.Filaments[0].PrintTimeHours)
	}

	loaded, err := service.GetQuote(saved.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.Filaments[0].PrintTime != "1h57m" {
		t.Fatalf("GetQuote returned print time %q, want 1h57m", loaded.Filaments[0].PrintTime)
	}
}

func TestQuoteServiceRejectsInvalidDurationBeforeSaving(t *testing.T) {
	service := newTestQuoteService(t)
	_, err := service.SaveQuote(domain.QuoteEditor{
		Filaments: []domain.QuoteEditorFilament{{FilamentID: 1, PrintTime: "2m1h", WeightG: 10}},
	})
	if err == nil {
		t.Fatal("SaveQuote accepted an invalid print duration")
	}

	quotes, err := service.store.ListQuotes()
	if err != nil {
		t.Fatal(err)
	}
	if len(quotes) != 0 {
		t.Fatalf("invalid duration persisted %d quote(s)", len(quotes))
	}
}

func TestReverseQuoteService(t *testing.T) {
	service := newTestQuoteService(t)
	printer, tariff, filament := seedQuoteService(t, service)

	marketplaces, err := service.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	var shopee domain.Marketplace
	for _, marketplace := range marketplaces {
		if marketplace.Name == "Shopee" {
			shopee = marketplace
			break
		}
	}
	if shopee.ID == 0 {
		t.Fatal("preset Shopee não encontrado")
	}
	snapshot, err := service.GetMarketplaceSnapshot(shopee.ID)
	if err != nil {
		t.Fatal(err)
	}

	form := domain.QuoteEditor{
		Name:          "Reverse service",
		PrinterID:     printer.ID,
		TariffID:      tariff.ID,
		MarginPercent: 2500,
		Filaments:     []domain.QuoteEditorFilament{{FilamentID: filament.ID, PrintTime: "1h", WeightG: 10}},
		FixedCosts:    []domain.QuoteFixedCost{},
		Pricing: domain.PricingSnapshot{
			TaxesEnabled:         true,
			Regime:               domain.RegimeMEI,
			DasMonthlyMEI:        7600,
			ProductiveHoursMonth: 160,
			Marketplace:          &snapshot,
		},
	}
	saved, err := service.SaveQuote(form)
	if err != nil {
		t.Fatal(err)
	}

	result, err := service.ReverseQuote(saved.ID, saved.FinalPrice)
	if err != nil {
		t.Fatal(err)
	}
	// Reversing at the saved price must reconstruct the same cent-rounded
	// margin and profit the quote was saved with.
	wantProfit := domain.ApplyBP(saved.FinalPrice, saved.MarginPercent)
	if result.Profit != wantProfit {
		t.Fatalf("reverse profit = %v, want %v (margin %v on price %v)",
			result.Profit, wantProfit, saved.MarginPercent, saved.FinalPrice)
	}
	wantMargin := domain.BasisPoints(domain.RoundDiv(
		int64(result.Profit)*domain.BasisPointsScale, int64(result.FinalPrice)))
	if result.RealMarginPercent != wantMargin {
		t.Fatalf("reverse margin = %v, want %v from profit %v",
			result.RealMarginPercent, wantMargin, result.Profit)
	}
	if got := result.FinalPrice - result.Commission - result.FixedFee - result.Freight - result.Taxes - result.Profit; got != result.ProductionCost {
		t.Fatalf("reverse components reconcile to cost %v, want %v", got, result.ProductionCost)
	}
	if result.Loss {
		t.Fatal("reverse at the saved price should not report a loss")
	}
	if result.ProductionCost <= 0 {
		t.Fatalf("reverse production cost = %v, want > 0", result.ProductionCost)
	}
}
