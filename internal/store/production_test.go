package store

import (
	"crypto/sha256"
	"errors"
	"fmt"
	"os"
	"path/filepath"
	"reflect"
	"strings"
	"testing"
	"testing/fstest"

	"ledger/internal/domain"
)

func saveProductionProduct(t *testing.T, s *Store, name string) domain.Product {
	t.Helper()
	printer := domain.Printer{Name: "Production printer", PurchasePrice: 100, ResalePrice: 50, LifespanHours: 1000, PowerWatts: 100}
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domain.Tariff{Name: "Production tariff", KwhPrice: 1}
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domain.Filament{Name: "Production PLA", PricePerKg: 1000}
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	product := domain.Product{
		Name:          name,
		PrinterID:     printer.ID,
		TariffID:      tariff.ID,
		MarginPercent: 20,
		Filaments:     []domain.ProductFilament{{FilamentID: filament.ID, PrintTimeHours: 1.5, WeightG: 20}},
	}
	if err := s.SaveProduct(&product); err != nil {
		t.Fatal(err)
	}
	return product
}

func columnByCapability(t *testing.T, columns []domain.ProductionColumn, capability string) domain.ProductionColumn {
	t.Helper()
	for _, column := range columns {
		if matchesProductionCapability(column, capability) {
			return column
		}
	}
	t.Fatalf("production column with capability %q not found: %+v", capability, columns)
	return domain.ProductionColumn{}
}

func matchesProductionCapability(column domain.ProductionColumn, capability string) bool {
	switch capability {
	case "entry":
		return column.IsEntry
	case "cancelled":
		return column.CountsAsCancelled
	case "prints":
		return column.MarksFilamentsPrinted
	case "completes":
		return column.CompletesOrder
	case "general":
		return !column.IsEntry && !column.CountsAsCancelled && !column.MarksFilamentsPrinted && !column.CompletesOrder
	}
	return false
}

func TestProductionColumnsStartInDefaultOrderAndProtectEntry(t *testing.T) {
	s := newTestStore(t)
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	want := []struct{ name, capability string }{
		{"To-do", "entry"},
		{"Em produção", "general"},
		{"Impresso", "prints"},
		{"Concluído", "completes"},
		{"Cancelado", "cancelled"},
	}
	if len(columns) != len(want) {
		t.Fatalf("got %d default columns, want %d: %+v", len(columns), len(want), columns)
	}
	for i, expected := range want {
		if columns[i].Name != expected.name || columns[i].Position != int64(i) || !matchesProductionCapability(columns[i], expected.capability) {
			t.Errorf("column %d = %+v, want name=%q capability=%q position=%d", i, columns[i], expected.name, expected.capability, i)
		}
	}
	if !columns[3].MarksFilamentsPrinted {
		t.Errorf("completed stage lost its filament capability: %+v", columns[3])
	}

	entry := columnByCapability(t, columns, "entry")
	if err := s.DeleteProductionColumn(entry.ID); err == nil || !strings.Contains(err.Error(), "entrada") {
		t.Fatalf("deleting the protected entry column should explain why; got %v", err)
	}
	entry.Name = "A fazer"
	if err := s.SaveProductionColumn(&entry); err != nil {
		t.Fatal(err)
	}
	columns, err = s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if got := columnByCapability(t, columns, "entry"); got.Name != "A fazer" {
		t.Fatalf("renaming changed the entry capability or failed: %+v", got)
	}
	ids := make([]int64, len(columns))
	for i := range columns {
		ids[len(columns)-1-i] = columns[i].ID
	}
	if err := s.ReorderProductionColumns(ids); err != nil {
		t.Fatal(err)
	}
	columns, err = s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if columns[0].ID != ids[0] {
		t.Fatalf("column order did not persist: first=%d want=%d", columns[0].ID, ids[0])
	}

	custom := domain.ProductionColumn{Name: "Revisão"}
	if err := s.SaveProductionColumn(&custom); err != nil {
		t.Fatal(err)
	}
	if custom.ID == 0 {
		t.Fatal("saving a new column did not assign its ID")
	}
	if err := s.DeleteProductionColumn(custom.ID); err != nil {
		t.Fatalf("deleting an empty custom column: %v", err)
	}
}

