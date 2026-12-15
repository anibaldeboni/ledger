package store

import (
	"errors"
	"strings"
	"testing"

	"ledger/internal/domain"
)

func seedOrderStore(t *testing.T, s *Store) domain.Product {
	t.Helper()
	printer := domain.Printer{Name: "Order printer", PurchasePrice: 100000, ResalePrice: 100000, LifespanHours: 1000, PowerWatts: 0}
	if err := s.SavePrinter(&printer); err != nil {
		t.Fatal(err)
	}
	tariff := domain.Tariff{Name: "Order tariff", KwhPrice: 0}
	if err := s.SaveTariff(&tariff); err != nil {
		t.Fatal(err)
	}
	filament := domain.Filament{Name: "Order filament", PricePerKg: 100000, Source: "manual"}
	if err := s.SaveFilament(&filament); err != nil {
		t.Fatal(err)
	}
	product := domain.Product{
		Name:          "Order product",
		PrinterID:     printer.ID,
		TariffID:      tariff.ID,
		MarginPercent: 20,
		Filaments:     []domain.ProductFilament{{FilamentID: filament.ID, PrintTimeHours: 1, WeightG: 10}},
		Pricing:       domain.PricingSnapshot{TaxesEnabled: false},
	}
	if err := s.SaveProduct(&product); err != nil {
		t.Fatal(err)
	}
	return product
}

func saveOrderAndGet(t *testing.T, s *Store, order domain.Order) domain.Order {
	t.Helper()
	if err := s.SaveOrder(&order); err != nil {
		t.Fatal(err)
	}
	loaded, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	return loaded
}

func defaultPaymentMethod(t *testing.T, s *Store) domain.PaymentMethod {
	t.Helper()
	method, err := s.GetDefaultPaymentMethod()
	if err != nil {
		t.Fatal(err)
	}
	if method.Name != "Pix" {
		t.Fatalf("unexpected seeded default payment method: %+v", method)
	}
	return method
}

func TestClientStoreNormalizesSearchesAndOrdersByRecentUse(t *testing.T) {
	s := newTestStore(t)
	alice := domain.Client{
		Name: "Alice Silva", Document: "123.456.789-00", Phone: "(11) 99999-0000",
		Address: domain.ClientAddress{City: "São Paulo", State: "SP"},
	}
	if err := s.SaveClient(&alice); err != nil {
		t.Fatal(err)
	}
	bob := domain.Client{Name: "Bob Souza", Document: "987.654.321-00", Phone: "21988887777"}
	if err := s.SaveClient(&bob); err != nil {
		t.Fatal(err)
	}
	if alice.Document != "12345678900" || alice.Phone != "11999990000" {
		t.Fatalf("client was not normalized: %+v", alice)
	}
	invalid := domain.Client{Name: "  "}
	if err := s.SaveClient(&invalid); err == nil {
		t.Fatal("empty client name was accepted")
	}

	byName, err := s.SearchClients("ALI", 15)
	if err != nil {
		t.Fatal(err)
	}
	if len(byName) != 1 || byName[0].ID != alice.ID {
		t.Fatalf("name search = %+v", byName)
	}
	byDocument, err := s.SearchClients("123.456", 15)
	if err != nil {
		t.Fatal(err)
	}
	if len(byDocument) != 1 || byDocument[0].ID != alice.ID {
		t.Fatalf("document search = %+v", byDocument)
	}
	byPhone, err := s.SearchClients("219888", 15)
	if err != nil {
		t.Fatal(err)
	}
	if len(byPhone) != 1 || byPhone[0].ID != bob.ID {
		t.Fatalf("phone search = %+v", byPhone)
	}

	duplicates, err := s.FindClientsByDocument("12345678900")
	if err != nil {
		t.Fatal(err)
	}
	if len(duplicates) != 1 || duplicates[0].ID != alice.ID {
		t.Fatalf("duplicate document lookup = %+v", duplicates)
	}

	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)
	older := domain.Order{ClientID: alice.ID, SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID, Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 2000}}}
	if err := s.SaveOrder(&older); err != nil {
		t.Fatal(err)
	}
	newer := domain.Order{ClientID: bob.ID, SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID, Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 2000}}}
	if err := s.SaveOrder(&newer); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`UPDATE orders SET created_at = ? WHERE id = ?`, "2026-01-01T00:00:00Z", older.ID); err != nil {
		t.Fatal(err)
	}
	if _, err := s.db.Exec(`UPDATE orders SET created_at = ? WHERE id = ?`, "2026-02-01T00:00:00Z", newer.ID); err != nil {
		t.Fatal(err)
	}
	ordered, err := s.SearchClients("", 15)
	if err != nil {
		t.Fatal(err)
	}
	if len(ordered) != 2 || ordered[0].ID != bob.ID || ordered[1].ID != alice.ID {
		t.Fatalf("clients were not ordered by recent use: %+v", ordered)
	}

	if err := s.DeleteClient(alice.ID); err != nil {
		t.Fatal(err)
	}
	loaded, err := s.GetOrder(older.ID)
	if err != nil {
		t.Fatal(err)
	}
	if loaded.ClientID != 0 || loaded.ClientName != "Alice Silva" || loaded.ClientAddressSnapshot.City != "São Paulo" {
		t.Fatalf("deleting client changed order snapshot: %+v", loaded)
	}
}

