package store

import (
	"encoding/json"
	"testing"
)

func TestConvertPricingSnapshotFallsBackOnOutOfRangeNumbers(t *testing.T) {
	raw := `{"dasMonthlyMei":1e308}`
	converted, changed, err := convertPricingSnapshot(raw)
	if err != nil {
		t.Fatal(err)
	}
	if !changed {
		t.Fatal("expected out-of-range snapshot to be rewritten")
	}
	var snapshot struct {
		MigrationError string `json:"migrationError"`
		LegacySnapshot string `json:"legacySnapshot"`
	}
	if err := json.Unmarshal([]byte(converted), &snapshot); err != nil {
		t.Fatal(err)
	}
	if snapshot.MigrationError != migrationErrorPricingSnapshotUnmigratable || snapshot.LegacySnapshot != raw {
		t.Fatalf("expected unmigratable fallback, got %+v", snapshot)
	}
}

func TestConvertLegacyTiersRejectsOutOfRangeNumbers(t *testing.T) {
	if _, ok := convertLegacyTiers([]legacyTierV1{{Threshold: 1e308}}); ok {
		t.Fatal("expected out-of-range tier to be rejected")
	}
	tiers, ok := convertLegacyTiers([]legacyTierV1{{Threshold: 12.5, FixedFee: 3, SellerFreight: 4}})
	if !ok || len(tiers) != 1 || tiers[0].Threshold != 1250 {
		t.Fatalf("unexpected tiers: %+v ok=%v", tiers, ok)
	}
}