func openLegacyProductionBoard(t *testing.T, mutate func(*Store)) *Store {
	t.Helper()
	path := filepath.Join(t.TempDir(), "legacy-capabilities.db")
	legacyMigrations := fstest.MapFS{}
	for _, name := range []string{
		"000001_initial_schema.up.sql",
		"000002_production_kanban.up.sql",
		"000003_production_deleted_at_index.up.sql",
		"000004_production_quote_snapshots.up.sql",
		"000005_production_printed_filaments.up.sql",
	} {
		data, err := migrationFiles.ReadFile("migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		legacyMigrations["migrations/"+name] = &fstest.MapFile{Data: data}
	}
	legacy, err := open(path, legacyMigrations)
	if err != nil {
		t.Fatal(err)
	}
	if mutate != nil {
		mutate(legacy)
	}
	if err := legacy.Close(); err != nil {
		t.Fatal(err)
	}
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	return s
}

func entryColumns(columns []domain.ProductionColumn) []domain.ProductionColumn {
	entries := make([]domain.ProductionColumn, 0, 1)
	for _, column := range columns {
		if column.IsEntry {
			entries = append(entries, column)
		}
	}
	return entries
}

func TestProductionColumnCapabilitiesBackfillLegacyStages(t *testing.T) {
	s := openLegacyProductionBoard(t, nil)
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if entries := entryColumns(columns); len(entries) != 1 || entries[0].Name != "To-do" {
		t.Fatalf("legacy entry backfill = %+v", entries)
	}
	byName := map[string]domain.ProductionColumn{}
	for _, column := range columns {
		byName[column.Name] = column
	}
	if byName["Em produção"].IsEntry || byName["Em produção"].CountsAsCancelled || byName["Em produção"].MarksFilamentsPrinted || byName["Em produção"].CompletesOrder {
		t.Fatalf("in-production stage gained capabilities: %+v", byName["Em produção"])
	}
	if !byName["Impresso"].MarksFilamentsPrinted || byName["Impresso"].CompletesOrder {
		t.Fatalf("printed stage mapping = %+v", byName["Impresso"])
	}
	if !byName["Concluído"].MarksFilamentsPrinted || !byName["Concluído"].CompletesOrder {
		t.Fatalf("completed stage mapping = %+v", byName["Concluído"])
	}
	if !byName["Cancelado"].CountsAsCancelled {
		t.Fatalf("cancelled stage mapping = %+v", byName["Cancelado"])
	}
}

func TestProductionColumnCapabilitiesBackfillFallsBackWhenEntryWasDeleted(t *testing.T) {
	s := openLegacyProductionBoard(t, func(legacy *Store) {
		if _, err := legacy.db.Exec(`UPDATE production_columns SET deleted_at = ? WHERE system_key = 'todo'`, "2026-01-01T00:00:00Z"); err != nil {
			t.Fatal(err)
		}
	})
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	entries := entryColumns(columns)
	if len(entries) != 1 || entries[0].Name != "Em produção" {
		t.Fatalf("entry fallback = %+v, want the first visible stage", entries)
	}
}

func TestProductionColumnCapabilitiesBackfillCreatesEntryForEmptyLegacyBoard(t *testing.T) {
	s := openLegacyProductionBoard(t, func(legacy *Store) {
		if _, err := legacy.db.Exec(`UPDATE production_columns SET deleted_at = ?`, "2026-01-01T00:00:00Z"); err != nil {
			t.Fatal(err)
		}
	})
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if len(columns) != 1 || !columns[0].IsEntry || columns[0].Name != "To-do" {
		t.Fatalf("empty legacy board entry = %+v", columns)
	}
}

func TestProductionEntryColumnIsRequiredAndSwappedAtomically(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Entry product")
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	entry := columnByCapability(t, columns, "entry")
	general := columnByCapability(t, columns, "general")

	entry.IsEntry = false
	if err := s.SaveProductionColumn(&entry); !errors.Is(err, ErrProductionEntryRequired) {
		t.Fatalf("removing the only entry error = %v, want ErrProductionEntryRequired", err)
	}
	columns, err = s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if entries := entryColumns(columns); len(entries) != 1 || entries[0].ID != entry.ID {
		t.Fatalf("rejected entry removal mutated the board: %+v", entries)
	}

	general.IsEntry = true
	if err := s.SaveProductionColumn(&general); err != nil {
		t.Fatal(err)
	}
	columns, err = s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	entries := entryColumns(columns)
	if len(entries) != 1 || entries[0].ID != general.ID {
		t.Fatalf("entry swap = %+v, want column %d", entries, general.ID)
	}
	for _, column := range columns {
		if column.ID == entry.ID && column.IsEntry {
			t.Fatalf("previous entry kept the capability: %+v", column)
		}
	}
	if err := s.DeleteProductionColumn(general.ID); !errors.Is(err, ErrProductionEntryColumn) {
		t.Fatalf("deleting the entry error = %v, want ErrProductionEntryColumn", err)
	}

	created := domain.ProductionColumn{Name: "Nova entrada", IsEntry: true}
	if err := s.SaveProductionColumn(&created); err != nil {
		t.Fatal(err)
	}
	columns, err = s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	entries = entryColumns(columns)
	if len(entries) != 1 || entries[0].ID != created.ID {
		t.Fatalf("created entry = %+v, want column %d", entries, created.ID)
	}

	order, err := s.CreateProductionOrder("Entry order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	if ticket.ColumnID != created.ID {
		t.Fatalf("new ticket entered column %d, want the created entry %d", ticket.ColumnID, created.ID)
	}
}

func TestProductionCapabilitiesDriveStageBehavior(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Capability product")
	order, err := s.CreateProductionOrder("Capability order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}

	prints := domain.ProductionColumn{Name: "Pintura", MarksFilamentsPrinted: true}
	if err := s.SaveProductionColumn(&prints); err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(ticket.ID, prints.ID, ""); err != nil {
		t.Fatal(err)
	}
	boardTicket := func() domain.ProductionTicket {
		t.Helper()
		orders, err := s.ListProductionOrders()
		if err != nil {
			t.Fatal(err)
		}
		return findProductionTicket(t, orders, ticket.ID)
	}
	for _, filament := range boardTicket().Filaments {
		if !filament.Printed {
			t.Fatalf("capability did not mark filament %d as printed: %+v", filament.FilamentID, boardTicket().Filaments)
		}
	}

	cancelCustomer := domain.ProductionColumn{Name: "Cancelado pelo cliente", CountsAsCancelled: true}
	cancelMaterial := domain.ProductionColumn{Name: "Cancelado por material", CountsAsCancelled: true}
	if err := s.SaveProductionColumn(&cancelCustomer); err != nil {
		t.Fatal(err)
	}
	if err := s.SaveProductionColumn(&cancelMaterial); err != nil {
		t.Fatal(err)
	}

	if err := s.MoveProductionTicket(ticket.ID, cancelCustomer.ID, "  cliente desistiu  "); err != nil {
		t.Fatal(err)
	}
	if got := boardTicket().CancellationNote; got != "cliente desistiu" {
		t.Fatalf("cancellation note = %q, want trimmed reason", got)
	}
	if err := s.MoveProductionTicket(ticket.ID, cancelCustomer.ID, ""); err != nil {
		t.Fatal(err)
	}
	if got := boardTicket().CancellationNote; got != "cliente desistiu" {
		t.Fatalf("same-column move cleared the note: %q", got)
	}
	if err := s.MoveProductionTicket(ticket.ID, cancelMaterial.ID, ""); err != nil {
		t.Fatal(err)
	}
	if got := boardTicket().CancellationNote; got != "cliente desistiu" {
		t.Fatalf("note was lost between cancelled stages: %q", got)
	}

	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	general := columnByCapability(t, columns, "general")
	if err := s.MoveProductionTicket(ticket.ID, general.ID, "ignored"); err != nil {
		t.Fatal(err)
	}
	if got := boardTicket().CancellationNote; got != "" {
		t.Fatalf("leaving the cancelled stages kept the note: %q", got)
	}

	if err := s.MoveProductionTicket(ticket.ID, cancelMaterial.ID, "material úmido"); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	report, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || len(report.Orders[0].Tickets) != 1 {
		t.Fatalf("report = %+v", report.Orders)
	}
	reported := report.Orders[0].Tickets[0]
	if !reported.Cancelled || reported.CancellationNote != "material úmido" {
		t.Fatalf("report cancellation = cancelled:%v note:%q", reported.Cancelled, reported.CancellationNote)
	}
	if err := s.ArchiveProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	archived, err := s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if got := findProductionTicket(t, archived, ticket.ID).CancellationNote; got != "material úmido" {
		t.Fatalf("archived cancellation note = %q", got)
	}
}

func TestProductionCancellationNotePreservedBetweenCancelledStages(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Cancelled note product")
	order, err := s.CreateProductionOrder("Cancelled note order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	first := domain.ProductionColumn{Name: "Cancelado A", CountsAsCancelled: true}
	second := domain.ProductionColumn{Name: "Cancelado B", CountsAsCancelled: true}
	for _, column := range []*domain.ProductionColumn{&first, &second} {
		if err := s.SaveProductionColumn(column); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.MoveProductionTicket(ticket.ID, first.ID, "material úmido"); err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(ticket.ID, second.ID, ""); err != nil {
		t.Fatal(err)
	}
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if got := findProductionTicket(t, orders, ticket.ID).CancellationNote; got != "material úmido" {
		t.Fatalf("cancellation note between cancelled stages = %q, want it preserved", got)
	}
}

func TestProductionCapabilityCombinationCancelsAndCompletes(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Combined product")
	order, err := s.CreateProductionOrder("Combined order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	combined := domain.ProductionColumn{
		Name:                  "Cancelado na entrega",
		CountsAsCancelled:     true,
		MarksFilamentsPrinted: true,
		CompletesOrder:        true,
	}
	if err := s.SaveProductionColumn(&combined); err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(ticket.ID, combined.ID, "cliente desistiu"); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	boardTicket := findProductionTicket(t, orders, ticket.ID)
	for _, filament := range boardTicket.Filaments {
		if !filament.Printed {
			t.Fatalf("combined stage did not mark filament %d: %+v", filament.FilamentID, boardTicket.Filaments)
		}
	}
	report, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || len(report.Orders[0].Tickets) != 1 {
		t.Fatalf("combined capability report = %+v", report.Orders)
	}
	reported := report.Orders[0].Tickets[0]
	if !reported.Cancelled || reported.CancellationNote != "cliente desistiu" {
		t.Fatalf("combined capability report = cancelled:%v note:%q", reported.Cancelled, reported.CancellationNote)
	}
}

func TestProductionCompletesOrderCapabilityKeepsCompletedOrderAndReopensOutside(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Reopen product")
	order, err := s.CreateProductionOrder("Reopen order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	completes := domain.ProductionColumn{Name: "Entregue", CompletesOrder: true}
	if err := s.SaveProductionColumn(&completes); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	completedAt := func() string {
		t.Helper()
		var value string
		if err := s.db.QueryRow(`SELECT COALESCE(completed_at, '') FROM production_orders WHERE id = ?`, order.ID).Scan(&value); err != nil {
			t.Fatal(err)
		}
		return value
	}
	if err := s.MoveProductionTicket(ticket.ID, completes.ID, ""); err != nil {
		t.Fatal(err)
	}
	if completedAt() == "" {
		t.Fatal("moving into a completes-order stage reopened the order")
	}
	var entered, exited string
	if err := s.db.QueryRow(`
		SELECT entered_at, COALESCE(exited_at, '')
		FROM production_ticket_stage_history
		WHERE ticket_id = ? AND column_id = ?
		ORDER BY id DESC LIMIT 1`, ticket.ID, completes.ID).Scan(&entered, &exited); err != nil {
		t.Fatal(err)
	}
	if entered == "" || exited != entered {
		t.Fatalf("completed-order transition = entered %q exited %q, want a closed zero-duration interval", entered, exited)
	}
	report, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatalf("report over a completed-order capability move: %v", err)
	}
	if len(report.Orders) != 1 || len(report.Orders[0].Tickets) != 1 {
		t.Fatalf("completed-order report = %+v", report.Orders)
	}
	for _, stage := range report.Orders[0].Tickets[0].StageDurations {
		if stage.ColumnID == completes.ID && stage.DurationSeconds != 0 {
			t.Fatalf("completed-order stage duration = %d, want 0", stage.DurationSeconds)
		}
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	general := columnByCapability(t, columns, "general")
	if err := s.MoveProductionTicket(ticket.ID, general.ID, ""); err != nil {
		t.Fatal(err)
	}
	if completedAt() != "" {
		t.Fatal("moving outside the completes-order stages did not reopen the order")
	}
}

func TestProductionUserTextIsStoredLiterally(t *testing.T) {
	s := newTestStore(t)
	title := `Order'); DROP TABLE products; --`
	order, err := s.CreateProductionOrder(title)
	if err != nil {
		t.Fatal(err)
	}
	if order.ID == 0 {
		t.Fatal("production order did not receive an ID")
	}
	column := domain.ProductionColumn{Name: `Stage'); DROP TABLE products; --`}
	if err := s.SaveProductionColumn(&column); err != nil {
		t.Fatal(err)
	}
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || orders[0].Title != title {
		t.Fatalf("order title changed during persistence: %+v", orders)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	found := false
	for _, got := range columns {
		if got.ID == column.ID && got.Name == column.Name {
			found = true
		}
	}
	if !found {
		t.Fatalf("custom column name changed during persistence: %+v", columns)
	}
	var productTable int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'products'`).Scan(&productTable); err != nil || productTable != 1 {
		t.Fatalf("user text altered the product table: %d %v", productTable, err)
	}
}

func TestProductionTicketsUseLiveProductsAndPreventDeletingLinkedProducts(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Original product")
	order, err := s.CreateProductionOrder("Pedido 1")
	if err != nil {
		t.Fatal(err)
	}
	first, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	if first.ID == second.ID || first.ProductID != product.ID || second.ProductID != product.ID {
		t.Fatalf("each added execution should be its own linked ticket: first=%+v second=%+v", first, second)
	}
	if first.ProductName != "Original product" || first.EstimatedPrintHours != 1.5 || len(first.Filaments) != 1 || first.Filaments[0].WeightG != 20 {
		t.Fatalf("ticket should expose its linked product's current estimates: %+v", first)
	}
	agreedPrice := product.FinalPrice
	if first.AgreedPrice != agreedPrice || second.AgreedPrice != agreedPrice {
		t.Fatalf("tickets should freeze the product price when added: first=%v second=%v want=%v", first.AgreedPrice, second.AgreedPrice, agreedPrice)
	}

	product.Name = "Updated product"
	product.Filaments[0].WeightG = 35
	product.Filaments[0].PrintTimeHours = 2.25
	product.FinalPrice = 0
	if err := s.SaveProduct(&product); err != nil {
		t.Fatal(err)
	}
	if product.FinalPrice == agreedPrice {
		t.Fatalf("product price did not change after recalculation: %v", product.FinalPrice)
	}
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || len(orders[0].Tickets) != 2 {
		t.Fatalf("unexpected production orders: %+v", orders)
	}
	if orders[0].Tickets[0].ProductName != "Updated product" || orders[0].Tickets[0].EstimatedPrintHours != 2.25 || orders[0].Tickets[0].Filaments[0].WeightG != 35 {
		t.Fatalf("linked tickets did not reflect the edited product: %+v", orders[0].Tickets[0])
	}
	if orders[0].Tickets[0].AgreedPrice != agreedPrice || orders[0].Tickets[1].AgreedPrice != agreedPrice {
		t.Fatalf("recalculating the product changed agreed ticket prices: %+v want=%v", orders[0].Tickets, agreedPrice)
	}
	if err := s.DeleteProduct(product.ID); err == nil || !strings.Contains(err.Error(), "pedido") {
		t.Fatalf("deleting a linked product should explain the order reference; got %v", err)
	}
	if _, err := s.GetProduct(product.ID); err != nil {
		t.Fatalf("linked product was deleted after rejected deletion: %v", err)
	}

	unlinked := saveProductionProduct(t, s, "Unlinked product")
	if err := s.DeleteProduct(unlinked.ID); err != nil {
		t.Fatalf("unlinked product deletion behavior changed: %v", err)
	}
}

func TestArchivedOrderFreezesProductSnapshotForReport(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Snapshot product")
	order, err := s.CreateProductionOrder("Snapshot order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(ticket.ID, columnByCapability(t, columns, "general").ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}

	reportBefore, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	archived, err := s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(archived) != 1 || len(archived[0].Tickets) != 1 {
		t.Fatalf("archived order not available: %+v", archived)
	}
	snapshot := archived[0].Tickets[0]
	if snapshot.ProductID != product.ID || snapshot.ProductName != "Snapshot product" || snapshot.AgreedPrice != product.FinalPrice {
		t.Fatalf("archived ticket did not keep its product snapshot: %+v", snapshot)
	}
	if snapshot.EstimatedPrintHours != 1.5 || len(snapshot.Filaments) != 1 || snapshot.Filaments[0].WeightG != 20 {
		t.Fatalf("archived ticket did not keep its filament snapshot: %+v", snapshot)
	}

	product.Name = "Renamed after archive"
	product.FinalPrice = 0
	product.Filaments[0].WeightG = 99
	if err := s.SaveProduct(&product); err != nil {
		t.Fatal(err)
	}
	reportAfterEdit, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(reportBefore, reportAfterEdit) {
		t.Fatalf("editing the product changed the archived report:\nbefore=%+v\nafter=%+v", reportBefore, reportAfterEdit)
	}

	if err := s.DeleteProduct(product.ID); err != nil {
		t.Fatalf("deleting an archived-order product failed: %v", err)
	}
	reportAfterDelete, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(reportBefore, reportAfterDelete) {
		t.Fatalf("deleting the product changed the archived report:\nbefore=%+v\nafter=%+v", reportBefore, reportAfterDelete)
	}
	archivedAfter, err := s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(archivedAfter) != 1 || len(archivedAfter[0].Tickets) != 1 || !reflect.DeepEqual(archivedAfter[0].Tickets[0], snapshot) {
		t.Fatalf("deleting the product changed the archive screen: before=%+v after=%+v", snapshot, archivedAfter)
	}
	if _, err := s.GetProduct(product.ID); err == nil {
		t.Fatal("product still exists after deletion")
	}
}

func TestProductDeletionGuardOnlyBlocksLiveProductionOrders(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Guard product")
	order, err := s.CreateProductionOrder("Guard order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct(product.ID); !errors.Is(err, ErrProductionProductLinked) {
		t.Fatalf("active order should block product deletion; got %v", err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct(product.ID); !errors.Is(err, ErrProductionProductLinked) {
		t.Fatalf("completed order still needs its live product; got %v", err)
	}
	if err := s.DeleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	var tickets, history int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_tickets WHERE order_id = ?`, order.ID).Scan(&tickets); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, ticket.ID).Scan(&history); err != nil {
		t.Fatal(err)
	}
	if tickets != 1 || history == 0 {
		t.Fatalf("deleting an order should keep its tickets and history: tickets=%d history=%d", tickets, history)
	}
	if err := s.DeleteProduct(product.ID); err != nil {
		t.Fatalf("deleted order should release its product: %v", err)
	}
}

func TestProductionTicketStageHistoryAndOccupiedColumnDeletion(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Stage product")
	order, err := s.CreateProductionOrder("Stage order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	production := columnByCapability(t, columns, "general")
	if err := s.MoveProductionTicket(ticket.ID, production.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionColumn(production.ID); err == nil || !strings.Contains(err.Error(), "tickets") {
		t.Fatalf("deleting an occupied column should explain why; got %v", err)
	}
	var count int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, ticket.ID).Scan(&count); err != nil {
		t.Fatal(err)
	}
	if count != 2 {
		t.Fatalf("stage move recorded %d history entries, want 2", count)
	}
	var closed int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ? AND exited_at IS NOT NULL`, ticket.ID).Scan(&closed); err != nil {
		t.Fatal(err)
	}
	if closed != 1 {
		t.Fatalf("stage move closed %d previous entries, want 1", closed)
	}
}

func TestProductionRemoveProductFromOrderRemovesOneUnstartedExecution(t *testing.T) {
	s := newTestStore(t)
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	firstColumn := columnByCapability(t, columns, "entry")
	productionColumn := columnByCapability(t, columns, "general")

	product := saveProductionProduct(t, s, "Toggle product")
	bystander := saveProductionProduct(t, s, "Bystander product")
	order, err := s.CreateProductionOrder("Toggle order")
	if err != nil {
		t.Fatal(err)
	}
	first, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	bystanderTicket, err := s.AddProductionTicket(order.ID, bystander.ID)
	if err != nil {
		t.Fatal(err)
	}
	var historyBefore int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, first.ID).Scan(&historyBefore); err != nil {
		t.Fatal(err)
	}
	if historyBefore == 0 {
		t.Fatal("a newly added ticket should already record its first stage")
	}

	if err := s.RemoveProductionProductFromOrder(order.ID, product.ID); err != nil {
		t.Fatalf("removing one unstarted execution should succeed: %v", err)
	}
	var firstExists, secondExists, bystanderHistory int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_tickets WHERE id = ?`, first.ID).Scan(&firstExists); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_tickets WHERE id = ?`, second.ID).Scan(&secondExists); err != nil {
		t.Fatal(err)
	}
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, bystanderTicket.ID).Scan(&bystanderHistory); err != nil {
		t.Fatal(err)
	}
	if firstExists != 1 || secondExists != 0 {
		t.Fatalf("each click should remove exactly one execution: first=%d second=%d", firstExists, secondExists)
	}
	if bystanderHistory == 0 {
		t.Fatal("removing a product must not touch another product's history")
	}
	var removedHistory int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, second.ID).Scan(&removedHistory); err != nil {
		t.Fatal(err)
	}
	if removedHistory != 0 {
		t.Fatalf("removed ticket kept %d stage-history rows", removedHistory)
	}

	if err := s.RemoveProductionProductFromOrder(order.ID, product.ID); err != nil {
		t.Fatalf("removing the last unstarted execution should succeed: %v", err)
	}
	var linked int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_tickets WHERE order_id = ? AND product_id = ?`, order.ID, product.ID).Scan(&linked); err != nil {
		t.Fatal(err)
	}
	if linked != 0 {
		t.Fatalf("the product should be fully unlinked, %d tickets left", linked)
	}
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, first.ID).Scan(&removedHistory); err != nil {
		t.Fatal(err)
	}
	if removedHistory != 0 {
		t.Fatalf("removed ticket kept %d stage-history rows", removedHistory)
	}
	if err := s.DeleteProduct(product.ID); err != nil {
		t.Fatalf("removing the product from its only order should allow deleting it: %v", err)
	}
	if err := s.RemoveProductionProductFromOrder(order.ID, product.ID); err != nil {
		t.Fatalf("removing an unlinked product should be a no-op: %v", err)
	}
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || len(orders[0].Tickets) != 1 || orders[0].Tickets[0].ID != bystanderTicket.ID {
		t.Fatalf("the no-op removal must not touch other products: %+v", orders)
	}

	started := saveProductionProduct(t, s, "Started product")
	startedTicket, err := s.AddProductionTicket(order.ID, started.ID)
	if err != nil {
		t.Fatal(err)
	}
	pendingTicket, err := s.AddProductionTicket(order.ID, started.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(startedTicket.ID, productionColumn.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProductionProductFromOrder(order.ID, started.ID); err != nil {
		t.Fatalf("an unstarted execution should be removable while another is in production: %v", err)
	}
	var pendingExists int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_tickets WHERE id = ?`, pendingTicket.ID).Scan(&pendingExists); err != nil {
		t.Fatal(err)
	}
	if pendingExists != 0 {
		t.Fatal("the pending execution should be the one removed")
	}
	if err := s.RemoveProductionProductFromOrder(order.ID, started.ID); !errors.Is(err, ErrProductionTicketStarted) {
		t.Fatalf("a started execution must be refused with ErrProductionTicketStarted; got %v", err)
	}
	if err := s.MoveProductionTicket(startedTicket.ID, firstColumn.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProductionProductFromOrder(order.ID, started.ID); !errors.Is(err, ErrProductionTicketStarted) {
		t.Fatalf("an execution moved back to the first stage still counts as started; got %v", err)
	}
	var recorded int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_stage_history WHERE ticket_id = ?`, startedTicket.ID).Scan(&recorded); err != nil {
		t.Fatal(err)
	}
	if recorded < 2 {
		t.Fatalf("the started execution lost its recorded stage time: %d rows", recorded)
	}
	orders, err = s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || len(orders[0].Tickets) != 2 {
		t.Fatalf("refused removals must keep every ticket: %+v", orders)
	}

	finished := saveProductionProduct(t, s, "Finished order product")
	done, err := s.CreateProductionOrder("Finished order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(done.ID, finished.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(done.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProductionProductFromOrder(done.ID, finished.ID); !errors.Is(err, ErrProductionOrderAlreadyCompleted) {
		t.Fatalf("completed orders must refuse removal with ErrProductionOrderAlreadyCompleted; got %v", err)
	}
	if err := s.ArchiveProductionOrder(done.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProductionProductFromOrder(done.ID, finished.ID); !errors.Is(err, ErrProductionOrderUnavailable) {
		t.Fatalf("archived orders must refuse removal with ErrProductionOrderUnavailable; got %v", err)
	}

	deleted, err := s.CreateProductionOrder("Deleted order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(deleted.ID, finished.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionOrder(deleted.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProductionProductFromOrder(deleted.ID, finished.ID); !errors.Is(err, ErrProductionOrderUnavailable) {
		t.Fatalf("soft-deleted orders must refuse removal with ErrProductionOrderUnavailable; got %v", err)
	}
	if err := s.RemoveProductionProductFromOrder(999999, finished.ID); !errors.Is(err, ErrProductionOrderUnavailable) {
		t.Fatalf("missing orders must refuse removal with ErrProductionOrderUnavailable; got %v", err)
	}
}

func TestProductionOrderSoftDeleteAndArchiveLifecycle(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Lifecycle product")
	active, err := s.CreateProductionOrder("Active order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(active.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionOrder(active.ID); err != nil {
		t.Fatal(err)
	}
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 0 {
		t.Fatalf("soft-deleted order remained on the active board: %+v", orders)
	}
	var deletedAt string
	if err := s.db.QueryRow(`SELECT deleted_at FROM production_orders WHERE id = ?`, active.ID).Scan(&deletedAt); err != nil || deletedAt == "" {
		t.Fatalf("soft-delete timestamp missing: %q %v", deletedAt, err)
	}

	completed, err := s.CreateProductionOrder("Completed order")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(completed.ID); err == nil || !strings.Contains(err.Error(), "concluído") {
		t.Fatalf("archiving an incomplete order should explain why; got %v", err)
	}
	if err := s.CompleteProductionOrder(completed.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(completed.ID); err != nil {
		t.Fatal(err)
	}
	activeOrders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	archived, err := s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(activeOrders) != 0 || len(archived) != 1 || archived[0].ID != completed.ID {
		t.Fatalf("archive lifecycle mismatch: active=%+v archived=%+v", activeOrders, archived)
	}
}

func TestProductionReportFiltersCompletionDateAndAggregatesMetrics(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Report product")
	order, err := s.CreateProductionOrder("Report order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	entry := columnByCapability(t, columns, "entry")
	production := columnByCapability(t, columns, "general")
	completion := columnByCapability(t, columns, "completes")
	for _, column := range []domain.ProductionColumn{production, entry, completion} {
		if err := s.MoveProductionTicket(ticket.ID, column.ID, ""); err != nil {
			t.Fatal(err)
		}
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}

	const created = "2026-01-01T00:00:00Z"
	const completed = "2026-01-01T06:00:00Z"
	if _, err := s.db.Exec(`UPDATE production_orders SET created_at = ?, completed_at = ? WHERE id = ?`, created, completed, order.ID); err != nil {
		t.Fatal(err)
	}
	var events []struct {
		id      int64
		column  int64
		entered string
	}
	rows, err := s.db.Query(`SELECT id, column_id FROM production_ticket_stage_history WHERE ticket_id = ? ORDER BY id`, ticket.ID)
	if err != nil {
		t.Fatal(err)
	}
	for rows.Next() {
		var event struct {
			id     int64
			column int64
		}
		if err := rows.Scan(&event.id, &event.column); err != nil {
			rows.Close()
			t.Fatal(err)
		}
		var entered string
		switch {
		case event.column == entry.ID && len(events) == 0:
			entered = "2026-01-01T00:00:00Z"
		case event.column == production.ID:
			entered = "2026-01-01T01:00:00Z"
		case event.column == entry.ID:
			entered = "2026-01-01T04:00:00Z"
		case event.column == completion.ID:
			entered = "2026-01-01T05:00:00Z"
		}
		events = append(events, struct {
			id      int64
			column  int64
			entered string
		}{event.id, event.column, entered})
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		t.Fatal(err)
	}
	rows.Close()
	if len(events) != 4 {
		t.Fatalf("got %d stage events, want 4: %+v", len(events), events)
	}
	for i, event := range events {
		exited := completed
		if i < len(events)-1 {
			exited = events[i+1].entered
		}
		if _, err := s.db.Exec(`UPDATE production_ticket_stage_history SET entered_at = ?, exited_at = ? WHERE id = ?`, event.entered, exited, event.id); err != nil {
			t.Fatal(err)
		}
	}

	report, err := s.GenerateProductionReport("2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 {
		t.Fatalf("report selected %d orders, want 1: %+v", len(report.Orders), report)
	}
	result := report.Orders[0]
	if result.OrderDurationSeconds != 6*60*60 || result.EstimatedPrintHours != 1.5 || len(result.Tickets) != 1 {
		t.Fatalf("incorrect order-level report metrics: %+v", result)
	}
	if len(result.Filaments) != 1 || result.Filaments[0].WeightG != 20 {
		t.Fatalf("incorrect filament estimate aggregation: %+v", result.Filaments)
	}
	stages := map[string]int64{}
	for _, stage := range result.Tickets[0].StageDurations {
		stages[stage.ColumnName] = stage.DurationSeconds
	}
	if stages["To-do"] != 2*60*60 || stages["Em produção"] != 3*60*60 || stages["Concluído"] != 1*60*60 {
		t.Fatalf("incorrect cumulative stage durations: %+v", stages)
	}

	outside, err := s.GenerateProductionReport("2026-01-02T00:00:00Z", "2026-01-03T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(outside.Orders) != 0 {
		t.Fatalf("order outside the completion period appeared in report: %+v", outside.Orders)
	}
}

func TestProductionReportCountsSoftDeletedOrdersByDeletionDate(t *testing.T) {
	s := newTestStore(t)
	order, err := s.CreateProductionOrder("Canceled order")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`
		UPDATE production_orders
		SET created_at = ?, completed_at = ?, deleted_at = ?
		WHERE id = ?`,
		"2025-12-01T00:00:00Z", "2026-01-02T00:00:00Z", "2026-01-02T00:00:00Z", order.ID); err != nil {
		t.Fatal(err)
	}
	startBoundary, err := s.CreateProductionOrder("Canceled at period start")
	if err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionOrder(startBoundary.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`UPDATE production_orders SET created_at = ?, deleted_at = ? WHERE id = ?`, "2025-12-01T00:00:00Z", "2026-01-01T00:00:00Z", startBoundary.ID); err != nil {
		t.Fatal(err)
	}

	inside, err := s.GenerateProductionReport("2026-01-01T00:00:00Z", "2026-01-03T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if inside.CancelledOrderCount != 2 || len(inside.Orders) != 0 {
		t.Fatalf("soft-deleted order must appear only in the cancellation count: %+v", inside)
	}
	outside, err := s.GenerateProductionReport("2026-01-01T00:00:00Z", "2026-01-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if outside.CancelledOrderCount != 1 {
		t.Fatalf("inclusive start or exclusive end bound is incorrect: %+v", outside)
	}
}

func TestProductionReportAggregatesEstimatesAcrossTickets(t *testing.T) {
	s := newTestStore(t)
	firstProduct := saveProductionProduct(t, s, "First report product")
	secondProduct := saveProductionProduct(t, s, "Second report product")
	order, err := s.CreateProductionOrder("Multi-ticket report order")
	if err != nil {
		t.Fatal(err)
	}
	first, err := s.AddProductionTicket(order.ID, firstProduct.ID)
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.AddProductionTicket(order.ID, secondProduct.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	created := "2026-02-01T00:00:00Z"
	completed := "2026-02-01T02:00:00Z"
	if _, err := s.db.Exec(`UPDATE production_orders SET created_at = ?, completed_at = ? WHERE id = ?`, created, completed, order.ID); err != nil {
		t.Fatal(err)
	}
	for _, ticket := range []domain.ProductionTicket{first, second} {
		if _, err := s.db.Exec(`UPDATE production_ticket_stage_history SET entered_at = ?, exited_at = ? WHERE ticket_id = ?`, created, completed, ticket.ID); err != nil {
			t.Fatal(err)
		}
	}

	report, err := s.GenerateProductionReport("2026-02-01T00:00:00Z", "2026-02-02T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || len(report.Orders[0].Tickets) != 2 {
		t.Fatalf("report omitted a ticket from the order: %+v", report)
	}
	if report.Orders[0].EstimatedPrintHours != 3 || len(report.Orders[0].Filaments) != 2 {
		t.Fatalf("order totals did not aggregate both tickets: %+v", report.Orders[0])
	}
}

func TestProductionBoardAndReportQueriesUseIndexes(t *testing.T) {
	s := newTestStore(t)
	tx, err := s.db.Begin()
	if err != nil {
		t.Fatal(err)
	}
	for i := 1; i <= 100; i++ {
		date := fmt.Sprintf("2026-01-%02dT00:00:00Z", (i%28)+1)
		if _, err := tx.Exec(`INSERT INTO production_orders (title, created_at, updated_at, completed_at) VALUES (?, ?, ?, ?)`, fmt.Sprintf("Order %d", i), date, date, date); err != nil {
			tx.Rollback()
			t.Fatal(err)
		}
	}
	if err := tx.Commit(); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`ANALYZE production_orders`); err != nil {
		t.Fatal(err)
	}
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM production_orders WHERE deleted_at IS NULL AND archived_at IS NULL ORDER BY created_at DESC, id DESC LIMIT 20`, "idx_production_orders_active_created")
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM production_orders WHERE deleted_at IS NULL AND completed_at >= ? AND completed_at < ? ORDER BY completed_at DESC, id DESC`, "idx_production_orders_completed", "2026-01-02T00:00:00Z", "2026-01-03T00:00:00Z")
	assertProductionPlanUsesIndex(t, s, `SELECT COUNT(*) FROM production_orders WHERE deleted_at >= ? AND deleted_at < ?`, "idx_production_orders_deleted", "2026-01-02T00:00:00Z", "2026-01-03T00:00:00Z")
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM production_tickets WHERE product_id = ?`, "idx_production_tickets_product", int64(1))
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM production_tickets WHERE order_id = ? AND column_id = ? ORDER BY id`, "idx_production_tickets_order_column", int64(1), int64(1))
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM production_ticket_stage_history WHERE ticket_id = ? ORDER BY entered_at, id`, "idx_production_ticket_stage_history_ticket", int64(1))
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM production_columns WHERE deleted_at IS NULL ORDER BY position, id`, "idx_production_columns_position")
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM product_filaments WHERE product_id = ? ORDER BY id`, "idx_product_filaments_product", int64(1))
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM product_fixed_costs WHERE product_id = ? ORDER BY id`, "idx_product_fixed_costs_product", int64(1))
	assertProductionPlanUsesIndex(t, s, `SELECT id FROM products ORDER BY updated_at DESC, id DESC`, "idx_products_updated_at")
}

func TestProductionDownMigrationRemovesOnlyProductionData(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Unrelated product")
	order, err := s.CreateProductionOrder("Rollback order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(order.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	downs := []string{
		"migrations/000012_rename_quotes_to_products.down.sql",
		"migrations/000008_store_performance_indexes.down.sql",
		"migrations/000007_production_cancellation_notes.down.sql",
		"migrations/000006_production_column_capabilities.down.sql",
		"migrations/000005_production_printed_filaments.down.sql",
		"migrations/000004_production_quote_snapshots.down.sql",
		"migrations/000002_production_kanban.down.sql",
	}
	// The table rebuild in 000004 needs foreign keys disabled, as the migration
	// runner does for every migration. All down scripts run on one connection so
	// the pragma and the statements share the same session.
	conn, err := s.db.Conn(t.Context())
	if err != nil {
		t.Fatal(err)
	}
	defer conn.Close()
	if _, err := conn.ExecContext(t.Context(), `PRAGMA foreign_keys=OFF`); err != nil {
		t.Fatal(err)
	}
	for _, name := range downs {
		down, err := migrationFiles.ReadFile(name)
		if err != nil {
			t.Fatal(err)
		}
		if _, err := conn.ExecContext(t.Context(), string(down)); err != nil {
			t.Fatalf("%s failed: %v", name, err)
		}
	}
	var productionTableCount int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name LIKE 'production_%'`).Scan(&productionTableCount); err != nil {
		t.Fatal(err)
	}
	if productionTableCount != 0 {
		t.Fatalf("rollback left %d production tables", productionTableCount)
	}
	var remaining int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM quotes WHERE id = ?`, product.ID).Scan(&remaining); err != nil {
		t.Fatal(err)
	}
	if remaining != 1 {
		t.Fatalf("rollback removed unrelated product data: remaining=%d", remaining)
	}
}

