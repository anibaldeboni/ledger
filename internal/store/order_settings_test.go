package store

import (
	"testing"

	"ledger/internal/domain"
)

func TestOrderCodePrefixDefaultsToORDAndIsConfigurable(t *testing.T) {
	s := newTestStore(t)
	prefix, err := s.GetOrderCodePrefix()
	if err != nil || prefix != "ORD" {
		t.Fatalf("seeded prefix = %q, err=%v", prefix, err)
	}
	product := seedOrderStore(t, s)
	payment := defaultPaymentMethod(t, s)
	makeOrder := func() domain.Order {
		t.Helper()
		order := domain.Order{
			ClientName: "Cliente", SalesChannelType: domain.SalesChannelDirect, PaymentMethodID: payment.ID,
			Items: []domain.OrderItem{{ProductID: product.ID, Quantity: 1, UnitPrice: 1000}},
		}
		if err := s.SaveOrder(&order); err != nil {
			t.Fatal(err)
		}
		return order
	}

	if first := makeOrder(); first.Code != "ORD-0001" {
		t.Fatalf("default order code = %q, want ORD-0001", first.Code)
	}
	saved, err := s.SaveOrderCodePrefix(" vnd ")
	if err != nil || saved != "VND" {
		t.Fatalf("saved prefix = %q, err=%v", saved, err)
	}
	if second := makeOrder(); second.Code != "VND-0002" {
		t.Fatalf("custom order code = %q, want VND-0002", second.Code)
	}
	saved, err = s.SaveOrderCodePrefix("")
	if err != nil || saved != "" {
		t.Fatalf("empty prefix = %q, err=%v", saved, err)
	}
	if third := makeOrder(); third.Code != "0003" {
		t.Fatalf("numeric-only order code = %q, want 0003", third.Code)
	}
	if _, err := s.SaveOrderCodePrefix("A-B"); err == nil {
		t.Fatal("invalid prefix with separator was accepted")
	}
	if _, err := s.SaveOrderCodePrefix("ABCDEFGHIJK"); err == nil {
		t.Fatal("prefix longer than 10 characters was accepted")
	}
}
