package main

import (
	"strings"
	"testing"

	"ledger/internal/domain"
)

func TestOrdersServiceFlow(t *testing.T) {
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
	marketplaces, err := service.ListMarketplaces()
	if err != nil {
		t.Fatal(err)
	}
	channels, err := service.ListSalesChannels()
	if err != nil {
		t.Fatal(err)
	}
	if len(channels) != 1+len(marketplaces) {
		t.Fatalf("sales channels = %+v, want direct + %d marketplaces", channels, len(marketplaces))
	}
	defaultChannel, err := service.GetDefaultSalesChannel()
	if err != nil || defaultChannel.ChannelType != domain.SalesChannelDirect || defaultChannel.Name != domain.SalesChannelDirectName {
		t.Fatalf("default channel = %+v, err=%v", defaultChannel, err)
	}
	paymentMethods, err := service.ListPaymentMethods()
	if err != nil || len(paymentMethods) != 3 {
		t.Fatalf("seeded payment methods = %+v, err=%v", paymentMethods, err)
	}
	defaultPayment, err := service.GetDefaultPaymentMethod()
	if err != nil || defaultPayment.Name != "Pix" {
		t.Fatalf("default payment method = %+v, err=%v", defaultPayment, err)
	}
	customPayment, err := service.SavePaymentMethod(domain.PaymentMethod{Name: "Boleto", FixedFeePerOrder: 200})
	if err != nil || customPayment.ID == 0 {
		t.Fatalf("save payment method = %+v, err=%v", customPayment, err)
	}
	if err := service.DeletePaymentMethod(customPayment.ID); err != nil {
		t.Fatalf("delete unused payment method = %v", err)
	}
	prefix, err := service.GetOrderCodePrefix()
	if err != nil || prefix != "ORD" {
		t.Fatalf("seeded order code prefix = %q, err=%v", prefix, err)
	}
	if savedPrefix, err := service.SaveOrderCodePrefix("vnd"); err != nil || savedPrefix != "VND" {
		t.Fatalf("save order code prefix = %q, err=%v", savedPrefix, err)
	}
	if savedPrefix, err := service.SaveOrderCodePrefix("ORD"); err != nil || savedPrefix != "ORD" {
		t.Fatalf("restore order code prefix = %q, err=%v", savedPrefix, err)
	}
	order, err := service.SaveOrder(domain.Order{
		ClientID: client.ID, SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: defaultPayment.ID,
		DiscountAmount: 500,
		Items:          []domain.OrderItem{{ProductID: product.ID, Quantity: 2, UnitPrice: 5000}},
	})
	if err != nil {
		t.Fatal(err)
	}
	if order.Code != "ORD-0001" || order.TotalPaidByCustomer != 9500 {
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
	if len(lanes) != 1 || lanes[0].SalesOrderID != order.ID || lanes[0].SalesOrderCode != "ORD-0001" || len(lanes[0].Tickets) != 2 {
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
