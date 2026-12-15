package main

import (
	"reflect"
	"strings"
	"testing"
	"time"

	"ledger/internal/domain"
)

func TestProductionServiceKeepsLiveProductUntilArchivingAndReportsSnapshot(t *testing.T) {
	service := newTestProductService(t)
	printer, tariff, filament := seedProductService(t, service)
	product, err := service.SaveProduct(domain.ProductEditor{
		Name:          "Live product",
		PrinterID:     printer.ID,
		TariffID:      tariff.ID,
		MarginPercent: 20,
		Filaments:     []domain.ProductEditorFilament{{FilamentID: filament.ID, PrintTime: "1h30m", WeightG: 25}},
	})
	if err != nil {
		t.Fatal(err)
	}
	order, err := service.CreateProductionOrder("Pedido ao vivo")
	if err != nil {
		t.Fatal(err)
	}
	ticket, err := service.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	if ticket.EstimatedPrintHours != 1.5 || ticket.Filaments[0].WeightG != 25 {
		t.Fatalf("ticket did not return product estimates: %+v", ticket)
	}

	product.Name = "Updated live product"
	product.Filaments[0].PrintTime = "2h"
	product.Filaments[0].WeightG = 40
	if _, err := service.SaveProduct(product); err != nil {
		t.Fatal(err)
	}
	orders, err := service.ListProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(orders) != 1 || orders[0].Tickets[0].ProductName != "Updated live product" || orders[0].Tickets[0].EstimatedPrintHours != 2 || orders[0].Tickets[0].Filaments[0].WeightG != 40 {
		t.Fatalf("production board did not reflect the edited product: %+v", orders)
	}
	if err := service.DeleteProduct(product.ID); err == nil || !strings.Contains(err.Error(), "pedido") {
		t.Fatalf("deleting an order-linked product should explain why; got %v", err)
	}

	columns, err := service.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	var completion domain.ProductionColumn
	for _, column := range columns {
		if column.CompletesOrder {
			completion = column
		}
	}
	if completion.ID == 0 {
		t.Fatal("completion stage was not seeded")
	}
	if err := service.MoveProductionTicket(ticket.ID, completion.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := service.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	if err := service.ArchiveProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}
	archived, err := service.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(archived) != 1 || archived[0].ID != order.ID {
		t.Fatalf("archived order not available: %+v", archived)
	}
	cancelled, err := service.CreateProductionOrder("Canceled order")
	if err != nil {
		t.Fatal(err)
	}
	if err := service.DeleteProductionOrder(cancelled.ID); err != nil {
		t.Fatal(err)
	}

	start := time.Now().UTC().Add(-time.Hour).Format(time.RFC3339)
	end := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	report, err := service.GenerateProductionReport(start, end)
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || report.CancelledOrderCount != 1 {
		t.Fatalf("report should include one completed order and one cancelled-order count: %+v", report)
	}
	if report.Orders[0].EstimatedPrintHours != 2 || len(report.Orders[0].Filaments) != 1 || report.Orders[0].Filaments[0].WeightG != 40 {
		t.Fatalf("archived order report did not use current product estimates: %+v", report)
	}

	archivedSnapshot := archived[0].Tickets[0]
	reportOrder := report.Orders[0]
	if err := service.DeleteProduct(product.ID); err != nil {
		t.Fatalf("deleting an archived-order product failed: %v", err)
	}
	reportAfterDelete, err := service.GenerateProductionReport(start, end)
	if err != nil {
		t.Fatal(err)
	}
	if !reflect.DeepEqual(reportOrder, reportAfterDelete.Orders[0]) {
		t.Fatalf("deleting the product changed the archived report:\nbefore=%+v\nafter=%+v", reportOrder, reportAfterDelete.Orders[0])
	}
	archivedAfterDelete, err := service.ListArchivedProductionOrders()
	if err != nil {
		t.Fatal(err)
	}
	if len(archivedAfterDelete) != 1 || len(archivedAfterDelete[0].Tickets) != 1 ||
		!reflect.DeepEqual(archivedSnapshot, archivedAfterDelete[0].Tickets[0]) {
		t.Fatalf("deleting the product changed the archive screen: before=%+v after=%+v", archivedSnapshot, archivedAfterDelete)
	}
	if _, err := service.GetProduct(product.ID); err == nil {
		t.Fatal("product still exists after deletion")
	}
}

