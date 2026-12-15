package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"math"

	"ledger/internal/domain"
)

const (
	moneyMigrationKey = "money_int64_json"
	// migrationErrorPricingSnapshotUnmigratable is stored instead of a
	// user-facing sentence so the value stays stable and localisable.
	migrationErrorPricingSnapshotUnmigratable = "pricing_snapshot_unmigratable"
)

// migrateMoneyData rewrites the JSON snapshots that SQLite cannot convert with
// ALTER/CAST: the per-product pricing snapshot and the legacy sales-channel tiers.
// It is idempotent and runs once after migration 000010.
func migrateMoneyData(db *sql.DB) error {
	var value string
	err := db.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, moneyMigrationKey).Scan(&value)
	if err == nil && value == "done" {
		return nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if err := migrateProductSnapshots(tx); err != nil {
		return err
	}
	if err := migrateChannelTiers(tx); err != nil {
		return err
	}
	if _, err := tx.Exec(`
		INSERT INTO schema_meta (key, value) VALUES (?, 'done')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, moneyMigrationKey); err != nil {
		return err
	}
	return tx.Commit()
}

type legacyPricingSnapshotV1 struct {
	TaxesEnabled         bool            `json:"taxesEnabled"`
	Regime               string          `json:"regime"`
	FiscalRateID         int64           `json:"fiscalRateId"`
	FiscalRateName       string          `json:"fiscalRateName"`
	FiscalRate           float64         `json:"fiscalRate"`
	DasMonthlyMEI        float64         `json:"dasMonthlyMei"`
	ProductiveHoursMonth float64         `json:"productiveHoursMonth"`
	HybridEnabled        bool            `json:"hybridEnabled"`
	CBSRate              float64         `json:"cbsRate"`
	IBSRate              float64         `json:"ibsRate"`
	ReducedDasRate       float64         `json:"reducedDasRate"`
	InputCreditPercent   float64         `json:"inputCreditPercent"`
	NCM                  string          `json:"ncm"`
	NCMReduction         string          `json:"ncmReduction"`
	FailureRate          float64         `json:"failureRate"`
	Channel              legacyChannelV1 `json:"channel"`
}

type legacyChannelV1 struct {
	ID                int64          `json:"id"`
	Name              string         `json:"name"`
	CommissionPercent float64        `json:"commissionPercent"`
	FixedFee          float64        `json:"fixedFee"`
	SellerFreight     float64        `json:"sellerFreight"`
	Tiers             []legacyTierV1 `json:"tiers"`
}

type legacyTierV1 struct {
	Threshold     float64 `json:"threshold"`
	FixedFee      float64 `json:"fixedFee"`
	SellerFreight float64 `json:"sellerFreight"`
}

func migrateProductSnapshots(tx *sql.Tx) error {
	rows, err := tx.Query(`SELECT id, pricing_snapshot_json FROM products WHERE pricing_snapshot_json <> ''`)
	if err != nil {
		return err
	}
	type update struct {
		id  int64
		raw string
	}
	var updates []update
	for rows.Next() {
		var id int64
		var raw string
		if err := rows.Scan(&id, &raw); err != nil {
			rows.Close()
			return err
		}
		converted, changed, err := convertPricingSnapshot(raw)
		if err != nil {
			rows.Close()
			return err
		}
		if changed {
			updates = append(updates, update{id: id, raw: converted})
		}
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()

	for _, item := range updates {
		if _, err := tx.Exec(`UPDATE products SET pricing_snapshot_json = ? WHERE id = ?`, item.raw, item.id); err != nil {
			return err
		}
	}
	return nil
}

func convertPricingSnapshot(raw string) (string, bool, error) {
	var probe struct {
		SchemaVersion int `json:"schemaVersion"`
	}
	if err := json.Unmarshal([]byte(raw), &probe); err != nil {
		//nolint:nilerr // corrupted JSON is intentionally preserved in the fallback snapshot
		return fallbackPricingSnapshot(raw), true, nil
	}
	if probe.SchemaVersion >= domain.PricingSnapshotSchemaVersion {
		return raw, false, nil
	}

	var old legacyPricingSnapshotV1
	if err := json.Unmarshal([]byte(raw), &old); err != nil {
		//nolint:nilerr // corrupted JSON is intentionally preserved in the fallback snapshot
		return fallbackPricingSnapshot(raw), true, nil
	}
	valid := true
	cents := func(value float64) domain.Cents {
		converted, ok := centsFromReal(value)
		valid = valid && ok
		return converted
	}
	basisPoints := func(value float64) domain.BasisPoints {
		converted, ok := bpFromReal(value)
		valid = valid && ok
		return converted
	}
	snapshot := domain.PricingSnapshot{
		SchemaVersion:        domain.PricingSnapshotSchemaVersion,
		TaxesEnabled:         old.TaxesEnabled,
		Regime:               domain.TaxRegime(old.Regime),
		FiscalRateID:         old.FiscalRateID,
		FiscalRateName:       old.FiscalRateName,
		FiscalRate:           basisPoints(old.FiscalRate),
		DasMonthlyMEI:        cents(old.DasMonthlyMEI),
		ProductiveHoursMonth: old.ProductiveHoursMonth,
		HybridEnabled:        old.HybridEnabled,
		CBSRate:              basisPoints(old.CBSRate),
		IBSRate:              basisPoints(old.IBSRate),
		ReducedDasRate:       basisPoints(old.ReducedDasRate),
		InputCreditPercent:   basisPoints(old.InputCreditPercent),
		NCM:                  old.NCM,
		NCMReduction:         domain.NCMReduction(old.NCMReduction),
		FailureRate:          basisPoints(old.FailureRate),
	}
	channel := legacyChannelSnapshot{
		ID:                old.Channel.ID,
		Name:              old.Channel.Name,
		CommissionPercent: basisPoints(old.Channel.CommissionPercent),
		FixedFee:          cents(old.Channel.FixedFee),
		SellerFreight:     cents(old.Channel.SellerFreight),
	}
	tiers, tiersOK := convertLegacyTiers(old.Channel.Tiers)
	valid = valid && tiersOK
	channel.Tiers = tiers
	if !valid {
		return fallbackPricingSnapshot(raw), true, nil
	}
	converted, err := json.Marshal(legacySnapshotWithChannel{PricingSnapshot: snapshot, Channel: channel})
	if err != nil {
		return "", false, err
	}
	return string(converted), true, nil
}

func convertLegacyTiers(old []legacyTierV1) ([]legacyTier, bool) {
	tiers := make([]legacyTier, 0, len(old))
	for _, tier := range old {
		threshold, ok1 := centsFromReal(tier.Threshold)
		fixedFee, ok2 := centsFromReal(tier.FixedFee)
		sellerFreight, ok3 := centsFromReal(tier.SellerFreight)
		if !ok1 || !ok2 || !ok3 {
			return nil, false
		}
		tiers = append(tiers, legacyTier{
			Threshold:     threshold,
			FixedFee:      fixedFee,
			SellerFreight: sellerFreight,
		})
	}
	return tiers, true
}

func fallbackPricingSnapshot(raw string) string {
	snapshot := domain.PricingSnapshot{
		SchemaVersion:  domain.PricingSnapshotSchemaVersion,
		MigrationError: migrationErrorPricingSnapshotUnmigratable,
		LegacySnapshot: raw,
	}
	converted, err := json.Marshal(snapshot)
	if err != nil {
		return fmt.Sprintf(`{"schemaVersion":%d,"migrationError":%q}`,
			domain.PricingSnapshotSchemaVersion, migrationErrorPricingSnapshotUnmigratable)
	}
	return string(converted)
}

func migrateChannelTiers(tx *sql.Tx) error {
	// The legacy flat table may have been renamed before migration 000013 so
	// the new sales_channels entity can use the name during upgrades.
	for _, table := range []string{"sales_channels", "legacy_sales_channels"} {
		var hasTiers int
		if err := tx.QueryRow(`SELECT COUNT(*) FROM pragma_table_info('` + table + `') WHERE name = 'tiers_json'`).Scan(&hasTiers); err != nil {
			return err
		}
		if hasTiers == 0 {
			continue
		}
		rows, err := tx.Query(`SELECT id, tiers_json FROM ` + table + ` WHERE tiers_json <> '' AND tiers_json <> '[]'`)
		if err != nil {
			return err
		}
		type update struct {
			id  int64
			raw string
		}
		var updates []update
		for rows.Next() {
			var id int64
			var raw string
			if err := rows.Scan(&id, &raw); err != nil {
				rows.Close()
				return err
			}
			var old []legacyTierV1
			if err := json.Unmarshal([]byte(raw), &old); err != nil {
				updates = append(updates, update{id: id, raw: "[]"})
				continue
			}
			tiers, ok := convertLegacyTiers(old)
			if !ok {
				updates = append(updates, update{id: id, raw: "[]"})
				continue
			}
			converted, err := json.Marshal(tiers)
			if err != nil {
				rows.Close()
				return err
			}
			updates = append(updates, update{id: id, raw: string(converted)})
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()

		for _, item := range updates {
			if _, err := tx.Exec(`UPDATE `+table+` SET tiers_json = ? WHERE id = ?`, item.raw, item.id); err != nil {
				return err
			}
		}
	}
	return nil
}

func roundedInt64(value float64) (int64, bool) {
	if math.IsNaN(value) || math.IsInf(value, 0) {
		return 0, false
	}
	rounded := math.Round(value)
	if rounded < float64(math.MinInt64) || rounded >= float64(math.MaxInt64) {
		return 0, false
	}
	return int64(rounded), true
}

func centsFromReal(value float64) (domain.Cents, bool) {
	cents, ok := roundedInt64(value * 100)
	return domain.Cents(cents), ok
}

func bpFromReal(value float64) (domain.BasisPoints, bool) {
	points, ok := roundedInt64(value * 10000)
	return domain.BasisPoints(points), ok
}
