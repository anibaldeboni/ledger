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
// ALTER/CAST: the per-quote pricing snapshot and the legacy sales-channel tiers.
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

	if err := migrateQuoteSnapshots(tx); err != nil {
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

func migrateQuoteSnapshots(tx *sql.Tx) error {
	rows, err := tx.Query(`SELECT id, pricing_snapshot_json FROM quotes WHERE pricing_snapshot_json <> ''`)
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
		if _, err := tx.Exec(`UPDATE quotes SET pricing_snapshot_json = ? WHERE id = ?`, item.raw, item.id); err != nil {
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
		return fallbackPricingSnapshot(raw), true, nil
	}
	if probe.SchemaVersion >= domain.PricingSnapshotSchemaVersion {
		return raw, false, nil
	}

	var old legacyPricingSnapshotV1
	if err := json.Unmarshal([]byte(raw), &old); err != nil {
		return fallbackPricingSnapshot(raw), true, nil
	}

	snapshot := domain.PricingSnapshot{
		SchemaVersion:        domain.PricingSnapshotSchemaVersion,
		TaxesEnabled:         old.TaxesEnabled,
		Regime:               domain.TaxRegime(old.Regime),
		FiscalRateID:         old.FiscalRateID,
		FiscalRateName:       old.FiscalRateName,
		FiscalRate:           bpFromReal(old.FiscalRate),
		DasMonthlyMEI:        centsFromReal(old.DasMonthlyMEI),
		ProductiveHoursMonth: old.ProductiveHoursMonth,
		HybridEnabled:        old.HybridEnabled,
		CBSRate:              bpFromReal(old.CBSRate),
		IBSRate:              bpFromReal(old.IBSRate),
		ReducedDasRate:       bpFromReal(old.ReducedDasRate),
		InputCreditPercent:   bpFromReal(old.InputCreditPercent),
		NCM:                  old.NCM,
		NCMReduction:         domain.NCMReduction(old.NCMReduction),
		FailureRate:          bpFromReal(old.FailureRate),
	}
	channel := legacyChannelSnapshot{
		ID:                old.Channel.ID,
		Name:              old.Channel.Name,
		CommissionPercent: bpFromReal(old.Channel.CommissionPercent),
		FixedFee:          centsFromReal(old.Channel.FixedFee),
		SellerFreight:     centsFromReal(old.Channel.SellerFreight),
	}
	for _, tier := range old.Channel.Tiers {
		channel.Tiers = append(channel.Tiers, legacyTier{
			Threshold:     centsFromReal(tier.Threshold),
			FixedFee:      centsFromReal(tier.FixedFee),
			SellerFreight: centsFromReal(tier.SellerFreight),
		})
	}
	converted, err := json.Marshal(legacySnapshotWithChannel{PricingSnapshot: snapshot, Channel: channel})
	if err != nil {
		return "", false, err
	}
	return string(converted), true, nil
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
	var tableCount int
	if err := tx.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'sales_channels'`).Scan(&tableCount); err != nil {
		return err
	}
	if tableCount == 0 {
		return nil
	}
	rows, err := tx.Query(`SELECT id, tiers_json FROM sales_channels WHERE tiers_json <> '' AND tiers_json <> '[]'`)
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
		tiers := make([]legacyTier, 0, len(old))
		for _, tier := range old {
			tiers = append(tiers, legacyTier{
				Threshold:     centsFromReal(tier.Threshold),
				FixedFee:      centsFromReal(tier.FixedFee),
				SellerFreight: centsFromReal(tier.SellerFreight),
			})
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
		if _, err := tx.Exec(`UPDATE sales_channels SET tiers_json = ? WHERE id = ?`, item.raw, item.id); err != nil {
			return err
		}
	}
	return nil
}

func centsFromReal(value float64) domain.Cents {
	return domain.Cents(math.Round(value * 100))
}

func bpFromReal(value float64) domain.BasisPoints {
	return domain.BasisPoints(math.Round(value * 10000))
}
