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

func TestSalesChannelsRoundTripAndTiers(t *testing.T) {
	s := newTestStore(t)

	seeded, err := s.ListSalesChannels()
	if err != nil {
		t.Fatal(err)
	}
	if len(seeded) != 3 {
		t.Fatalf("presets: esperado 3 canais, obtido %d: %+v", len(seeded), seeded)
	}
	names := []string{seeded[0].Name, seeded[1].Name, seeded[2].Name}
	if names[0] != "Elo7" || names[1] != "Mercado Livre" || names[2] != "Shopee" {
		t.Fatalf("presets fora de ordem: %v", names)
	}

	channel := domain.SalesChannel{
		Name:              "Canal de teste",
		CommissionPercent: bp(10),
		FixedFee:          cents(2),
		SellerFreight:     cents(1),
		Tiers: []domain.SalesChannelTier{
			{Threshold: cents(50), FixedFee: cents(1), SellerFreight: cents(5)},
			{Threshold: cents(20), FixedFee: 0, SellerFreight: cents(3)},
		},
	}
	if err := s.SaveSalesChannel(&channel); err != nil {
		t.Fatal(err)
	}
	if channel.ID == 0 {
		t.Fatal("SaveSalesChannel deveria atribuir ID")
	}
	if len(channel.Tiers) != 2 || channel.Tiers[0].Threshold != cents(20) || channel.Tiers[1].Threshold != cents(50) {
		t.Fatalf("faixas deveriam ser ordenadas: %+v", channel.Tiers)
	}

	list, err := s.ListSalesChannels()
	if err != nil {
		t.Fatal(err)
	}
	var found *domain.SalesChannel
	for i := range list {
		if list[i].ID == channel.ID {
			found = &list[i]
			break
		}
	}
	if found == nil {
		t.Fatal("canal salvo não apareceu na listagem")
	}
	if len(found.Tiers) != 2 || found.Tiers[0].Threshold != cents(20) || found.Tiers[1].SellerFreight != cents(5) {
		t.Fatalf("faixas divergentes após round-trip: %+v", found.Tiers)
	}

	channel.Name = "Canal editado"
	if err := s.SaveSalesChannel(&channel); err != nil {
		t.Fatal(err)
	}
	list, _ = s.ListSalesChannels()
	if list[0].Name != "Canal editado" {
		t.Fatalf("edição do canal divergente: %+v", list[0])
	}

	if err := s.DeleteSalesChannel(channel.ID); err != nil {
		t.Fatal(err)
	}
	list, _ = s.ListSalesChannels()
	if len(list) != 3 {
		t.Fatalf("canal deveria ter sido removido: %+v", list)
	}
	if err := s.DeleteSalesChannel(channel.ID); !errors.Is(err, sql.ErrNoRows) {
		t.Fatalf("remover canal inexistente: esperado sql.ErrNoRows, obtido %v", err)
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

	channel := domain.SalesChannel{
		ID: 10, Name: "Shopee", CommissionPercent: bp(14), FixedFee: cents(4),
		Tiers: []domain.SalesChannelTier{{Threshold: cents(79), FixedFee: 0, SellerFreight: cents(20)}},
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
		Channel:              channel.Snapshot(),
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
		got.Pricing.Channel.Name != "Shopee" ||
		len(got.Pricing.Channel.Tiers) != 1 ||
		got.Pricing.Channel.Tiers[0].Threshold != cents(79) {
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
	quote.Pricing.Channel = domain.SalesChannel{Name: "Canal", CommissionPercent: bp(14)}.Snapshot()
	err := s.SaveQuote(&quote)
	if err == nil || !strings.Contains(err.Error(), domain.DenominatorError) {
		t.Fatalf("erro: esperado %q, obtido %v", domain.DenominatorError, err)
	}
	quotes, _ := s.ListQuotes()
	if len(quotes) != 0 {
		t.Fatalf("orçamento com denominador inválido não deveria persistir: %+v", quotes)
	}
}

func TestQuoteComparisonUsesSelectedChannelSnapshot(t *testing.T) {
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

	channels, err := s.ListSalesChannels()
	if err != nil {
		t.Fatal(err)
	}
	shopeeIndex := -1
	for i := range channels {
		if channels[i].Name == "Shopee" {
			shopeeIndex = i
			break
		}
	}
	if shopeeIndex < 0 {
		t.Fatal("preset Shopee não encontrado")
	}
	shopee := channels[shopeeIndex]

	quote := domainQuote(printer.ID, tariff.ID, filament.ID, category.ID)
	quote.MarginPercent = bp(25)
	quote.Pricing.Channel = shopee.Snapshot()
	if err := s.SaveQuote(&quote); err != nil {
		t.Fatal(err)
	}
	savedPrice := quote.FinalPrice

	// O canal atual ganha uma faixa que mudaria o preço; o orçamento salvo
	// precisa continuar usando o snapshot do canal selecionado.
	channels[shopeeIndex].Tiers = []domain.SalesChannelTier{{Threshold: cents(1), FixedFee: 0, SellerFreight: cents(20)}}
	if err := s.SaveSalesChannel(&channels[shopeeIndex]); err != nil {
		t.Fatal(err)
	}

	got, err := s.GetQuote(quote.ID)
	if err != nil {
		t.Fatal(err)
	}
	costs, err := s.CalculateQuote(&got)
	if err != nil {
		t.Fatal(err)
	}
	if costs.Selected.FinalPrice != savedPrice {
		t.Fatalf("preço do snapshot mudou: %v != %v", costs.Selected.FinalPrice, savedPrice)
	}
	var comparison *domain.ChannelCosts
	for i := range costs.Channels {
		if costs.Channels[i].ID == shopee.ID {
			comparison = &costs.Channels[i]
			break
		}
	}
	if comparison == nil {
		t.Fatal("canal selecionado não apareceu na comparação")
	}
	if comparison.FixedFee != cents(4) || comparison.Freight != 0 {
		t.Fatalf("comparação deveria usar o snapshot do canal: fixa=%v frete=%v", comparison.FixedFee, comparison.Freight)
	}
	if comparison.Profit != costs.Selected.Profit {
		t.Fatalf("lucro da comparação difere do selecionado: %v != %v", comparison.Profit, costs.Selected.Profit)
	}

	// Um orçamento novo com o canal atual usa a faixa normalmente.
	current := got
	current.Pricing.Channel = channels[shopeeIndex].Snapshot()
	current.FinalPrice = 0
	currentCosts, err := s.CalculateQuote(&current)
	if err != nil {
		t.Fatal(err)
	}
	if currentCosts.Selected.FixedFee != 0 || currentCosts.Selected.Freight != cents(20) {
		t.Fatalf("canal atual deveria aplicar a faixa: fixa=%v frete=%v", currentCosts.Selected.FixedFee, currentCosts.Selected.Freight)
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
		Channel:      domain.ChannelSnapshot{ID: 0, Name: "Venda direta"},
	}
	if err := s.SaveQuote(&q); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetQuote(q.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Pricing.FailureRate != bp(5) || got.Pricing.Channel.Name != "Venda direta" {
		t.Fatalf("snapshot taxes-off/direto não persistiu: %+v", got.Pricing)
	}
}
