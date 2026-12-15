package store

import (
	"encoding/json"
	"fmt"
	"path/filepath"
	"testing"
	"testing/fstest"

	"ledger/internal/domain"
)

func legacyV9Migrations(t *testing.T) fstest.MapFS {
	t.Helper()
	legacy := fstest.MapFS{}
	for _, name := range []string{
		"000001_initial_schema.up.sql",
		"000002_production_kanban.up.sql",
		"000003_production_deleted_at_index.up.sql",
		"000004_production_quote_snapshots.up.sql",
		"000005_production_printed_filaments.up.sql",
		"000006_production_column_capabilities.up.sql",
		"000007_production_cancellation_notes.up.sql",
		"000008_store_performance_indexes.up.sql",
		"000009_tax_engine.up.sql",
	} {
		data, err := migrationFiles.ReadFile("migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		legacy["migrations/"+name] = &fstest.MapFile{Data: data}
	}
	return legacy
}

func TestOpenMigratesMoneyRatesAndSnapshotsToIntegers(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v9.db")
	legacy := legacyV9Migrations(t)

	v9, err := open(path, legacy)
	if err != nil {
		t.Fatal(err)
	}
	now := "2026-01-01T00:00:00Z"
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := v9.db.Exec(query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	exec(`INSERT INTO printers (name, purchase_price, resale_price, lifespan_hours, power_watts, maintenance_per_hour) VALUES ('P', 123.45, 50.25, 1000, 250, 1.20)`)
	exec(`INSERT INTO tariffs (name, kwh_price) VALUES ('T', 0.8765)`)
	exec(`INSERT INTO filaments (name, price_per_kg) VALUES ('F', 99.99)`)
	exec(`INSERT INTO cost_categories (name, default_value) VALUES ('C', 2.50)`)
	exec(`INSERT INTO fiscal_profile (id, regime, das_monthly_mei, productive_hours_month, hybrid_enabled, cbs_rate, ibs_rate, reduced_das_rate, input_credit_percent) VALUES (1, 'SIMPLES', 76.55, 160, 1, 0.09, 0.05, 0.01, 0.10)`)
	exec(`INSERT INTO fiscal_rates (name, rate) VALUES ('Anexo', 0.045)`)
	exec(`INSERT INTO sales_channels (name, commission_percent, fixed_fee, seller_freight, tiers_json) VALUES ('Canal', 0.14, 4.00, 1.25, '[{"threshold":79.0,"fixedFee":0.0,"sellerFreight":20.0}]')`)
	var channelID int64
	if err := v9.db.QueryRow(`SELECT id FROM sales_channels WHERE name = 'Canal'`).Scan(&channelID); err != nil {
		t.Fatal(err)
	}
	legacySnapshot := fmt.Sprintf(`{
		"taxesEnabled": true,
		"regime": "MEI",
		"fiscalRateId": 1,
		"fiscalRateName": "Anexo",
		"fiscalRate": 0.045,
		"dasMonthlyMei": 76.55,
		"productiveHoursMonth": 160,
		"hybridEnabled": false,
		"cbsRate": 0.09,
		"ibsRate": 0.05,
		"reducedDasRate": 0.01,
		"inputCreditPercent": 0.10,
		"ncm": "3926.90.90",
		"ncmReduction": "STANDARD",
		"failureRate": 0.05,
		"channel": {
			"id": %d,
			"name": "Canal",
			"commissionPercent": 0.14,
			"fixedFee": 4.00,
			"sellerFreight": 1.25,
			"tiers": [{"threshold":79.0,"fixedFee":0.0,"sellerFreight":20.0}]
		}
	}`, channelID)
	exec(`INSERT INTO quotes (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json) VALUES ('Q', 1, 1, 25.5, 123.45, ?, ?, ?)`, now, now, legacySnapshot)
	directSnapshot := `{"taxesEnabled":false,"failureRate":0.05,"channel":{"id":0,"name":"Venda direta","commissionPercent":0,"fixedFee":0,"sellerFreight":0,"tiers":[]}}`
	exec(`INSERT INTO quotes (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json) VALUES ('Direct', 1, 1, 20, 10, ?, ?, ?)`, now, now, directSnapshot)
	if err := v9.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	assertInt := func(query string, want int64) {
		t.Helper()
		var got int64
		if err := s.db.QueryRow(query).Scan(&got); err != nil {
			t.Fatal(err)
		}
		if got != want {
			t.Fatalf("%s = %d, want %d", query, got, want)
		}
	}
	assertInt(`SELECT purchase_price FROM printers WHERE id = 1`, 12345)
	assertInt(`SELECT resale_price FROM printers WHERE id = 1`, 5025)
	assertInt(`SELECT maintenance_per_hour FROM printers WHERE id = 1`, 120)
	assertInt(`SELECT kwh_price FROM tariffs WHERE id = 1`, 88) // 0.8765 rounds to 0.88
	assertInt(`SELECT price_per_kg FROM filaments WHERE id = 1`, 9999)
	assertInt(`SELECT default_value FROM cost_categories WHERE id = 1`, 250)
	assertInt(`SELECT das_monthly_mei FROM fiscal_profile WHERE id = 1`, 7655)
	assertInt(`SELECT cbs_rate FROM fiscal_profile WHERE id = 1`, 900)
	assertInt(`SELECT rate FROM fiscal_rates WHERE name = 'Anexo'`, 450)
	assertInt(`SELECT margin_percent FROM products WHERE id = 1`, 2550)
	assertInt(`SELECT final_price FROM products WHERE id = 1`, 12345)

	var marketplaceID int64
	if err := s.db.QueryRow(`SELECT id FROM marketplaces WHERE slug = 'legacy-4'`).Scan(&marketplaceID); err != nil {
		t.Fatal(err)
	}
	var versionID int64
	if err := s.db.QueryRow(`SELECT id FROM marketplace_versions WHERE marketplace_id = ? AND active = 1`, marketplaceID).Scan(&versionID); err != nil {
		t.Fatal(err)
	}
	var commission, fixed, freight, tierFreight int64
	if err := s.db.QueryRow(`SELECT rate_bp FROM marketplace_rules WHERE version_id = ? AND group_key = 'commission_base'`, versionID).Scan(&commission); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT amount_cents FROM marketplace_rules WHERE version_id = ? AND group_key = 'fee_base' AND price_min_cents = 0`, versionID).Scan(&fixed); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT amount_cents FROM marketplace_rules WHERE version_id = ? AND group_key = 'shipping_base' AND price_min_cents = 0`, versionID).Scan(&freight); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT amount_cents FROM marketplace_rules WHERE version_id = ? AND group_key = 'shipping_base' AND price_min_cents = 7900`, versionID).Scan(&tierFreight); err != nil {
		t.Fatal(err)
	}
	if commission != 1400 || fixed != 400 || freight != 125 || tierFreight != 2000 {
		t.Fatalf("legacy marketplace rules = %d/%d/%d/%d", commission, fixed, freight, tierFreight)
	}

	var snapshotJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE id = 1`).Scan(&snapshotJSON); err != nil {
		t.Fatal(err)
	}
	var snapshot domain.PricingSnapshot
	if err := json.Unmarshal([]byte(snapshotJSON), &snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot.SchemaVersion != 2 ||
		snapshot.FiscalRate != 450 ||
		snapshot.DasMonthlyMEI != 7655 ||
		snapshot.FailureRate != 500 ||
		snapshot.Marketplace == nil ||
		snapshot.Marketplace.MarketplaceID == 0 ||
		snapshot.Marketplace.MarketplaceName != "Canal (legado)" ||
		snapshot.Marketplace.VersionLabel != "Migrado" ||
		len(snapshot.Marketplace.Rules) == 0 {
		t.Fatalf("pricing snapshot after migration = %+v", snapshot)
	}

	var directJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE name = 'Direct'`).Scan(&directJSON); err != nil {
		t.Fatal(err)
	}
	var direct domain.PricingSnapshot
	if err := json.Unmarshal([]byte(directJSON), &direct); err != nil {
		t.Fatal(err)
	}
	if direct.Marketplace != nil || direct.FailureRate != 500 {
		t.Fatalf("direct snapshot after migration = %+v", direct)
	}

	// The migrated tier must replace the flat fee/freight exactly at its
	// threshold, keeping the old resolver behavior on both sides of the band.
	feeByGroup := func(result domain.MarketplaceResult, group string) domain.Cents {
		t.Helper()
		var amount domain.Cents
		for _, item := range result.Items {
			if item.Group == group {
				amount += item.AmountCents
			}
		}
		return amount
	}
	below := domain.EvaluateMarketplace(*snapshot.Marketplace, snapshot.Marketplace.Inputs, 7899)
	atThreshold := domain.EvaluateMarketplace(*snapshot.Marketplace, snapshot.Marketplace.Inputs, 7900)
	if got := feeByGroup(below, "fee_base"); got != 400 {
		t.Fatalf("fixed fee below the tier = %v, want 4.00", got)
	}
	if got := feeByGroup(below, "shipping_base"); got != 125 {
		t.Fatalf("freight below the tier = %v, want 1.25", got)
	}
	if got := feeByGroup(atThreshold, "fee_base"); got != 0 {
		t.Fatalf("fixed fee at the tier = %v, want 0", got)
	}
	if got := feeByGroup(atThreshold, "shipping_base"); got != 2000 {
		t.Fatalf("freight at the tier = %v, want 20.00", got)
	}

	// Idempotent: a second migration run keeps the integers.
	if err := migrateMoneyData(s.db); err != nil {
		t.Fatal(err)
	}
	assertInt(`SELECT final_price FROM products WHERE id = 1`, 12345)
}

func TestLegacyMarketplaceMigrationKeepsMalformedSnapshotAuditable(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v9-malformed.db")
	legacy := legacyV9Migrations(t)

	v9, err := open(path, legacy)
	if err != nil {
		t.Fatal(err)
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := v9.db.Exec(query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	now := "2026-01-01T00:00:00Z"
	exec(`INSERT INTO printers (name, purchase_price, resale_price, lifespan_hours, power_watts, maintenance_per_hour) VALUES ('P', 100, 50, 1000, 250, 1)`)
	exec(`INSERT INTO tariffs (name, kwh_price) VALUES ('T', 1)`)
	// schemaVersion 2 makes the money migration skip the row, while the channel
	// shape no longer unmarshals after the marketplace path removed it. The
	// fiscal payload is still readable and must survive the fallback.
	raw := `{"schemaVersion":2,"taxesEnabled":true,"regime":"SIMPLES","fiscalRateId":1,"fiscalRateName":"Anexo","fiscalRate":450,"dasMonthlyMei":7655,"productiveHoursMonth":160,"hybridEnabled":false,"cbsRate":900,"ibsRate":500,"reducedDasRate":100,"inputCreditPercent":1000,"ncm":"3926.90.90","ncmReduction":"STANDARD","failureRate":500,"channel":{"id":"quebrado"}}`
	exec(`INSERT INTO quotes (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json) VALUES ('Malformed', 1, 1, 1000, 1000, ?, ?, ?)`, now, now, raw)
	if err := v9.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	var snapshotJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE name = 'Malformed'`).Scan(&snapshotJSON); err != nil {
		t.Fatal(err)
	}
	var snapshot domain.PricingSnapshot
	if err := json.Unmarshal([]byte(snapshotJSON), &snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot.SchemaVersion != domain.PricingSnapshotSchemaVersion ||
		snapshot.Marketplace != nil ||
		snapshot.MigrationError != migrationErrorLegacySnapshotUnmigratable ||
		snapshot.LegacySnapshot != raw {
		t.Fatalf("malformed snapshot fallback = %+v", snapshot)
	}
	if !snapshot.TaxesEnabled || snapshot.Regime != domain.RegimeSimples ||
		snapshot.FiscalRate != 450 || snapshot.DasMonthlyMEI != 7655 ||
		snapshot.CBSRate != 900 || snapshot.IBSRate != 500 ||
		snapshot.FailureRate != 500 {
		t.Fatalf("malformed snapshot fiscal payload was lost: %+v", snapshot)
	}

	legacyTable, err := tableExists(s.db, "legacy_sales_channels")
	if err != nil {
		t.Fatal(err)
	}
	if legacyTable {
		t.Fatal("legacy_sales_channels was not dropped")
	}
	removedSalesChannels, err := tableExists(s.db, "sales_channels")
	if err != nil {
		t.Fatal(err)
	}
	if removedSalesChannels {
		t.Fatal("sales_channels table should be removed by migration 000014")
	}
	hasPaymentMethods, err := tableExists(s.db, "payment_methods")
	if err != nil {
		t.Fatal(err)
	}
	if !hasPaymentMethods {
		t.Fatal("payment_methods table was not created")
	}
	var methodCount int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM payment_methods`).Scan(&methodCount); err != nil {
		t.Fatal(err)
	}
	if methodCount != 3 {
		t.Fatalf("seeded payment methods = %d, want 3", methodCount)
	}
	var marker string
	if err := s.db.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, legacyMarketplaceMigrationKey).Scan(&marker); err != nil {
		t.Fatal(err)
	}
	if marker != "done" {
		t.Fatalf("legacy marketplace marker = %q", marker)
	}

	if err := migrateLegacyChannelsAndProducts(s.db); err != nil {
		t.Fatal(err)
	}
	var afterJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE name = 'Malformed'`).Scan(&afterJSON); err != nil {
		t.Fatal(err)
	}
	if afterJSON != snapshotJSON {
		t.Fatalf("migration is not idempotent:\n%s\n%s", snapshotJSON, afterJSON)
	}
}

