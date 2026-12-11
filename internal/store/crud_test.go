package store

import (
	"testing"

	"ledger/internal/domain"
)

func TestSaveFilamentsBatchesInOneCall(t *testing.T) {
	s := newTestStore(t)
	spoolmanID := int64(42)
	filaments := []domain.Filament{
		{Name: "Manual A", Material: "PLA", PricePerKg: 100, Source: "manual"},
		{Name: "Manual B", Material: "PETG", PricePerKg: 110, Source: "manual"},
		{Name: "Spool A", Material: "PLA", PricePerKg: 120, Source: "spoolman", SpoolmanID: &spoolmanID},
	}
	if err := s.SaveFilaments(filaments); err != nil {
		t.Fatal(err)
	}
	for i := range filaments[:2] {
		if filaments[i].ID == 0 {
			t.Fatalf("filament %d did not receive an ID", i)
		}
	}

	findBySpoolmanID := func(id int64) (domain.Filament, bool) {
		t.Helper()
		list, err := s.ListFilaments()
		if err != nil {
			t.Fatal(err)
		}
		for _, f := range list {
			if f.SpoolmanID != nil && *f.SpoolmanID == id {
				return f, true
			}
		}
		return domain.Filament{}, false
	}

	list, err := s.ListFilaments()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 3 {
		t.Fatalf("saved %d filaments, want 3", len(list))
	}

	filaments[2].Name = "Spool A updated"
	filaments[2].PricePerKg = 130
	if err := s.SaveFilaments(filaments[2:]); err != nil {
		t.Fatal(err)
	}
	updated, ok := findBySpoolmanID(spoolmanID)
	if !ok {
		t.Fatal("spoolman filament disappeared after the upsert")
	}
	if updated.Name != "Spool A updated" || updated.PricePerKg != 130 {
		t.Fatalf("upsert did not update the spoolman filament: %+v", updated)
	}
	list, err = s.ListFilaments()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != 3 {
		t.Fatalf("upsert created a duplicate: %d filaments", len(list))
	}
}
