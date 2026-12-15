package store

import (
	"strings"
	"testing"

	"ledger/internal/domain"
)

func findMarketplace(t *testing.T, list []domain.Marketplace, slug string) domain.Marketplace {
	t.Helper()
	for _, marketplace := range list {
		if marketplace.Slug == slug {
			return marketplace
		}
	}
	t.Fatalf("marketplace %q not found", slug)
	return domain.Marketplace{}
}

func activeVersion(t *testing.T, marketplace domain.Marketplace) domain.MarketplaceVersionSummary {
	t.Helper()
	for _, version := range marketplace.Versions {
		if version.Active {
			return version
		}
	}
	t.Fatalf("marketplace %q has no active version", marketplace.Slug)
	return domain.MarketplaceVersionSummary{}
}

func TestMarketplaceSeedAndVersioning(t *testing.T) {
	s := newTestStore(t)
	marketplaces, err := s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	if len(marketplaces) != 3 {
		t.Fatalf("seeded marketplaces = %d, want 3", len(marketplaces))
	}
	shopee := findMarketplace(t, marketplaces, "shopee")
	if !shopee.Builtin {
		t.Fatal("Shopee seed should be builtin")
	}
	shopeeActive := activeVersion(t, shopee)
	version, err := s.GetMarketplaceVersion(shopeeActive.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(version.Rules) < 10 || len(version.Inputs) == 0 {
		t.Fatalf("Shopee seed incomplete: %d rules, %d inputs", len(version.Rules), len(version.Inputs))
	}

	copied, err := s.DuplicateMarketplaceVersion(version.ID, "Cópia de teste")
	if err != nil {
		t.Fatal(err)
	}
	if copied.ID == 0 || copied.Active || copied.Revision != version.Revision+1 {
		t.Fatalf("duplicated version = %+v", copied)
	}
	if err := s.ActivateMarketplaceVersion(copied.ID); err != nil {
		t.Fatal(err)
	}
	list, err := s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	shopee = findMarketplace(t, list, "shopee")
	active := activeVersion(t, shopee)
	if active.ID != copied.ID {
		t.Fatalf("active version = %d, want %d", active.ID, copied.ID)
	}
}

func TestMarketplaceValidationRejectsOverlappingBands(t *testing.T) {
	s := newTestStore(t)
	list, err := s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	marketplace := findMarketplace(t, list, "elo7")
	version := domain.MarketplaceVersion{
		MarketplaceID: marketplace.ID,
		Label:         "Faixas inválidas",
		Rules: []domain.MarketplaceRule{
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "A", RateBP: 0, AmountCents: 100, PriceMaxCents: 1000, Enabled: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "B", RateBP: 0, AmountCents: 200, PriceMinCents: 1000, PriceMaxCents: 2000, Enabled: true},
		},
	}
	err = s.SaveMarketplaceVersion(&version)
	if err == nil || !strings.Contains(err.Error(), "sobrepõem") {
		t.Fatalf("expected overlapping-band validation, got %v", err)
	}
}

func TestMarketplaceExportImportAndRestore(t *testing.T) {
	s := newTestStore(t)
	list, err := s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	elo7 := findMarketplace(t, list, "elo7")
	active := activeVersion(t, elo7)
	raw, err := s.ExportMarketplaceVersion(active.ID)
	if err != nil {
		t.Fatal(err)
	}
	imported, err := s.ImportMarketplaceVersion(elo7.ID, raw)
	if err != nil {
		t.Fatal(err)
	}
	if imported.Active || imported.MarketplaceID != elo7.ID || imported.ID == 0 {
		t.Fatalf("imported version = %+v", imported)
	}

	if err := s.RestoreMarketplaceDefaults(); err != nil {
		t.Fatal(err)
	}
	list, err = s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 3 {
		t.Fatalf("restored marketplaces = %d, want 3", len(list))
	}
	for _, marketplace := range list {
		if len(marketplace.Versions) != 1 || !marketplace.Versions[0].Active {
			t.Fatalf("restored %q versions = %+v", marketplace.Slug, marketplace.Versions)
		}
	}
}

