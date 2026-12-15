package store

import (
	"database/sql"
	"math"
	"os"
	"path/filepath"
	"strings"
	"testing"
	"testing/fstest"

	"ledger/internal/domain"
)

func newTestStore(t *testing.T) *Store {
	t.Helper()
	s, err := Open(filepath.Join(t.TempDir(), "test.db"))
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func TestOpenMigratesExistingDatabaseWithoutLosingData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	legacyDB, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = legacyDB.Exec(`
		CREATE TABLE printers (
			id INTEGER PRIMARY KEY AUTOINCREMENT,
			name TEXT NOT NULL,
			purchase_price REAL NOT NULL DEFAULT 0,
			resale_price REAL NOT NULL DEFAULT 0,
			lifespan_hours REAL NOT NULL DEFAULT 0,
			power_watts REAL NOT NULL DEFAULT 0
		);
		INSERT INTO printers (name, purchase_price) VALUES ('Impressora existente', 123.45);
	`)
	if err != nil {
		legacyDB.Close()
		t.Fatal(err)
	}
	if err := legacyDB.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	var name string
	var purchasePrice int64
	if err := s.db.QueryRow(`SELECT name, purchase_price FROM printers WHERE id = 1`).Scan(&name, &purchasePrice); err != nil {
		t.Fatal(err)
	}
	if name != "Impressora existente" || purchasePrice != 12345 {
		t.Fatalf("migration altered existing data: name=%q purchase_price=%v", name, purchasePrice)
	}

	var version int
	if err := s.db.QueryRow(`SELECT version FROM schema_migrations`).Scan(&version); err != nil {
		t.Fatal(err)
	}
	if version != 16 {
		t.Fatalf("migration version = %d, want 16", version)
	}
}