func TestSalesChannelStoreDerivesDirectAndMarketplaces(t *testing.T) {
	s := newTestStore(t)
	channels, err := s.ListSalesChannels()
	if err != nil {
		t.Fatal(err)
	}
	marketplaces, err := s.ListMarketplaces()
	if err != nil || len(marketplaces) == 0 {
		t.Fatalf("marketplaces = %+v, err=%v", marketplaces, err)
	}
	if len(channels) != 1+len(marketplaces) {
		t.Fatalf("channels = %+v, want direct + %d marketplaces", channels, len(marketplaces))
	}
	direct, err := s.GetDefaultSalesChannel()
	if err != nil {
		t.Fatal(err)
	}
	if direct.ID != 0 || direct.Name != domain.SalesChannelDirectName || direct.ChannelType != domain.SalesChannelDirect || !direct.IsDefault {
		t.Fatalf("unexpected direct channel: %+v", direct)
	}
	if channels[0].ChannelType != domain.SalesChannelDirect || !channels[0].IsDefault {
		t.Fatalf("direct channel is not first/default: %+v", channels)
	}
	for _, channel := range channels[1:] {
		if channel.ChannelType != domain.SalesChannelMarketplace || channel.MarketplaceID == 0 || channel.ID != channel.MarketplaceID {
			t.Fatalf("marketplace channel was not derived from catalog: %+v", channel)
		}
	}
	exists, err := tableExists(s.db, "sales_channels")
	if err != nil {
		t.Fatal(err)
	}
	if exists {
		t.Fatal("legacy sales_channels table should be removed")
	}
}