func TestDeleteMarketplaceBlockedWhenUsedByOrder(t *testing.T) {
	s := newTestStore(t)
	market, err := s.CreateMarketplace("Loja Usada")
	if err != nil {
		t.Fatal(err)
	}
	payment, err := s.GetDefaultPaymentMethod()
	if err != nil {
		t.Fatal(err)
	}
	now := orderNow()
	if _, err := s.db.Exec(`
		INSERT INTO orders (
			code, status, sales_channel_type, marketplace_id, payment_method_id, created_at, updated_at
		) VALUES ('ORD-9001', 'draft', 'MARKETPLACE', ?, ?, ?, ?)`,
		market.ID, payment.ID, now, now); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteMarketplace(market.ID); err == nil || !strings.Contains(err.Error(), "vinculado a um pedido") {
		t.Fatalf("DeleteMarketplace while used = %v, want in-use error", err)
	}
	if _, err := s.db.Exec(`DELETE FROM orders WHERE code = 'ORD-9001'`); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteMarketplace(market.ID); err != nil {
		t.Fatalf("DeleteMarketplace after releasing order: %v", err)
	}
}

func TestSeedRulesProduceDocumentedSteps(t *testing.T) {
	s := newTestStore(t)
	list, err := s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	shopee := findMarketplace(t, list, "shopee")
	version, err := s.GetMarketplaceVersion(activeVersion(t, shopee).ID)
	if err != nil {
		t.Fatal(err)
	}
	snapshot := domain.MarketplaceSnapshot{
		MarketplaceID: shopee.ID, MarketplaceName: shopee.Name,
		VersionID: version.ID, VersionLabel: version.Label,
		Inputs: domain.MarketplaceInputs{Quantity: 1},
		Rules:  version.Rules, WeightTables: version.WeightTables,
	}
	before := domain.EvaluateMarketplace(snapshot, snapshot.Inputs, 7999)
	after := domain.EvaluateMarketplace(snapshot, snapshot.Inputs, 8000)
	if before.NetCents != 5949 || after.NetCents != 5280 {
		t.Fatalf("Shopee seed steps = %v/%v, want 59.49/52.80", before.NetCents, after.NetCents)
	}
	cpfInputs := snapshot.Inputs
	cpfInputs.AccountType = "cpf"
	cpfInputs.OrdersLast90d = 450
	cpf := domain.EvaluateMarketplace(snapshot, cpfInputs, 1000)
	if cpf.FeesCents != 900 {
		t.Fatalf("Shopee seed CPF fees = %v, want 9.00", cpf.FeesCents)
	}

	ml := findMarketplace(t, list, "mercado-livre")
	mlVersion, err := s.GetMarketplaceVersion(activeVersion(t, ml).ID)
	if err != nil {
		t.Fatal(err)
	}
	mlSnapshot := domain.MarketplaceSnapshot{
		MarketplaceID: ml.ID, MarketplaceName: ml.Name,
		VersionID: mlVersion.ID, VersionLabel: mlVersion.Label,
		Inputs: domain.MarketplaceInputs{Quantity: 1, ShippingMode: "envio_proprio"},
		Rules:  mlVersion.Rules, WeightTables: mlVersion.WeightTables,
	}
	if got := domain.EvaluateMarketplace(mlSnapshot, mlSnapshot.Inputs, 1000).FeesCents; got != 640 {
		t.Fatalf("ML seed fees at 10.00 = %v, want 6.40", got)
	}
	if got := domain.EvaluateMarketplace(mlSnapshot, mlSnapshot.Inputs, 7900).FeesCents; got != 1106 {
		t.Fatalf("ML seed fees at 79.00 = %v, want 11.06", got)
	}
}

func TestProductFreezesMarketplaceSnapshot(t *testing.T) {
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
	list, err := s.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	shopee := findMarketplace(t, list, "shopee")
	version, err := s.GetMarketplaceVersion(activeVersion(t, shopee).ID)
	if err != nil {
		t.Fatal(err)
	}
	snapshot := domain.MarketplaceSnapshot{
		MarketplaceID: shopee.ID, MarketplaceName: shopee.Name,
		VersionID: version.ID, VersionLabel: version.Label,
		Inputs: domain.MarketplaceInputs{Quantity: 1},
		Fields: version.Inputs, Rules: version.Rules, WeightTables: version.WeightTables,
	}
	product := domainProduct(printer.ID, tariff.ID, filament.ID, category.ID)
	product.MarginPercent = 2000
	product.Pricing.Marketplace = &snapshot
	if err := s.SaveProduct(&product); err != nil {
		t.Fatal(err)
	}
	got, err := s.GetProduct(product.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Pricing.Marketplace == nil ||
		got.Pricing.Marketplace.MarketplaceName != "Shopee" ||
		got.Pricing.Marketplace.VersionID != version.ID ||
		len(got.Pricing.Marketplace.Rules) != len(version.Rules) {
		t.Fatalf("marketplace snapshot did not round-trip: %+v", got.Pricing.Marketplace)
	}
	if got.FinalPrice <= 0 {
		t.Fatalf("marketplace product final price = %v, want > 0", got.FinalPrice)
	}
}
