package spoolman

import (
	"net/http"
	"net/http/httptest"
	"testing"
)

func TestFilamentsTinyWeightKeepsZeroPrice(t *testing.T) {
	weight, price := 0.0001, 10.0
	filaments := Filaments([]Spool{{
		ID:       1,
		Price:    &price,
		Filament: Filament{Name: new(string), Weight: &weight},
	}})
	if len(filaments) != 1 || filaments[0].PricePerKg != 0 {
		t.Fatalf("unexpected filaments for tiny weight: %+v", filaments)
	}
}

func TestFilamentsIgnoreNegativeRemainingWeight(t *testing.T) {
	remaining := -1.0
	filaments := Filaments([]Spool{{ID: 1, RemainingWeight: &remaining}})
	if len(filaments) != 0 {
		t.Fatalf("expected negative remaining weight to be ignored, got %+v", filaments)
	}
}

func TestSpoolsRejectsOversizedResponse(t *testing.T) {
	srv := httptest.NewServer(http.HandlerFunc(func(w http.ResponseWriter, r *http.Request) {
		w.Write(make([]byte, maxResponseBytes+1))
	}))
	defer srv.Close()
	if _, err := (&Client{BaseURL: srv.URL}).Spools(); err == nil {
		t.Fatal("expected oversized response to be rejected")
	}
}