func TestStorePerformanceIndexesExist(t *testing.T) {
	s := newTestStore(t)
	for _, index := range []string{
		"idx_product_filaments_filament",
		"idx_product_fixed_costs_category",
		"idx_products_printer",
		"idx_products_tariff",
		"idx_production_tickets_column",
	} {
		var count int
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'index' AND name = ?`, index).Scan(&count); err != nil {
			t.Fatal(err)
		}
		if count != 1 {
			t.Fatalf("index %s was not created", index)
		}
	}
}

func TestOpenAcceptsAlreadyAppliedMigrations(t *testing.T) {
	path := filepath.Join(t.TempDir(), "test.db")
	first, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}

	second, err := Open(path)
	if err != nil {
		t.Fatalf("Open failed when all migrations were already applied: %v", err)
	}
	t.Cleanup(func() { second.Close() })
}

func journalMode(t *testing.T, db *sql.DB) string {
	t.Helper()
	var mode string
	if err := db.QueryRow(`PRAGMA journal_mode`).Scan(&mode); err != nil {
		t.Fatal(err)
	}
	return strings.ToLower(mode)
}

func TestOpenMigratesExistingDatabaseToWALTransparently(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "legacy.db")
	legacyDB, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = legacyDB.Exec(`
		CREATE TABLE printers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, purchase_price REAL NOT NULL DEFAULT 0, resale_price REAL NOT NULL DEFAULT 0, lifespan_hours REAL NOT NULL DEFAULT 0, power_watts REAL NOT NULL DEFAULT 0);
		INSERT INTO printers (id, name) VALUES (1, 'Impressora legada');
	`)
	if err != nil {
		legacyDB.Close()
		t.Fatal(err)
	}
	if mode := journalMode(t, legacyDB); mode != "delete" {
		legacyDB.Close()
		t.Fatalf("legacy journal mode = %q, want delete", mode)
	}
	if err := legacyDB.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if mode := journalMode(t, s.db); mode != "wal" {
		t.Fatalf("journal mode after Open = %q, want wal", mode)
	}
	var name string
	if err := s.db.QueryRow(`SELECT name FROM printers WHERE id = 1`).Scan(&name); err != nil {
		t.Fatal(err)
	}
	if name != "Impressora legada" {
		t.Fatalf("data changed during the WAL migration: name=%q", name)
	}

	backup := path + ".bak"
	backupInfo, err := os.Stat(backup)
	if err != nil {
		t.Fatalf("transparent migration did not create a backup: %v", err)
	}
	backupDB, err := sql.Open("sqlite", "file:"+backup)
	if err != nil {
		t.Fatal(err)
	}
	var backupName string
	if err := backupDB.QueryRow(`SELECT name FROM printers WHERE id = 1`).Scan(&backupName); err != nil {
		backupDB.Close()
		t.Fatalf("backup is not a readable database copy: %v", err)
	}
	if err := backupDB.Close(); err != nil {
		t.Fatal(err)
	}
	if backupName != "Impressora legada" {
		t.Fatalf("backup lost data: name=%q", backupName)
	}

	if err := s.Close(); err != nil {
		t.Fatal(err)
	}
	reopened, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { reopened.Close() })
	after, err := os.Stat(backup)
	if err != nil {
		t.Fatal(err)
	}
	if after.ModTime() != backupInfo.ModTime() || after.Size() != backupInfo.Size() {
		t.Fatal("reopening an already migrated database replaced the backup")
	}
}

func TestOpenCreatesNewDatabaseInWALMode(t *testing.T) {
	path := filepath.Join(t.TempDir(), "new.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	if mode := journalMode(t, s.db); mode != "wal" {
		t.Fatalf("new database journal mode = %q, want wal", mode)
	}
	if _, err := os.Stat(path + ".bak"); !os.IsNotExist(err) {
		t.Fatalf("new database should not get a backup, stat err = %v", err)
	}
}

func TestOpenReturnsMigrationFailureWithoutChangingData(t *testing.T) {
	path := filepath.Join(t.TempDir(), "broken.db")
	legacyDB, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	_, err = legacyDB.Exec(`
		CREATE TABLE printers (id INTEGER PRIMARY KEY, name TEXT NOT NULL);
		INSERT INTO printers (id, name) VALUES (1, 'Original');
	`)
	if err != nil {
		legacyDB.Close()
		t.Fatal(err)
	}
	if err := legacyDB.Close(); err != nil {
		t.Fatal(err)
	}

	migrations := fstest.MapFS{
		"migrations/000001_invalid.up.sql": &fstest.MapFile{Data: []byte("UPDATE printers SET name = 'Alterado'; CREATE TABLE broken (")},
	}
	s, err := open(path, migrations)
	if err == nil {
		t.Fatal("open succeeded with an invalid migration")
	}
	if s != nil {
		s.Close()
		t.Fatal("open returned a store after a migration failure")
	}
	if !strings.Contains(err.Error(), "migrar schema") {
		t.Fatalf("migration error lacks startup context: %v", err)
	}

	checkDB, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { checkDB.Close() })
	var name string
	if err := checkDB.QueryRow(`SELECT name FROM printers WHERE id = 1`).Scan(&name); err != nil {
		t.Fatal(err)
	}
	if name != "Original" {
		t.Fatalf("rejected migration changed existing data: name=%q", name)
	}
}

func TestProductRoundTrip(t *testing.T) {
	s := newTestStore(t)

	// Cadastros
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
	cat := domainCategory()
	if err := s.SaveCostCategory(&cat); err != nil {
		t.Fatal(err)
	}

	// Produto
	q := domainProduct(printer.ID, tariff.ID, filament.ID, cat.ID)
	if err := s.SaveProduct(&q); err != nil {
		t.Fatal(err)
	}
	if q.ID == 0 {
		t.Fatal("SaveProduct deveria atribuir um ID")
	}
	if q.FinalPrice <= 0 {
		t.Fatalf("FinalPrice deveria ser calculado ao salvar, obtido %v", q.FinalPrice)
	}

	got, err := s.GetProduct(q.ID)
	if err != nil {
		t.Fatal(err)
	}
	if got.Name != q.Name || len(got.Filaments) != 1 || len(got.FixedCosts) != 1 {
		t.Fatalf("GetProduct divergente: %+v", got)
	}
	if got.Filaments[0].WeightG != 10 || got.Filaments[0].PrintTimeHours != 1 {
		t.Fatalf("uso de filamento divergente: %+v", got.Filaments[0])
	}

	list, err := s.ListProducts()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 1 || list[0].ID != q.ID || list[0].FinalPrice != q.FinalPrice {
		t.Fatalf("ListProducts divergente: %+v", list)
	}

	// Atualização mantém created_at e substitui usos
	got.Name = "Editado"
	got.Filaments = append(got.Filaments, got.Filaments[0])
	if err := s.SaveProduct(&got); err != nil {
		t.Fatal(err)
	}
	again, _ := s.GetProduct(got.ID)
	if again.Name != "Editado" || len(again.Filaments) != 2 {
		t.Fatalf("edição divergente: %+v", again)
	}
	if again.CreatedAt != got.CreatedAt {
		t.Fatalf("created_at não deveria mudar na edição: %s != %s", again.CreatedAt, got.CreatedAt)
	}

	// Exclusão de entidade em uso é bloqueada
	if err := s.DeletePrinter(printer.ID); err == nil {
		t.Fatal("DeletePrinter deveria falhar com impressora em uso")
	}
	if err := s.DeleteFilament(filament.ID); err == nil {
		t.Fatal("DeleteFilament deveria falhar com filamento em uso")
	}
	if err := s.DeleteCostCategory(cat.ID); err == nil {
		t.Fatal("DeleteCostCategory deveria falhar com categoria em uso")
	}
	if err := s.DeleteTariff(tariff.ID); err == nil {
		t.Fatal("DeleteTariff deveria falhar com bandeira em uso")
	}

	// Excluir o produto libera as entidades
	if err := s.DeleteProduct(got.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeletePrinter(printer.ID); err != nil {
		t.Fatalf("DeletePrinter deveria funcionar após excluir produto: %v", err)
	}
}

func TestListProductFilamentsReturnsColorsForProducts(t *testing.T) {
	s := newTestStore(t)

	printer := domainPrinter()
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domainTariff()
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	category := domainCategory()
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}

	black := domainFilament()
	red := domain.Filament{Name: "PETG Vermelho", Material: "PETG", Color: "#ff0000", PricePerKg: 120, Source: "manual"}
	noColor := domain.Filament{Name: "Sem cor", Material: "PLA", PricePerKg: 80, Source: "manual"}
	for _, f := range []*domain.Filament{&black, &red, &noColor} {
		if err := s.SaveFilament(f); err != nil {
			t.Fatal(err)
		}
	}

	// Duas cores em plates distintos, com o mesmo filamento repetido em outro
	// plate: a consulta por página devolve cada filamento uma única vez, na
	// ordem dos plates.
	multi := domainProduct(printer.ID, tariff.ID, red.ID, category.ID)
	multi.Name = "Peça colorida"
	multi.Filaments = []domain.ProductFilament{
		{FilamentID: red.ID, PrintTimeHours: 1, WeightG: 10},
		{FilamentID: black.ID, PrintTimeHours: 2, WeightG: 20},
		{FilamentID: red.ID, PrintTimeHours: 3, WeightG: 30},
	}
	if err := s.SaveProduct(&multi); err != nil {
		t.Fatal(err)
	}

	empty := domainProduct(printer.ID, tariff.ID, black.ID, category.ID)
	empty.Name = "Sem filamentos"
	empty.Filaments = nil
	if err := s.SaveProduct(&empty); err != nil {
		t.Fatal(err)
	}

	unpainted := domainProduct(printer.ID, tariff.ID, noColor.ID, category.ID)
	unpainted.Name = "Filamento sem cor"
	if err := s.SaveProduct(&unpainted); err != nil {
		t.Fatal(err)
	}

	list, err := s.ListProducts()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 3 {
		t.Fatalf("ListProducts deveria devolver um item por produto: %+v", list)
	}

	byID := make(map[int64]domain.ProductSummary, len(list))
	for _, q := range list {
		byID[q.ID] = q
	}
	if got, ok := byID[multi.ID]; !ok || got.FinalPrice <= 0 {
		t.Fatalf("produto colorido ausente ou sem preço: %+v", got)
	}

	colors, err := s.ListProductFilaments([]int64{multi.ID, empty.ID, unpainted.ID})
	if err != nil {
		t.Fatal(err)
	}
	if len(colors) != 2 {
		t.Fatalf("products with filaments = %d, want 2: %+v", len(colors), colors)
	}
	byProduct := make(map[int64]domain.ProductFilaments, len(colors))
	for _, entry := range colors {
		byProduct[entry.ProductID] = entry
	}

	want := []domain.ProductFilamentColor{
		{ID: red.ID, Name: "PETG Vermelho", Color: "#ff0000"},
		{ID: black.ID, Name: "PLA Preto", Color: "#000000"},
	}
	got := byProduct[multi.ID]
	if len(got.Filaments) != len(want) {
		t.Fatalf("cores divergentes: %+v", got.Filaments)
	}
	for i := range want {
		if got.Filaments[i] != want[i] {
			t.Fatalf("cor %d = %+v, want %+v", i, got.Filaments[i], want[i])
		}
	}

	if _, ok := byProduct[empty.ID]; ok {
		t.Fatalf("produto sem filamentos não deveria aparecer: %+v", byProduct[empty.ID])
	}

	if got, ok := byProduct[unpainted.ID]; !ok || len(got.Filaments) != 1 || got.Filaments[0].Color != "" {
		t.Fatalf("filamento sem cor deveria manter a cor vazia: %+v", got)
	}
}

func TestSaveProductUsesAdjustedSalePriceAndRecalculatesMargin(t *testing.T) {
	tests := []struct {
		name        string
		priceFactor float64
		wantMargin  domain.BasisPoints
	}{
		{name: "sale above cost", priceFactor: 2, wantMargin: bp(50)},
		{name: "sale below cost", priceFactor: 0.5, wantMargin: bp(-99.5)},
	}
	for _, tc := range tests {
		t.Run(tc.name, func(t *testing.T) {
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

			product := domainProduct(printer.ID, tariff.ID, filament.ID, category.ID)
			product.MarginPercent = bp(20)
			costs, err := s.CalculateProduct(&product)
			if err != nil {
				t.Fatal(err)
			}
			wantPrice := domain.Cents(math.Round(float64(costs.ProductionCost) * tc.priceFactor))
			product.FinalPrice = wantPrice

			if err := s.SaveProduct(&product); err != nil {
				t.Fatal(err)
			}
			got, err := s.GetProduct(product.ID)
			if err != nil {
				t.Fatal(err)
			}
			if got.FinalPrice != wantPrice {
				t.Errorf("saved price = %v, want adjusted sale price %v", got.FinalPrice, wantPrice)
			}
			if got.MarginPercent != tc.wantMargin {
				t.Errorf("saved margin = %v, want %v", got.MarginPercent, tc.wantMargin)
			}
			products, err := s.ListProducts()
			if err != nil {
				t.Fatal(err)
			}
			if len(products) != 1 || products[0].FinalPrice != wantPrice || products[0].MarginPercent != got.MarginPercent {
				t.Errorf("product summary = %+v, want price %v and margin %v", products, wantPrice, got.MarginPercent)
			}
		})
	}
}

func TestSpoolmanConfig(t *testing.T) {
	s := newTestStore(t)
	if err := s.SetSpoolmanURL("http://localhost:8000"); err != nil {
		t.Fatal(err)
	}
	url, err := s.GetSpoolmanURL()
	if err != nil || url != "http://localhost:8000" {
		t.Fatalf("GetSpoolmanURL: %q %v", url, err)
	}
}

func TestUpsertSpoolmanFilaments(t *testing.T) {
	s := newTestStore(t)
	sid := int64(42)
	f1 := domainFilament()
	f1.SpoolmanID = &sid
	if err := s.SaveFilament(&f1); err != nil {
		t.Fatal(err)
	}
	// Mesmo spoolman_id → atualiza, não duplica
	f1b := domainFilament()
	f1b.Name = "Atualizado"
	f1b.SpoolmanID = &sid
	if err := s.SaveFilament(&f1b); err != nil {
		t.Fatal(err)
	}
	list, _ := s.ListFilaments()
	if len(list) != 1 || list[0].Name != "Atualizado" {
		t.Fatalf("upsert por spoolman_id divergente: %+v", list)
	}
}

func domainPrinter() domain.Printer {
	return domain.Printer{Name: "Bambu A1", PurchasePrice: cents(4500), ResalePrice: cents(500), LifespanHours: 5000, PowerWatts: 250}
}
func domainTariff() domain.Tariff { return domain.Tariff{Name: "Verde", KwhPrice: cents(0.8)} }
func domainFilament() domain.Filament {
	return domain.Filament{Name: "PLA Preto", Material: "PLA", Color: "#000000", PricePerKg: cents(99), Source: "manual"}
}
func domainCategory() domain.CostCategory {
	return domain.CostCategory{Name: "Mão de Obra", DefaultValue: cents(2)}
}

func domainProduct(printerID, tariffID, filamentID, categoryID int64) domain.Product {
	return domain.Product{
		Name:          "Teste",
		PrinterID:     printerID,
		TariffID:      tariffID,
		MarginPercent: bp(50),
		Filaments:     []domain.ProductFilament{{FilamentID: filamentID, PrintTimeHours: 1, WeightG: 10}},
		FixedCosts:    []domain.ProductFixedCost{{CategoryID: categoryID, Value: cents(2)}},
	}
}

func TestListProductOptionsReturnsOrderedReferences(t *testing.T) {
	s := newTestStore(t)
	first := saveProductionProduct(t, s, "Primeiro")
	second := saveProductionProduct(t, s, "Segundo")

	options, err := s.ListProductOptions()
	if err != nil {
		t.Fatal(err)
	}
	if len(options) != 2 {
		t.Fatalf("options returned %d entries, want 2: %+v", len(options), options)
	}
	if options[0].ID != second.ID || options[0].Name != "Segundo" {
		t.Fatalf("most recently updated product should come first: %+v", options)
	}
	if options[1].ID != first.ID || options[1].Name != "Primeiro" {
		t.Fatalf("older product should come second: %+v", options)
	}
}

func TestCalculateProductReportsMissingReferences(t *testing.T) {
	s := newTestStore(t)
	printer := domainPrinter()
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domainTariff()
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	category := domainCategory()
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}
	filament := domainFilament()
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}

	missingFilament := domainProduct(printer.ID, tariff.ID, filament.ID, category.ID)
	missingFilament.Filaments = append(missingFilament.Filaments, domain.ProductFilament{FilamentID: 9999, PrintTimeHours: 1, WeightG: 1})
	if _, err := s.CalculateProduct(&missingFilament); err == nil || !strings.Contains(err.Error(), "filamento 9999") {
		t.Fatalf("missing filament error = %v, want the filament id in the message", err)
	}

	missingCategory := domainProduct(printer.ID, tariff.ID, filament.ID, category.ID)
	missingCategory.FixedCosts = append(missingCategory.FixedCosts, domain.ProductFixedCost{CategoryID: 8888, Value: 1})
	if _, err := s.CalculateProduct(&missingCategory); err == nil || !strings.Contains(err.Error(), "categoria de custo 8888") {
		t.Fatalf("missing category error = %v, want the category id in the message", err)
	}
}