func TestLegacyDefaultChannelProductResolvesBuiltinMarketplace(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v9-default-channel.db")
	legacy := legacyV9Migrations(t)

	v9, err := open(path, legacy)
	if err != nil {
		t.Fatal(err)
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := v9.db.Exec(query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	now := "2026-01-01T00:00:00Z"
	exec(`INSERT INTO printers (name, purchase_price, resale_price, lifespan_hours, power_watts, maintenance_per_hour) VALUES ('P', 100, 50, 1000, 250, 1)`)
	exec(`INSERT INTO tariffs (name, kwh_price) VALUES ('T', 1)`)
	// The v9 schema already seeds a default Shopee channel. It is not migrated
	// as a custom marketplace because the builtin seed represents it; the
	// frozen product snapshot must still point at that builtin instead of a
	// phantom marketplace id 0.
	var shopeeChannelID int64
	if err := v9.db.QueryRow(`SELECT id FROM sales_channels WHERE name = 'Shopee'`).Scan(&shopeeChannelID); err != nil {
		t.Fatal(err)
	}
	legacySnapshot := fmt.Sprintf(`{"taxesEnabled":false,"failureRate":0,"channel":{"id":%d,"name":"Shopee","commissionPercent":0.14,"fixedFee":4.00,"sellerFreight":0.00,"tiers":[]}}`, shopeeChannelID)
	exec(`INSERT INTO quotes (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json) VALUES ('Default channel', 1, 1, 1000, 1000, ?, ?, ?)`, now, now, legacySnapshot)
	if err := v9.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	var snapshotJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE name = 'Default channel'`).Scan(&snapshotJSON); err != nil {
		t.Fatal(err)
	}
	var snapshot domain.PricingSnapshot
	if err := json.Unmarshal([]byte(snapshotJSON), &snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot.Marketplace == nil {
		t.Fatal("default channel product lost its marketplace snapshot")
	}
	var shopeeID, versionID int64
	if err := s.db.QueryRow(`SELECT id FROM marketplaces WHERE slug = 'shopee'`).Scan(&shopeeID); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT id FROM marketplace_versions WHERE marketplace_id = ? AND active = 1`, shopeeID).Scan(&versionID); err != nil {
		t.Fatal(err)
	}
	if snapshot.Marketplace.MarketplaceID != shopeeID || snapshot.Marketplace.VersionID != versionID {
		t.Fatalf("snapshot marketplace identity = %d/%d, want %d/%d",
			snapshot.Marketplace.MarketplaceID, snapshot.Marketplace.VersionID, shopeeID, versionID)
	}
	if snapshot.Marketplace.MarketplaceName != "Shopee" {
		t.Fatalf("snapshot marketplace name = %q", snapshot.Marketplace.MarketplaceName)
	}
	result := domain.EvaluateMarketplace(*snapshot.Marketplace, snapshot.Marketplace.Inputs, 10000)
	if result.FeesCents != 1800 {
		t.Fatalf("snapshot fees = %v, want 18.00 (14%% + 4.00)", result.FeesCents)
	}
	var legacyCount int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM marketplaces WHERE slug = ?`, fmt.Sprintf("legacy-%d", shopeeChannelID)).Scan(&legacyCount); err != nil {
		t.Fatal(err)
	}
	if legacyCount != 0 {
		t.Fatal("default channel should not create a duplicate legacy marketplace")
	}
}

func TestRepairLegacyMarketplaceSnapshotIDs(t *testing.T) {
	path := filepath.Join(t.TempDir(), "repair.db")
	s, err := open(path, migrationFiles)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	if err := seedMarketplaceDefaults(s.db); err != nil {
		t.Fatal(err)
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := s.db.Exec(query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	now := "2026-01-01T00:00:00Z"
	exec(`INSERT INTO printers (name, purchase_price, resale_price, lifespan_hours, power_watts, maintenance_per_hour) VALUES ('P', 100, 50, 1000, 250, 1)`)
	exec(`INSERT INTO tariffs (name, kwh_price) VALUES ('T', 1)`)

	phantom := domain.PricingSnapshot{
		SchemaVersion: domain.PricingSnapshotSchemaVersion,
		Marketplace: &domain.MarketplaceSnapshot{
			MarketplaceName: "Shopee",
			VersionLabel:    "Migrado",
			Inputs:          domain.MarketplaceInputs{Quantity: 1},
			Rules: []domain.MarketplaceRule{{
				GroupKey: "commission_base", Kind: "commission", Calc: "percent",
				Label: "Comissão Base", Priority: 10, Enabled: true, RateBP: 1400,
			}},
		},
	}
	phantomJSON, err := json.Marshal(phantom)
	if err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO products (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json) VALUES ('Phantom', 1, 1, 1000, 1000, ?, ?, ?)`, now, now, string(phantomJSON))

	unknown := domain.PricingSnapshot{
		SchemaVersion: domain.PricingSnapshotSchemaVersion,
		Marketplace: &domain.MarketplaceSnapshot{
			MarketplaceName: "Fantasma",
			VersionLabel:    "Migrado",
			Inputs:          domain.MarketplaceInputs{Quantity: 1},
			Rules: []domain.MarketplaceRule{{
				GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit",
				Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 400,
			}},
		},
	}
	unknownJSON, err := json.Marshal(unknown)
	if err != nil {
		t.Fatal(err)
	}
	exec(`INSERT INTO products (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json) VALUES ('Unknown', 1, 1, 1000, 1000, ?, ?, ?)`, now, now, string(unknownJSON))

	if err := repairLegacyMarketplaceSnapshotIDs(s.db); err != nil {
		t.Fatal(err)
	}

	var shopeeID, shopeeVersion int64
	if err := s.db.QueryRow(`SELECT id FROM marketplaces WHERE slug = 'shopee'`).Scan(&shopeeID); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT id FROM marketplace_versions WHERE marketplace_id = ? AND active = 1`, shopeeID).Scan(&shopeeVersion); err != nil {
		t.Fatal(err)
	}
	var fixedJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE name = 'Phantom'`).Scan(&fixedJSON); err != nil {
		t.Fatal(err)
	}
	var fixed domain.PricingSnapshot
	if err := json.Unmarshal([]byte(fixedJSON), &fixed); err != nil {
		t.Fatal(err)
	}
	if fixed.Marketplace == nil ||
		fixed.Marketplace.MarketplaceID != shopeeID ||
		fixed.Marketplace.VersionID != shopeeVersion ||
		fixed.Marketplace.MarketplaceName != "Shopee" ||
		len(fixed.Marketplace.Rules) != 1 {
		t.Fatalf("repaired snapshot = %+v", fixed.Marketplace)
	}

	var droppedJSON string
	if err := s.db.QueryRow(`SELECT pricing_snapshot_json FROM products WHERE name = 'Unknown'`).Scan(&droppedJSON); err != nil {
		t.Fatal(err)
	}
	var dropped domain.PricingSnapshot
	if err := json.Unmarshal([]byte(droppedJSON), &dropped); err != nil {
		t.Fatal(err)
	}
	if dropped.Marketplace != nil ||
		dropped.MigrationError != migrationErrorLegacyChannelUnresolved ||
		dropped.LegacySnapshot != string(unknownJSON) {
		t.Fatalf("unresolved snapshot = %+v", dropped)
	}

	var marker string
	if err := s.db.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, legacyMarketplaceSnapshotRepairKey).Scan(&marker); err != nil {
		t.Fatal(err)
	}
	if marker != "done" {
		t.Fatalf("repair marker = %q", marker)
	}
}

func TestConvertPricingSnapshotFallbackPreservesRawData(t *testing.T) {
	raw := `{"taxesEnabled":true,"fiscalRate":"not-a-number"}`
	converted, changed, err := convertPricingSnapshot(raw)
	if err != nil {
		t.Fatal(err)
	}
	if !changed {
		t.Fatal("a v1 snapshot should be converted")
	}
	var snapshot domain.PricingSnapshot
	if err := json.Unmarshal([]byte(converted), &snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot.SchemaVersion != domain.PricingSnapshotSchemaVersion ||
		snapshot.MigrationError != migrationErrorPricingSnapshotUnmigratable ||
		snapshot.LegacySnapshot != raw {
		t.Fatalf("fallback snapshot = %+v", snapshot)
	}
}