func TestProductSnapshotMigrationBackfillsExistingTickets(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	legacyMigrations := fstest.MapFS{}
	for _, name := range []string{
		"000001_initial_schema.up.sql",
		"000002_production_kanban.up.sql",
		"000003_production_deleted_at_index.up.sql",
	} {
		data, err := migrationFiles.ReadFile("migrations/" + name)
		if err != nil {
			t.Fatal(err)
		}
		legacyMigrations["migrations/"+name] = &fstest.MapFile{Data: data}
	}
	legacy, err := open(path, legacyMigrations)
	if err != nil {
		t.Fatal(err)
	}
	exec := func(query string, args ...any) {
		t.Helper()
		if _, err := legacy.db.Exec(query, args...); err != nil {
			t.Fatalf("%s: %v", query, err)
		}
	}
	now := "2026-01-01T00:00:00Z"
	exec(`INSERT INTO printers (name, purchase_price, resale_price, lifespan_hours, power_watts) VALUES ('Legacy printer', 100, 50, 1000, 100)`)
	exec(`INSERT INTO tariffs (name, kwh_price) VALUES ('Legacy tariff', 1)`)
	exec(`INSERT INTO filaments (name, material, color, price_per_kg, source) VALUES ('Legacy PLA', '', '', 1000, 'manual')`)
	exec(`INSERT INTO quotes (name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at) VALUES ('Legacy product', 1, 1, 20, 150, ?, ?)`, now, now)
	exec(`INSERT INTO quote_filaments (quote_id, filament_id, print_time_hours, weight_g) VALUES (1, 1, 1.5, 20)`)
	exec(`INSERT INTO production_orders (title, created_at, updated_at, completed_at, archived_at) VALUES ('Legacy archived', ?, ?, ?, ?)`, now, now, now, now)
	exec(`INSERT INTO production_orders (title, created_at, updated_at) VALUES ('Legacy active', ?, ?)`, now, now)
	exec(`INSERT INTO production_orders (title, created_at, updated_at, deleted_at) VALUES ('Legacy deleted', ?, ?, ?)`, now, now, now)
	for index, orderID := range []int64{1, 2, 3} {
		ticketID := int64(index + 1)
		exec(`INSERT INTO production_tickets (order_id, quote_id, column_id, created_at, updated_at) VALUES (?, 1, 1, ?, ?)`, orderID, now, now)
		exec(`INSERT INTO production_ticket_stage_history (ticket_id, column_id, entered_at) VALUES (?, 1, ?)`, ticketID, now)
	}
	if err := legacy.Close(); err != nil {
		t.Fatal(err)
	}

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })

	assertTicket := func(ticketID, wantProductID int64, wantName string) {
		t.Helper()
		var productID, productRefID int64
		var agreed domain.Cents
		var name string
		if err := s.db.QueryRow(`
			SELECT COALESCE(product_id, 0), product_ref_id, agreed_price, COALESCE(product_name_snapshot, '')
			FROM production_tickets WHERE id = ?`, ticketID).Scan(&productID, &productRefID, &agreed, &name); err != nil {
			t.Fatal(err)
		}
		if productID != wantProductID || productRefID != 1 || agreed != 15000 || name != wantName {
			t.Fatalf("ticket %d migrated to product_id=%d ref=%d agreed=%v name=%q; want product_id=%d ref=1 agreed=150 name=%q",
				ticketID, productID, productRefID, agreed, name, wantProductID, wantName)
		}
	}
	assertTicket(1, 0, "Legacy product")
	assertTicket(2, 1, "")
	assertTicket(3, 0, "")
	var legacyNote string
	if err := s.db.QueryRow(`SELECT cancellation_note FROM production_tickets WHERE id = 1`).Scan(&legacyNote); err != nil {
		t.Fatal(err)
	}
	if legacyNote != "" {
		t.Fatalf("legacy ticket gained cancellation note %q", legacyNote)
	}

	var filamentName string
	var hours, grams float64
	if err := s.db.QueryRow(`
		SELECT filament_name, print_time_hours, weight_g
		FROM production_ticket_filament_snapshots WHERE ticket_id = 1`).Scan(&filamentName, &hours, &grams); err != nil {
		t.Fatal(err)
	}
	if filamentName != "Legacy PLA" || hours != 1.5 || grams != 20 {
		t.Fatalf("archived ticket snapshot = %q %v %v", filamentName, hours, grams)
	}
	var activeSnapshots int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_filament_snapshots WHERE ticket_id = 2`).Scan(&activeSnapshots); err != nil {
		t.Fatal(err)
	}
	if activeSnapshots != 0 {
		t.Fatalf("active ticket gained %d snapshot rows", activeSnapshots)
	}

	rows, err := s.db.Query(`PRAGMA foreign_key_check`)
	if err != nil {
		t.Fatal(err)
	}
	if rows.Next() {
		rows.Close()
		t.Fatal("migration left foreign key violations")
	}
	rows.Close()

	report, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || len(report.Orders[0].Tickets) != 1 {
		t.Fatalf("legacy archived order missing from report: %+v", report.Orders)
	}
	reportTicket := report.Orders[0].Tickets[0]
	if reportTicket.ProductID != 1 || reportTicket.ProductName != "Legacy product" || reportTicket.EstimatedPrintHours != 1.5 ||
		len(reportTicket.Filaments) != 1 || reportTicket.Filaments[0].Name != "Legacy PLA" || reportTicket.Filaments[0].WeightG != 20 {
		t.Fatalf("legacy report ticket = %+v", reportTicket)
	}

	if err := s.DeleteProduct(1); !errors.Is(err, ErrProductionProductLinked) {
		t.Fatalf("active legacy ticket should still block product deletion; got %v", err)
	}
	postOrder, err := s.CreateProductionOrder("Post-migration order")
	if err != nil {
		t.Fatal(err)
	}
	postTicket, err := s.AddProductionTicket(postOrder.ID, 1)
	if err != nil {
		t.Fatal(err)
	}
	if postTicket.ID <= 3 || postTicket.AgreedPrice != 15000 {
		t.Fatalf("new ticket after migration = id %d price %v; want id > 3 and price 150", postTicket.ID, postTicket.AgreedPrice)
	}
	if err := s.DeleteProductionOrder(2); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionOrder(postOrder.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct(1); err != nil {
		t.Fatalf("deleted legacy order should release its product: %v", err)
	}
	after, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(report.Orders, after.Orders) {
		t.Fatalf("deleting the legacy product changed the report orders:\nbefore=%+v\nafter=%+v", report.Orders, after.Orders)
	}
}

func assertProductionPlanUsesIndex(t *testing.T, s *Store, query, index string, args ...any) {
	t.Helper()
	rows, err := s.db.Query(`EXPLAIN QUERY PLAN `+query, args...)
	if err != nil {
		t.Fatal(err)
	}
	defer rows.Close()
	var details string
	for rows.Next() {
		var id, parent, notUsed int
		var detail string
		if err := rows.Scan(&id, &parent, &notUsed, &detail); err != nil {
			t.Fatal(err)
		}
		details += detail + "\n"
	}
	if err := rows.Err(); err != nil {
		t.Fatal(err)
	}
	if !strings.Contains(details, index) {
		t.Fatalf("query plan does not use %s:\n%s", index, details)
	}
}

func TestProductionReadViewsDoNotMutateDatabase(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Read-only report product")
	order, err := s.CreateProductionOrder("Read-only archived order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(order.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}

	before := hashProductionDatabase(t, s)
	report, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || report.Orders[0].OrderID != order.ID {
		t.Fatalf("archived completed order missing from report: %+v", report.Orders)
	}
	if _, err := s.ListProductionOrders(); err != nil {
		t.Fatal(err)
	}
	if archived, err := s.ListArchivedProductionOrders(); err != nil || len(archived) != 1 || archived[0].ID != order.ID {
		t.Fatalf("archived order listing failed: %+v, %v", archived, err)
	}
	if after := hashProductionDatabase(t, s); before != after {
		t.Fatalf("report and archive reads mutated the database: %x -> %x", before, after)
	}
}

func hashProductionDatabase(t *testing.T, s *Store) [32]byte {
	t.Helper()
	var sequence int
	var name, path string
	if err := s.db.QueryRow(`PRAGMA database_list`).Scan(&sequence, &name, &path); err != nil {
		t.Fatal(err)
	}
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return sha256.Sum256(data)
}

func TestProductionPrintedFilamentsFollowStagesAndManualToggle(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Printed product")
	extra := domain.Filament{Name: "Production PETG", PricePerKg: 1000}
	if err := s.SaveFilament(&extra); err != nil {
		t.Fatal(err)
	}
	product, err := s.GetProduct(product.ID)
	if err != nil {
		t.Fatal(err)
	}
	firstID := product.Filaments[0].FilamentID
	product.Filaments = append(product.Filaments,
		domain.ProductFilament{FilamentID: firstID, PrintTimeHours: 0.5, WeightG: 10},
		domain.ProductFilament{FilamentID: extra.ID, PrintTimeHours: 1, WeightG: 30},
	)
	if err := s.SaveProduct(&product); err != nil {
		t.Fatal(err)
	}
	secondID := extra.ID

	order, err := s.CreateProductionOrder("Printed order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}

	boardTicket := func(t *testing.T, orders []domain.ProductionOrder) domain.ProductionTicket {
		t.Helper()
		for _, candidateOrder := range orders {
			for _, candidate := range candidateOrder.Tickets {
				if candidate.ID == ticket.ID {
					return candidate
				}
			}
		}
		t.Fatalf("ticket %d not found in %+v", ticket.ID, orders)
		return domain.ProductionTicket{}
	}
	state := func(t *testing.T, filaments []domain.ProductionFilamentUsage) map[int64]bool {
		t.Helper()
		got := make(map[int64]bool)
		for _, filament := range filaments {
			got[filament.FilamentID] = filament.Printed
		}
		return got
	}
	assertBoardState := func(t *testing.T, want map[int64]bool) {
		t.Helper()
		orders, err := s.ListProductionOrders()
		if err != nil {
			t.Fatal(err)
		}
		got := boardTicket(t, orders).Filaments
		if len(got) != 2 {
			t.Fatalf("duplicate product lines were not merged into 2 filaments: %+v", got)
		}
		assertFilamentState(t, state(t, got), want)
	}

	assertBoardState(t, map[int64]bool{firstID: false, secondID: false})
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if merged := boardTicket(t, orders).Filaments; merged[0].FilamentID != firstID || merged[0].WeightG != 30 || merged[1].FilamentID != secondID {
		t.Fatalf("merged duplicate filament = %+v", merged)
	}

	if err := s.SetProductionFilamentPrinted(ticket.ID, firstID, true); err != nil {
		t.Fatal(err)
	}
	assertBoardState(t, map[int64]bool{firstID: true, secondID: false})

	if err := s.SetProductionFilamentPrinted(ticket.ID, firstID, false); err != nil {
		t.Fatal(err)
	}
	assertBoardState(t, map[int64]bool{firstID: false, secondID: false})

	if err := s.MoveProductionTicket(ticket.ID, columnByCapability(t, columns, "prints").ID, ""); err != nil {
		t.Fatal(err)
	}
	assertBoardState(t, map[int64]bool{firstID: true, secondID: true})

	// Leaving a printing stage keeps the manual marks.
	if err := s.SetProductionFilamentPrinted(ticket.ID, firstID, false); err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(ticket.ID, columnByCapability(t, columns, "general").ID, ""); err != nil {
		t.Fatal(err)
	}
	assertBoardState(t, map[int64]bool{firstID: false, secondID: true})

	// The completion stage marks every filament again.
	if err := s.MoveProductionTicket(ticket.ID, columnByCapability(t, columns, "completes").ID, ""); err != nil {
		t.Fatal(err)
	}
	assertBoardState(t, map[int64]bool{firstID: true, secondID: true})

	// Editing the live product keeps the marks, which are keyed by filament.
	edited, err := s.GetProduct(product.ID)
	if err != nil {
		t.Fatal(err)
	}
	edited.Filaments = []domain.ProductFilament{
		{FilamentID: firstID, PrintTimeHours: 2, WeightG: 45},
		{FilamentID: secondID, PrintTimeHours: 1, WeightG: 30},
	}
	if err := s.SaveProduct(&edited); err != nil {
		t.Fatal(err)
	}
	assertBoardState(t, map[int64]bool{firstID: true, secondID: true})

	// The marks follow the ticket into the archive snapshot.
	if err := s.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	archived, err := s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	assertFilamentState(t, state(t, boardTicket(t, archived).Filaments), map[int64]bool{firstID: true, secondID: true})

	// Archived orders are read-only.
	if err := s.SetProductionFilamentPrinted(ticket.ID, firstID, false); !errors.Is(err, ErrProductionOrderUnavailable) {
		t.Fatalf("archived toggle error = %v, want ErrProductionOrderUnavailable", err)
	}
	archived, err = s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	assertFilamentState(t, state(t, boardTicket(t, archived).Filaments), map[int64]bool{firstID: true, secondID: true})

	// Reports keep their own aggregation; print marks are board-only.
	report, err := s.GenerateProductionReport("2000-01-01T00:00:00Z", "2999-01-01T00:00:00Z")
	if err != nil {
		t.Fatal(err)
	}
	for _, reportOrder := range report.Orders {
		for _, reportTicket := range reportOrder.Tickets {
			for _, filament := range reportTicket.Filaments {
				if filament.Printed {
					t.Fatalf("report filament %d reported as printed", filament.FilamentID)
				}
			}
		}
	}
}

func assertFilamentState(t *testing.T, got, want map[int64]bool) {
	t.Helper()
	if !reflect.DeepEqual(got, want) {
		t.Fatalf("printed filaments = %v, want %v", got, want)
	}
}

func findProductionTicket(t *testing.T, orders []domain.ProductionOrder, ticketID int64) domain.ProductionTicket {
	t.Helper()
	for _, order := range orders {
		for _, ticket := range order.Tickets {
			if ticket.ID == ticketID {
				return ticket
			}
		}
	}
	t.Fatalf("ticket %d not found in %+v", ticketID, orders)
	return domain.ProductionTicket{}
}

func TestProductionPrintedFilamentSurvivesReopen(t *testing.T) {
	path := filepath.Join(t.TempDir(), "printed.db")
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	product := saveProductionProduct(t, s, "Persisted marks")
	order, err := s.CreateProductionOrder("Persisted order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	filamentID := product.Filaments[0].FilamentID
	if err := s.SetProductionFilamentPrinted(ticket.ID, filamentID, true); err != nil {
		t.Fatal(err)
	}
	if err := s.Close(); err != nil {
		t.Fatal(err)
	}

	s, err = Open(path)
	if err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { s.Close() })
	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	got := findProductionTicket(t, orders, ticket.ID)
	if len(got.Filaments) != 1 || got.Filaments[0].FilamentID != filamentID || !got.Filaments[0].Printed {
		t.Fatalf("mark did not survive reopening the database: %+v", got.Filaments)
	}
}

func TestProductionPrintedMarksCascadeAndFreezeIntoArchive(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Cascade product")
	filamentID := product.Filaments[0].FilamentID

	order, err := s.CreateProductionOrder("Cascade order")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := s.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	if err := s.SetProductionFilamentPrinted(ticket.ID, filamentID, true); err != nil {
		t.Fatal(err)
	}
	if err := s.RemoveProductionProductFromOrder(order.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	var marks int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM production_ticket_printed_filaments`).Scan(&marks); err != nil {
		t.Fatal(err)
	}
	if marks != 0 {
		t.Fatalf("removed ticket left %d print marks", marks)
	}

	archivedOrder, err := s.CreateProductionOrder("Frozen order")
	if err != nil {
		t.Fatal(err)
	}
	archivedTicket, err := s.AddProductionTicket(archivedOrder.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	if err := s.MoveProductionTicket(archivedTicket.ID, columnByCapability(t, columns, "prints").ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(archivedOrder.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(archivedOrder.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct(product.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteFilament(filamentID); err != nil {
		t.Fatal(err)
	}

	archived, err := s.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	got := findProductionTicket(t, archived, archivedTicket.ID)
	if len(got.Filaments) != 1 || !got.Filaments[0].Printed || got.Filaments[0].Name == "" {
		t.Fatalf("archive lost the frozen filament or its print mark: %+v", got.Filaments)
	}
}

func TestListProductOrderUsageCountsTicketsPerOpenOrder(t *testing.T) {
	s := newTestStore(t)
	product := saveProductionProduct(t, s, "Usage product")
	other := saveProductionProduct(t, s, "Other product")

	first, err := s.CreateProductionOrder("First order")
	if err != nil {
		t.Fatal(err)
	}
	second, err := s.CreateProductionOrder("Second order")
	if err != nil {
		t.Fatal(err)
	}
	for _, id := range []int64{first.ID, first.ID} {
		if _, err := s.AddProductionTicket(id, product.ID); err != nil {
			t.Fatal(err)
		}
	}
	if _, err := s.AddProductionTicket(first.ID, other.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(second.ID, other.ID); err != nil {
		t.Fatal(err)
	}

	completed, err := s.CreateProductionOrder("Completed order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(completed.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(completed.ID); err != nil {
		t.Fatal(err)
	}

	archived, err := s.CreateProductionOrder("Archived order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(archived.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.CompleteProductionOrder(archived.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.ArchiveProductionOrder(archived.ID); err != nil {
		t.Fatal(err)
	}

	deleted, err := s.CreateProductionOrder("Deleted order")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := s.AddProductionTicket(deleted.ID, product.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProductionOrder(deleted.ID); err != nil {
		t.Fatal(err)
	}

	usage, err := s.ListProductOrderUsage(product.ID)
	if err != nil {
		t.Fatal(err)
	}
	counts := make(map[int64]int64, len(usage))
	for _, entry := range usage {
		counts[entry.ID] = entry.Count
	}
	if len(usage) != 2 {
		t.Fatalf("usage returned %d orders, want the 2 open ones: %+v", len(usage), usage)
	}
	if counts[first.ID] != 2 || counts[second.ID] != 0 {
		t.Fatalf("usage counts = %v, want first=2 second=0", counts)
	}
	for _, entry := range usage {
		if entry.Title == "" {
			t.Fatalf("usage entry for order %d has no title", entry.ID)
		}
	}
}