func TestPaymentMethodStoreDefaultUniquenessValidationAndDeleteGuard(t *testing.T) {
	s := newTestStore(t)
	methods, err := s.ListPaymentMethods()
	if err != nil {
		t.Fatal(err)
	}
	if len(methods) != 3 {
		t.Fatalf("seeded payment methods = %+v", methods)
	}
	names := map[string]bool{}
	for _, method := range methods {
		names[method.Name] = true
	}
	for _, want := range []string{"Pix", "Dinheiro", "Cartão"} {
		if !names[want] {
			t.Fatalf("seeded payment methods missing %q: %+v", want, methods)
		}
	}
	def := defaultPaymentMethod(t, s)
	if !def.IsDefault {
		t.Fatalf("default payment method flag = %+v", def)
	}
	invalidName := domain.PaymentMethod{Name: "  "}
	if err := s.SavePaymentMethod(&invalidName); err == nil {
		t.Fatal("empty payment method name accepted")
	}
	negative := domain.PaymentMethod{Name: "Neg", FixedFeePerOrder: -1}
	if err := s.SavePaymentMethod(&negative); err == nil {
		t.Fatal("negative payment method fee accepted")
	}
	tooHigh := domain.PaymentMethod{Name: "High", PaymentGatewayRate: domain.BasisPoints(domain.BasisPointsScale + 1)}
	if err := s.SavePaymentMethod(&tooHigh); err == nil {
		t.Fatal("payment gateway rate above 100% accepted")
	}
	custom := domain.PaymentMethod{
		Name: "Usado", FixedFeePerOrder: 300, PaymentGatewayRate: 1000,
		AnticipationFee: 50, IsDefault: true,
	}
	if err := s.SavePaymentMethod(&custom); err != nil {
		t.Fatal(err)
	}
	var defaults int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM payment_methods WHERE is_default = 1`).Scan(&defaults); err != nil {
		t.Fatal(err)
	}
	if defaults != 1 {
		t.Fatalf("default count = %d, want 1", defaults)
	}
	oldDefault, err := s.GetPaymentMethod(def.ID)
	if err != nil {
		t.Fatal(err)
	}
	if oldDefault.IsDefault {
		t.Fatal("saving a new default payment method did not clear the previous default")
	}
	oldDefault.IsDefault = true
	if err := s.SavePaymentMethod(&oldDefault); err != nil {
		t.Fatal(err)
	}

	product := seedOrderStore(t, s)
	order := domain.Order{
		ClientName: "Cliente", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: custom.ID,
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 1000}},
	}
	if err := s.SaveOrder(&order); err != nil {
		t.Fatal(err)
	}
	if order.PaymentMethodName != "Usado" || order.TotalFeesAmount != 450 ||
		order.PaymentFixedFeeSnapshot != 300 || order.PaymentGatewayRateSnapshot != 1000 ||
		order.AnticipationFeeSnapshot != 50 || order.FixedFeeSnapshot != 0 {
		t.Fatalf("payment method order snapshot = %+v", order)
	}
	if err := s.DeletePaymentMethod(custom.ID); err == nil || !strings.Contains(err.Error(), "pedido") {
		t.Fatalf("deleting used payment method error = %v", err)
	}
}

func TestOrderDraftRecalculatesConfirmsFreezesAndGeneratesProductionTickets(t *testing.T) {
	s := newTestStore(t)
	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)
	client := domain.Client{Name: "Cliente Original", Document: "111.222.333-44", Phone: "11999990000"}
	if err := s.SaveClient(&client); err != nil {
		t.Fatal(err)
	}
	order := domain.Order{
		ClientID: client.ID, SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
		DiscountAmount: 1000, CustomerShippingPaid: 1000, ShippingCostPaidBySeller: 500,
		Notes: "primeiro pedido", OrderDate: "2026-12-15",
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 2, UnitPrice: 5000}},
	}
	if err := s.SaveOrder(&order); err != nil {
		t.Fatal(err)
	}
	if order.ID == 0 || order.Code != "ORD-0001" || order.Status != domain.OrderStatusDraft {
		t.Fatalf("saved draft = %+v", order)
	}
	if order.ClientName != "Cliente Original" || order.ClientDocument != "11122233344" || order.ClientPhone != "11999990000" {
		t.Fatalf("client snapshot = %+v", order)
	}
	if order.ItemsSubtotal != 10000 || order.DiscountAmount != 1000 || order.TotalPaidByCustomer != 10000 {
		t.Fatalf("draft totals = %+v", order)
	}
	if order.Items[0].DiscountAllocated != 1000 || order.Items[0].ProductionCostSnapshot != 1000 {
		t.Fatalf("draft item = %+v", order.Items[0])
	}
	if order.TotalProductionCost != 2000 || order.TotalFeesAmount != 0 || order.NetProfit != 7500 {
		t.Fatalf("draft financials = %+v", order)
	}

	// Draft recalculation uses current product data.
	updatedProduct, err := s.GetProduct(product.ID)
	if err != nil {
		t.Fatal(err)
	}
	updatedProduct.Filaments[0].WeightG = 20
	if err := s.SaveProduct(&updatedProduct); err != nil {
		t.Fatal(err)
	}
	reloaded, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reloaded.Items[0].ProductionCostSnapshot != 2000 || reloaded.TotalProductionCost != 4000 || reloaded.NetProfit != 5500 {
		t.Fatalf("draft did not recalculate from current product: %+v", reloaded)
	}

	// Update client before confirmation; confirmation freezes the current snapshot.
	client.Name = "Cliente Confirmado"
	if err := s.SaveClient(&client); err != nil {
		t.Fatal(err)
	}
	confirmed, err := s.ConfirmOrder(reloaded.ID)
	if err != nil {
		t.Fatal(err)
	}
	if confirmed.Status != domain.OrderStatusConfirmed || confirmed.ConfirmedAt == "" || confirmed.ClientName != "Cliente Confirmado" {
		t.Fatalf("confirmed order = %+v", confirmed)
	}
	if confirmed.TotalProductionCost != 4000 || confirmed.NetProfit != 5500 {
		t.Fatalf("confirmed totals = %+v", confirmed)
	}
	if confirmed.SalesChannelSnapshot == nil || confirmed.SalesChannelSnapshot.Channel.ChannelType != domain.SalesChannelDirect {
		t.Fatalf("confirmed channel snapshot missing: %+v", confirmed.SalesChannelSnapshot)
	}

	orders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 {
		t.Fatalf("production orders = %+v", orders)
	}
	lane := orders[0]
	if lane.SalesOrderID != confirmed.ID || lane.SalesOrderCode != "ORD-0001" || lane.Title != "#ORD-0001 - Cliente Confirmado" {
		t.Fatalf("production lane link = %+v", lane)
	}
	if len(lane.Tickets) != 2 {
		t.Fatalf("ticket count = %d, want 2", len(lane.Tickets))
	}
	for _, ticket := range lane.Tickets {
		if ticket.AgreedPrice != 5000 || ticket.ProductID != product.ID || ticket.SalesOrderItemID != confirmed.Items[0].ID {
			t.Fatalf("production ticket = %+v", ticket)
		}
	}

	// Confirmed orders keep frozen snapshots even if settings change.
	updatedProduct.Filaments[0].WeightG = 50
	if err := s.SaveProduct(&updatedProduct); err != nil {
		t.Fatal(err)
	}
	client.Name = "Cliente Alterado"
	if err := s.SaveClient(&client); err != nil {
		t.Fatal(err)
	}
	frozen, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if frozen.ClientName != "Cliente Confirmado" || frozen.TotalProductionCost != 4000 || frozen.NetProfit != 5500 {
		t.Fatalf("confirmed order changed after edits: %+v", frozen)
	}
	reloaded.Status = domain.OrderStatusDraft
	if err := s.SaveOrder(&reloaded); !errors.Is(err, ErrOrderNotDraft) {
		t.Fatalf("editing confirmed order should be rejected, got %v", err)
	}
}

func TestOrderFixedCostsDeductFromMatchingItemsAndPersistSelections(t *testing.T) {
	s := newTestStore(t)
	category := domain.CostCategory{Name: "Embalagem", DefaultValue: 300}
	if err := s.SaveCostCategory(&category); err != nil {
		t.Fatal(err)
	}
	productA := seedOrderStore(t, s)
	gotA, err := s.GetProduct(productA.ID)
	if err != nil {
		t.Fatal(err)
	}
	gotA.Name = "Produto A"
	gotA.FinalPrice = 5000
	gotA.FixedCosts = []domain.ProductFixedCost{{CategoryID: category.ID, Value: 300}}
	if err := s.SaveProduct(&gotA); err != nil {
		t.Fatal(err)
	}
	costsA, err := s.CalculateProduct(&gotA)
	if err != nil {
		t.Fatal(err)
	}
	productB := seedOrderStore(t, s)
	gotB, err := s.GetProduct(productB.ID)
	if err != nil {
		t.Fatal(err)
	}
	gotB.Name = "Produto B"
	gotB.FinalPrice = 8000
	gotB.FixedCosts = []domain.ProductFixedCost{{CategoryID: category.ID, Value: 300}}
	if err := s.SaveProduct(&gotB); err != nil {
		t.Fatal(err)
	}
	costsB, err := s.CalculateProduct(&gotB)
	if err != nil {
		t.Fatal(err)
	}
	payment := defaultPaymentMethod(t, s)
	order := domain.Order{
		ClientName: "Cliente Fixo", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
		FixedCosts: []domain.OrderFixedCost{{CategoryID: category.ID, Value: 300}},
		Items: []domain.OrderItem{
			{ProductID: gotA.ID, Quantity: 1, BaseUnitPrice: 5000},
			{
				ProductID: gotB.ID, Quantity: 2, BaseUnitPrice: 8000,
				FixedCosts: []domain.OrderItemFixedCost{{CategoryID: category.ID, Kept: true}},
			},
		},
	}
	if err := s.SaveOrder(&order); err != nil {
		t.Fatal(err)
	}
	if len(order.FixedCosts) != 1 || order.FixedCosts[0].CategoryName != "Embalagem" || order.FixedCostsTotal != 300 {
		t.Fatalf("order fixed costs = %+v total=%d", order.FixedCosts, order.FixedCostsTotal)
	}
	if order.Items[0].UnitPrice != 4700 || order.Items[0].BaseUnitPrice != 5000 ||
		order.Items[0].ProductionCostSnapshot != costsA.ProductionCost-300 {
		t.Fatalf("item A with removed fixed cost = %+v (product production cost %d)", order.Items[0], costsA.ProductionCost)
	}
	if len(order.Items[0].FixedCosts) != 1 || order.Items[0].FixedCosts[0].Kept || order.Items[0].FixedCosts[0].Value != 300 {
		t.Fatalf("item A fixed cost choice = %+v", order.Items[0].FixedCosts)
	}
	if order.Items[1].UnitPrice != 8000 || order.Items[1].ProductionCostSnapshot != costsB.ProductionCost {
		t.Fatalf("item B kept fixed cost = %+v (product production cost %d)", order.Items[1], costsB.ProductionCost)
	}
	if len(order.Items[1].FixedCosts) != 1 || !order.Items[1].FixedCosts[0].Kept {
		t.Fatalf("item B fixed cost choice = %+v", order.Items[1].FixedCosts)
	}
	if order.ItemsSubtotal != 20700 || order.TotalPaidByCustomer != 21000 {
		t.Fatalf("order subtotal/total = %d/%d, want 20700/21000", order.ItemsSubtotal, order.TotalPaidByCustomer)
	}
	if err := s.DeleteCostCategory(category.ID); err == nil {
		t.Fatal("cost category used by an order fixed cost should not be deletable")
	}

	loaded, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(loaded.FixedCosts) != 1 || loaded.FixedCosts[0].CategoryName != "Embalagem" ||
		loaded.FixedCostsTotal != 300 || loaded.ItemsSubtotal != 20700 {
		t.Fatalf("reloaded order fixed costs = %+v total=%d subtotal=%d",
			loaded.FixedCosts, loaded.FixedCostsTotal, loaded.ItemsSubtotal)
	}
	if loaded.Items[0].UnitPrice != 4700 || loaded.Items[0].BaseUnitPrice != 5000 ||
		len(loaded.Items[0].FixedCosts) != 1 || loaded.Items[0].FixedCosts[0].Kept {
		t.Fatalf("reloaded item A choices = %+v", loaded.Items[0])
	}
	if loaded.Items[1].UnitPrice != 8000 || len(loaded.Items[1].FixedCosts) != 1 ||
		!loaded.Items[1].FixedCosts[0].Kept {
		t.Fatalf("reloaded item B choices = %+v", loaded.Items[1])
	}

	// Removing the order fixed cost restores the item's original unit price.
	loaded.FixedCosts = nil
	if err := s.SaveOrder(&loaded); err != nil {
		t.Fatal(err)
	}
	restored, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if len(restored.FixedCosts) != 0 || restored.FixedCostsTotal != 0 ||
		restored.Items[0].UnitPrice != 5000 || restored.Items[0].ProductionCostSnapshot != costsA.ProductionCost ||
		len(restored.Items[0].FixedCosts) != 0 || restored.ItemsSubtotal != 21000 {
		t.Fatalf("restored order = %+v items=%+v", restored, restored.Items)
	}

	// Confirming freezes the adjusted unit price into the production ticket.
	restored.FixedCosts = []domain.OrderFixedCost{{CategoryID: category.ID, Value: 300}}
	if err := s.SaveOrder(&restored); err != nil {
		t.Fatal(err)
	}
	confirmed, err := s.ConfirmOrder(restored.ID)
	if err != nil {
		t.Fatal(err)
	}
	if confirmed.Items[0].UnitPrice != 4700 || confirmed.FixedCostsTotal != 300 {
		t.Fatalf("confirmed fixed cost order = %+v", confirmed)
	}
	lanes, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(lanes) != 1 || lanes[0].Tickets[0].AgreedPrice != 4700 {
		t.Fatalf("production ticket agreed price for fixed cost item = %+v", lanes)
	}
}

func TestOrderRevertBlocksAfterProductionLeavesEntryStage(t *testing.T) {
	s := newTestStore(t)
	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)

	order := saveOrderAndGet(t, s, domain.Order{
		ClientName: "Revert", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 5000}},
	})
	confirmed, err := s.ConfirmOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if confirmed.Status != domain.OrderStatusConfirmed {
		t.Fatalf("status = %s", confirmed.Status)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	general := columnByCapability(t, columns, "general")
	productionOrders, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	ticketID := productionOrders[0].Tickets[0].ID
	if err := s.MoveProductionTicket(ticketID, general.ID, ""); err != nil {
		t.Fatal(err)
	}
	if _, err := s.RevertOrderToDraft(confirmed.ID); !errors.Is(err, ErrOrderProductionStarted) {
		t.Fatalf("revert should be blocked after leaving entry, got %v", err)
	}

	// A fresh order still in entry can be reverted; tickets are removed and the
	// production lane is soft-deleted.
	second := saveOrderAndGet(t, s, domain.Order{
		ClientName: "Revert OK", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 2, UnitPrice: 5000}},
	})
	if _, err := s.ConfirmOrder(second.ID); err != nil {
		t.Fatal(err)
	}
	reverted, err := s.RevertOrderToDraft(second.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reverted.Status != domain.OrderStatusDraft || reverted.ConfirmedAt != "" {
		t.Fatalf("reverted order = %+v", reverted)
	}
	remaining, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(remaining) != 1 {
		t.Fatalf("reverted production lane should be hidden, got %+v", remaining)
	}
	var totalTicketsForReverted int
	if err := s.db.QueryRow(`
		SELECT COUNT(*) FROM production_tickets t
		JOIN production_orders o ON o.id = t.order_id
		WHERE o.sales_order_id = ?`, second.ID).Scan(&totalTicketsForReverted); err != nil {
		t.Fatal(err)
	}
	if totalTicketsForReverted != 0 {
		t.Fatalf("reverted order left %d tickets", totalTicketsForReverted)
	}
	if _, err := s.ConfirmOrder(second.ID); err != nil {
		t.Fatalf("reconfirming reverted order failed: %v", err)
	}
}

func TestOrderCancelKeepAndCancelProduction(t *testing.T) {
	s := newTestStore(t)
	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)
	makeOrder := func(name string) domain.Order {
		order := saveOrderAndGet(t, s, domain.Order{
			ClientName: name, SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
			Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 5000}},
		})
		if _, err := s.ConfirmOrder(order.ID); err != nil {
			t.Fatal(err)
		}
		return order
	}
	keep := makeOrder("Keep")
	canceledKeep, err := s.CancelOrder(keep.ID, "keep")
	if err != nil {
		t.Fatal(err)
	}
	if canceledKeep.Status != domain.OrderStatusCanceled {
		t.Fatalf("keep canceled status = %s", canceledKeep.Status)
	}
	lanes, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(lanes) != 1 || lanes[0].SalesOrderID != keep.ID {
		t.Fatalf("keep should leave production lane active: %+v", lanes)
	}

	cancel := makeOrder("Cancel")
	canceledProduction, err := s.CancelOrder(cancel.ID, "cancel")
	if err != nil {
		t.Fatal(err)
	}
	if canceledProduction.Status != domain.OrderStatusCanceled {
		t.Fatalf("cancel production status = %s", canceledProduction.Status)
	}
	lanes, err = s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(lanes) != 1 || lanes[0].SalesOrderID != keep.ID {
		t.Fatalf("cancel production should soft-delete its lane: %+v", lanes)
	}
	if _, err := s.CancelOrder(cancel.ID, "keep"); !errors.Is(err, ErrOrderAlreadyCanceled) {
		t.Fatalf("canceling twice error = %v", err)
	}
	if _, err := s.CancelOrder(cancel.ID, "other"); !errors.Is(err, ErrOrderProductionAction) {
		t.Fatalf("invalid production action error = %v", err)
	}
}

func TestOrderCompletionSyncsWithProductionAndAllowsManualCompletion(t *testing.T) {
	s := newTestStore(t)
	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)
	order := saveOrderAndGet(t, s, domain.Order{
		ClientName: "Sync", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 5000}},
	})
	if _, err := s.ConfirmOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	lanes, err := s.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	lane := lanes[0]
	if err := s.CompleteProductionOrder(lane.ID); err != nil {
		t.Fatal(err)
	}
	completedOrder, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if completedOrder.Status != domain.OrderStatusCompleted {
		t.Fatalf("production completion did not complete sales order: %s", completedOrder.Status)
	}
	columns, err := s.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	general := columnByCapability(t, columns, "general")
	if err := s.MoveProductionTicket(lane.Tickets[0].ID, general.ID, ""); err != nil {
		t.Fatal(err)
	}
	reopened, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if reopened.Status != domain.OrderStatusConfirmed {
		t.Fatalf("reopening production did not return sales order to confirmed: %s", reopened.Status)
	}
	if _, err := s.CompleteOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	manual, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if manual.Status != domain.OrderStatusCompleted {
		t.Fatalf("manual completion failed: %s", manual.Status)
	}
}

func TestProductDeletionGuardSeesOpenOrdersAndReleasesOnCancelProduction(t *testing.T) {
	s := newTestStore(t)
	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)
	order := saveOrderAndGet(t, s, domain.Order{
		ClientName: "Delete guard", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 5000}},
	})
	if err := s.DeleteProduct(product.ID); err == nil || !strings.Contains(err.Error(), "pedido") {
		t.Fatalf("draft-linked product deletion error = %v", err)
	}
	if _, err := s.ConfirmOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct(product.ID); err == nil {
		t.Fatal("confirmed order product was deleted")
	}
	if _, err := s.CancelOrder(order.ID, "cancel"); err != nil {
		t.Fatal(err)
	}
	if err := s.DeleteProduct(product.ID); err != nil {
		t.Fatalf("product should be deletable after canceling production and order: %v", err)
	}
}

func TestOrderMarketplaceChannelUsesActiveVersionAndFreezesSnapshot(t *testing.T) {
	s := newTestStore(t)
	product := seedOrderStore(t, s)
	marketplace, err := s.CreateMarketplace("Loja Teste")
	if err != nil {
		t.Fatal(err)
	}
	version := domain.MarketplaceVersion{
		MarketplaceID: marketplace.ID,
		Label:         "v1",
		EffectiveFrom: "2026-01-01",
		Active:        true,
		Inputs:        []domain.MarketplaceInputField{{Key: "quantity", Label: "Qtd", Type: "int", Default: "1"}},
		Rules: []domain.MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão", Enabled: true, RateBP: 1000},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Fixa", Enabled: true, AmountCents: 400, PerUnit: true},
			{GroupKey: "shipping_base", Kind: "shipping", Calc: "fixed_per_order", Label: "Frete", Enabled: true, AmountCents: 500},
		},
	}
	if err := s.SaveMarketplaceVersion(&version); err != nil {
		t.Fatal(err)
	}
	payment := defaultPaymentMethod(t, s)
	order := saveOrderAndGet(t, s, domain.Order{
		ClientName: "Marketplace", SalesChannelType: domain.SalesChannelMarketplace,
		MarketplaceID: marketplace.ID, PaymentMethodID: payment.ID,
		DiscountAmount: 1000, CustomerShippingPaid: 1000,
		Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 2, UnitPrice: 5000}},
	})
	if order.TotalPaidByCustomer != 10000 || order.TotalFeesAmount != 1900 || order.SellerShippingSubsidy != 500 {
		t.Fatalf("marketplace draft totals = %+v", order)
	}
	if order.SalesChannelSnapshot == nil || order.SalesChannelSnapshot.Marketplace == nil {
		t.Fatalf("marketplace snapshot not calculated: %+v", order.SalesChannelSnapshot)
	}
	if order.SalesChannelSnapshot.Marketplace.Inputs.WeightG != 20 {
		t.Fatalf("consolidated weight = %d, want 20", order.SalesChannelSnapshot.Marketplace.Inputs.WeightG)
	}
	confirmed, err := s.ConfirmOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if confirmed.TotalFeesAmount != 1900 || confirmed.CommissionRateSnapshot != 1000 || confirmed.FixedFeeSnapshot != 400 {
		t.Fatalf("confirmed marketplace totals = %+v", confirmed)
	}
	// Changing the active version must not alter the confirmed order.
	latest, err := s.GetMarketplaceVersion(version.ID)
	if err != nil {
		t.Fatal(err)
	}
	latest.Rules[0].RateBP = 2000
	if err := s.SaveMarketplaceVersion(&latest); err != nil {
		t.Fatal(err)
	}
	frozen, err := s.GetOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if frozen.TotalFeesAmount != 1900 || frozen.SalesChannelSnapshot.Marketplace.Rules[0].RateBP != 1000 {
		t.Fatalf("confirmed marketplace snapshot changed: %+v", frozen)
	}
}
