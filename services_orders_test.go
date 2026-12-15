package main

import (
	"strings"
	"testing"

	"ledger/internal/domain"
)

func TestOrdersServiceStageOneFlow(t *testing.T) {
	service := newTestProductService(t)
	printer, tariff, filament := seedProductService(t, service)
	product, err := service.SaveProduct(domain.ProductEditor{
		Name:          "Service product",
		PrinterID:     printer.ID,
		TariffID:      tariff.ID,
		MarginPercent: 20,
		Filaments:     []domain.ProductEditorFilament{{FilamentID: filament.ID, PrintTime: "1h", WeightG: 10}},
	})
	if err != nil {
		t.Fatal(err)
	}
	client, err := service.SaveClient(domain.Client{Name: "Ana", Document: "123.456.789-00", Phone: "11 99999-0000"})
	if err != nil {
		t.Fatal(err)
	}
	if client.Document != "12345678900" || client.Phone != "11999990000" {
		t.Fatalf("service client normalization = %+v", client)
	}
	channels, err := service.ListSalesChannels()
	if err != nil {
		t.Fatal(err)
	}
	if len(channels) != 2 {
		t.Fatalf("seeded channels = %+v", channels)
	}
	defaultChannel, err := service.GetDefaultSalesChannel()
	if err != nil || defaultChannel.Name != "Pix / Dinheiro" {
		t.Fatalf("default channel = %+v, err=%v", defaultChannel, err)
	}
	order, err := service.SaveOrder(domain.Order{
		ClientID: client.ID, SalesChannelID: defaultChannel.ID,
		DiscountAmount: 500,
		Items:          []domain.OrderItem{{ProductID: product.ID, Quantity: 2, UnitPrice: 5000}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if order.Code != "PED-0001" || order.TotalPaidByCustomer != 9500 {
		t.Fatalf("service saved order = %+v", order)
	}
	confirmed, err := service.ConfirmOrder(order.ID)
	if err != nil {
		t.Fatal(err)
	}
	if confirmed.Status != domain.OrderStatusConfirmed {
		t.Fatalf("confirmed status = %s", confirmed.Status)
	}
	lanes, err := service.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(lanes) != 1 || lanes[0].SalesOrderID != order.ID || lanes[0].SalesOrderCode != "PED-0001" || len(lanes[0].Tickets) != 2 {
		t.Fatalf("service production lane = %+v", lanes)
	}
	orders, err := service.ListOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || orders[0].ID != order.ID {
		t.Fatalf("service orders list = %+v", orders)
	}
	found, err := service.SearchClients("ana", 15)
	if err != nil || len(found) != 1 {
		t.Fatalf("service client search = %+v, err=%v", found, err)
	}
	if _, err := service.CancelOrder(order.ID, "bad"); err == nil || !strings.Contains(err.Error(), "keep") {
		t.Fatalf("invalid production action error = %v", err)
	}
}
