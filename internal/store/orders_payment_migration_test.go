package store

import (
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"ledger/internal/domain"
)

func legacyV13Migrations(t *testing.T) fstest.MapFS {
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
		"000010_money_int64.up.sql",
		"000011_marketplace_engine.up.sql",
		"000012_rename_quotes_to_products.up.sql",
		"000013_orders_clients_sales_channels.up.sql",
	} {
		data, err := migrationFiles.ReadFile("migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		legacy["migrations/"+name] = &fstest.MapFile{Data: data}
	}
	return legacy
}

func TestMigration14MovesDirectChannelToPaymentMethodAndPreservesOrder(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v13.db")
	v13, err := open(path, legacyV13Migrations(t))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := v13.db.Exec(`
		UPDATE sales_channels SET fixed_fee_per_order = 350, payment_gateway_rate = 250,
			anticipation_fee = 50 WHERE name = 'Pix / Dinheiro';
		INSERT INTO orders (
			code, status, client_name, sales_channel_id, fixed_fee_snapshot,
			payment_gateway_rate_snapshot, anticipation_fee_snapshot, created_at, updated_at
		) SELECT 'PED-0001', 'draft', 'Ana', id, 350, 250, 50,
			'2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
		FROM sales_channels WHERE name = 'Pix / Dinheiro';
		INSERT INTO production_orders (title, created_at, updated_at)
		VALUES ('#PED-0001 - Ana', '2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z');
	`); err != nil {
		v13.Close()
		t.Fatal(err)
	}
	if err := v13.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	var pixFixed, pixGateway, pixAnticipation int64
	if err := s.db.QueryRow(`
		SELECT fixed_fee_per_order, payment_gateway_rate, anticipation_fee
		FROM payment_methods WHERE name = 'Pix'`).
		Scan(&pixFixed, &pixGateway, &pixAnticipation); err != nil {
		t.Fatal(err)
	}
	if pixFixed != 350 || pixGateway != 250 || pixAnticipation != 50 {
		t.Fatalf("migrated Pix fees = %d/%d/%d, want 350/250/50", pixFixed, pixGateway, pixAnticipation)
	}

	var prefix string
	if err := s.db.QueryRow(`SELECT value FROM schema_meta WHERE key = 'order_code_prefix'`).Scan(&prefix); err != nil {
		t.Fatal(err)
	}
	if prefix != "ORD" {
		t.Fatalf("seeded order code prefix = %q, want ORD", prefix)
	}

	var orderCode, channelType, paymentName string
	var paymentMethodID, fixedFee, paymentFixed, gateway, anticipation int64
	if err := s.db.QueryRow(`
		SELECT code, sales_channel_type, payment_method_id, payment_method_name_snapshot,
			fixed_fee_snapshot, payment_fixed_fee_snapshot, payment_gateway_rate_snapshot,
			anticipation_fee_snapshot
		FROM orders WHERE id = 1`).
		Scan(&orderCode, &channelType, &paymentMethodID, &paymentName, &fixedFee, &paymentFixed, &gateway, &anticipation); err != nil {
		t.Fatal(err)
	}
	if orderCode != "ORD-0001" {
		t.Fatalf("migrated order code = %q, want ORD-0001", orderCode)
	}
	var productionTitle string
	if err := s.db.QueryRow(`SELECT title FROM production_orders WHERE id = 1`).Scan(&productionTitle); err != nil {
		t.Fatal(err)
	}
	if productionTitle != "#ORD-0001 - Ana" {
		t.Fatalf("migrated production title = %q, want #ORD-0001 - Ana", productionTitle)
	}
	if channelType != "DIRECT" || paymentMethodID == 0 || paymentName != "Pix" ||
		fixedFee != 0 || paymentFixed != 350 || gateway != 250 || anticipation != 50 {
		t.Fatalf("migrated order = %s/%d/%s fixed=%d paymentFixed=%d gateway=%d anticipation=%d",
			channelType, paymentMethodID, paymentName, fixedFee, paymentFixed, gateway, anticipation)
	}
}

func TestMigration14NormalizesLegacyDirectChannelSnapshot(t *testing.T) {
	path := filepath.Join(t.TempDir(), "v13.db")
	v13, err := open(path, legacyV13Migrations(t))
	if err != nil {
		t.Fatal(err)
	}
	if _, err := v13.db.Exec(`
		UPDATE sales_channels SET fixed_fee_per_order = 150, payment_gateway_rate = 250,
			anticipation_fee = 200 WHERE name = 'Cartão / Link';
		INSERT INTO orders (
			code, status, client_name, sales_channel_id, fixed_fee_snapshot,
			payment_gateway_rate_snapshot, anticipation_fee_snapshot,
			sales_channel_snapshot_json, created_at, updated_at
		) SELECT 'PED-0002', 'confirmed', 'Bia', id, 150, 250, 200,
			'{"channel":{"id":2,"name":"Cartão / Link","channelType":"DIRECT_CARD_LINK","marketplaceId":0,"fixedFeePerOrder":150,"paymentGatewayRate":250,"anticipationFee":200,"isDefault":false}}',
			'2026-01-01T00:00:00Z', '2026-01-01T00:00:00Z'
		FROM sales_channels WHERE name = 'Cartão / Link';
	`); err != nil {
		v13.Close()
		t.Fatal(err)
	}
	if err := v13.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	var raw string
	var paymentName string
	if err := s.db.QueryRow(`
		SELECT sales_channel_snapshot_json, payment_method_name_snapshot
		FROM orders WHERE code = 'ORD-0002'`).Scan(&raw, &paymentName); err != nil {
		t.Fatal(err)
	}
	if paymentName != "Cartão" || strings.Contains(raw, "DIRECT_CARD_LINK") {
		t.Fatalf("legacy snapshot not normalized: payment=%q raw=%s", paymentName, raw)
	}
	order, err := s.GetOrder(1)
	if err != nil {
		t.Fatal(err)
	}
	snapshot := order.SalesChannelSnapshot
	if snapshot == nil || snapshot.Channel.ChannelType != domain.SalesChannelDirect ||
		snapshot.Channel.Name != domain.SalesChannelDirectName ||
		snapshot.Channel.ID != 0 || snapshot.Channel.MarketplaceID != 0 || !snapshot.Channel.IsDefault {
		t.Fatalf("migrated channel snapshot = %+v", snapshot)
	}
}