func TestProductionReportExposesTicketCommercialsAndFilamentPrice(t *testing.T) {
	service := newTestProductService(t)
	printer, tariff, filament := seedProductService(t, service)
	product, err := service.SaveProduct(domain.ProductEditor{
		Name:          "Priced product",
		PrinterID:     printer.ID,
		TariffID:      tariff.ID,
		MarginPercent: 20,
		Filaments:     []domain.ProductEditorFilament{{FilamentID: filament.ID, PrintTime: "1h", WeightG: 100}},
	})
	if err != nil {
		t.Fatal(err)
	}
	order, err := service.CreateProductionOrder("Pedido comercial")
	if err != nil {
		t.Fatal(err)
	}
	produced, err := service.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	cancelledTicket, err := service.AddProductionTicket(order.ID, product.ID)
	if err != nil {
		t.Fatal(err)
	}
	columns, err := service.ListProductionColumns()
	if err != nil {
		t.Fatal(err)
	}
	var completion, cancelled domain.ProductionColumn
	for _, column := range columns {
		switch {
		case column.CompletesOrder:
			completion = column
		case column.CountsAsCancelled:
			cancelled = column
		}
	}
	if completion.ID == 0 || cancelled.ID == 0 {
		t.Fatalf("capability stages were not seeded: %+v", columns)
	}
	if err := service.MoveProductionTicket(produced.ID, completion.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := service.MoveProductionTicket(cancelledTicket.ID, cancelled.ID, ""); err != nil {
		t.Fatal(err)
	}
	if err := service.CompleteProductionOrder(order.ID); err != nil {
		t.Fatal(err)
	}

	start := time.Now().UTC().Add(-time.Hour).Format(time.RFC3339)
	end := time.Now().UTC().Add(time.Hour).Format(time.RFC3339)
	report, err := service.GenerateProductionReport(start, end)
	if err != nil {
		t.Fatal(err)
	}
	if len(report.Orders) != 1 || len(report.Orders[0].Tickets) != 2 {
		t.Fatalf("report should include both order tickets: %+v", report)
	}
	tickets := report.Orders[0].Tickets
	if tickets[0].TicketID != produced.ID || tickets[1].TicketID != cancelledTicket.ID {
		t.Fatalf("report tickets are out of creation order: %+v", tickets)
	}
	if tickets[0].ColumnID != completion.ID || tickets[0].Cancelled {
		t.Fatalf("produced ticket should be reported in the completion stage: %+v", tickets[0])
	}
	if tickets[0].AgreedPrice != produced.AgreedPrice || tickets[1].AgreedPrice != cancelledTicket.AgreedPrice {
		t.Fatalf("report lost the agreed price: %+v", tickets)
	}
	if tickets[1].ColumnID != cancelled.ID || !tickets[1].Cancelled {
		t.Fatalf("cancelled-stage ticket should be flagged as cancelled: %+v", tickets[1])
	}
	if len(tickets[0].Filaments) != 1 || tickets[0].Filaments[0].PricePerKg != filament.PricePerKg {
		t.Fatalf("ticket filaments lost the current price per kg: %+v", tickets[0].Filaments)
	}
	if len(report.Orders[0].Filaments) != 1 || report.Orders[0].Filaments[0].PricePerKg != filament.PricePerKg {
		t.Fatalf("order filaments lost the current price per kg: %+v", report.Orders[0].Filaments)
	}
}

func TestProductionServiceRejectsInvalidReportRange(t *testing.T) {
	service := newTestProductService(t)
	if _, err := service.GenerateProductionReport("2026-01-02T00:00:00Z", "2026-01-01T00:00:00Z"); err == nil {
		t.Fatal("report accepted an end time before its start time")
	}
}
