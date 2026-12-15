package store

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"os"
	"slices"
	"time"

	"ledger/internal/domain"
)

const (
	legacyMarketplaceMigrationKey = "legacy_marketplace_migration"
	// migrationErrorLegacySnapshotUnmigratable marks a row whose payload could
	// not be fully migrated; LegacySnapshot keeps the raw value for audit.
	migrationErrorLegacySnapshotUnmigratable = "legacy_snapshot_unmigratable"
	// migrationErrorLegacyChannelUnresolved marks a legacy channel that no
	// marketplace could represent; the product degrades to a safe direct sale.
	migrationErrorLegacyChannelUnresolved = "legacy_channel_unresolved"
	// legacyMarketplaceSnapshotRepairKey gates the one-time repair of frozen
	// snapshots written with a phantom marketplace id 0.
	legacyMarketplaceSnapshotRepairKey = "legacy_marketplace_snapshot_repair"
)

type legacyTier struct {
	Threshold     domain.Cents `json:"threshold"`
	FixedFee      domain.Cents `json:"fixedFee"`
	SellerFreight domain.Cents `json:"sellerFreight"`
}

type legacyChannelSnapshot struct {
	ID                int64              `json:"id"`
	Name              string             `json:"name"`
	CommissionPercent domain.BasisPoints `json:"commissionPercent"`
	FixedFee          domain.Cents       `json:"fixedFee"`
	SellerFreight     domain.Cents       `json:"sellerFreight"`
	Tiers             []legacyTier       `json:"tiers"`
}

// migrateLegacyChannelsAndProducts converts the flat sales_channels model and
// every old product snapshot into marketplaces/rules, then drops the legacy table.
// It runs once after the marketplace schema exists.
func migrateLegacyChannelsAndProducts(db *sql.DB) error {
	var value string
	err := db.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, legacyMarketplaceMigrationKey).Scan(&value)
	if err == nil && value == "done" {
		return nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	legacyTable, err := legacySalesChannelsTableName(db)
	if err != nil {
		return err
	}
	if legacyTable != "" {
		if err := migrateLegacyChannels(db, legacyTable); err != nil {
			return err
		}
	}
	if err := migrateLegacyProductSnapshots(db); err != nil {
		return err
	}
	if legacyTable != "" {
		if _, err := db.Exec(`DROP TABLE IF EXISTS ` + legacyTable); err != nil {
			return err
		}
	}
	_, err = db.Exec(`
		INSERT INTO schema_meta (key, value) VALUES (?, 'done')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, legacyMarketplaceMigrationKey)
	return err
}

func tableExists(db *sql.DB, name string) (bool, error) {
	var count int
	if err := db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = ?`, name).Scan(&count); err != nil {
		return false, err
	}
	return count > 0, nil
}

func tableHasColumn(db *sql.DB, table, column string) (bool, error) {
	rows, err := db.Query(`PRAGMA table_info(` + table + `)`)
	if err != nil {
		return false, err
	}
	defer rows.Close()
	for rows.Next() {
		var cid int
		var name, typ string
		var notNull, pk int
		var defaultValue any
		if err := rows.Scan(&cid, &name, &typ, &notNull, &defaultValue, &pk); err != nil {
			return false, err
		}
		if name == column {
			return true, nil
		}
	}
	return false, rows.Err()
}

// legacySalesChannelsTableName identifies the old flat sales_channels schema.
// The new Orders feature creates a new table with the same name, so the legacy
// migration must only touch the table that still has commission_percent.
func legacySalesChannelsTableName(db *sql.DB) (string, error) {
	for _, table := range []string{"legacy_sales_channels", "sales_channels"} {
		exists, err := tableExists(db, table)
		if err != nil {
			return "", err
		}
		if !exists {
			continue
		}
		hasColumn, err := tableHasColumn(db, table, "commission_percent")
		if err != nil {
			return "", err
		}
		if hasColumn {
			return table, nil
		}
	}
	return "", nil
}

// preserveLegacySalesChannelsTable renames the legacy flat table before the
// schema migration creates the new sales_channels entity, so upgrades from
// databases older than 000011 do not collide with the new table name.
func preserveLegacySalesChannelsTable(path string) error {
	info, err := os.Stat(path)
	if errors.Is(err, os.ErrNotExist) || (err == nil && info.Size() == 0) {
		return nil
	}
	if err != nil {
		return err
	}
	db, err := sql.Open("sqlite", fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)", path))
	if err != nil {
		return err
	}
	defer db.Close()
	exists, err := tableExists(db, "sales_channels")
	if err != nil || !exists {
		return err
	}
	hasColumn, err := tableHasColumn(db, "sales_channels", "commission_percent")
	if err != nil || !hasColumn {
		return err
	}
	_, err = db.Exec(`ALTER TABLE sales_channels RENAME TO legacy_sales_channels`)
	return err
}

func migrateLegacyChannels(db *sql.DB, table string) error {
	rows, err := db.Query(`
		SELECT id, name, commission_percent, fixed_fee, seller_freight, tiers_json
		FROM ` + table + ` ORDER BY id`)
	if err != nil {
		return err
	}
	type legacyChannelRow struct {
		id         int64
		name       string
		commission domain.BasisPoints
		fixedFee   domain.Cents
		freight    domain.Cents
		tiersJSON  string
	}
	var channels []legacyChannelRow
	for rows.Next() {
		var row legacyChannelRow
		if err := rows.Scan(&row.id, &row.name, &row.commission, &row.fixedFee, &row.freight, &row.tiersJSON); err != nil {
			rows.Close()
			return err
		}
		channels = append(channels, row)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()

	for _, row := range channels {
		var exists int
		if err := db.QueryRow(`SELECT COUNT(*) FROM marketplaces WHERE legacy_channel_id = ?`, row.id).Scan(&exists); err != nil {
			return err
		}
		if exists > 0 {
			continue
		}
		tiers := []legacyTier{}
		if row.tiersJSON != "" {
			if err := json.Unmarshal([]byte(row.tiersJSON), &tiers); err != nil {
				return fmt.Errorf("faixas do canal legado %d: %w", row.id, err)
			}
		}
		channel := legacyChannelSnapshot{
			ID:                row.id,
			Name:              row.name,
			CommissionPercent: row.commission,
			FixedFee:          row.fixedFee,
			SellerFreight:     row.freight,
			Tiers:             tiers,
		}
		if isDefaultLegacyChannel(channel) {
			continue
		}
		slug := fmt.Sprintf("legacy-%d", row.id)
		res, err := db.Exec(`
			INSERT INTO marketplaces (slug, name, builtin, legacy_channel_id, notes, created_at)
			VALUES (?, ?, 0, ?, ?, ?)`,
			slug, row.name+" (legado)", row.id,
			"Migrado automaticamente do antigo cadastro de canais de venda.",
			time.Now().UTC().Format(time.RFC3339))
		if err != nil {
			return err
		}
		marketplaceID, err := res.LastInsertId()
		if err != nil {
			return err
		}
		version := domain.MarketplaceVersion{
			MarketplaceID: marketplaceID,
			Label:         "Legado",
			EffectiveFrom: time.Now().UTC().Format("2006-01-02"),
			Active:        true,
			Notes:         "Regras planas do canal antigo.",
			Inputs:        []domain.MarketplaceInputField{{Key: "quantity", Label: "Quantidade", Type: "int", Default: "1"}},
			Rules:         legacyRulesFromChannel(channel),
		}
		store := &Store{db: db}
		if err := store.SaveMarketplaceVersion(&version); err != nil {
			return fmt.Errorf("migrar canal legado %d: %w", row.id, err)
		}
	}
	return nil
}

func isDefaultLegacyChannel(channel legacyChannelSnapshot) bool {
	if len(channel.Tiers) != 0 {
		return false
	}
	switch channel.Name {
	case "Shopee":
		return channel.CommissionPercent == 1400 && channel.FixedFee == 400 && channel.SellerFreight == 0
	case "Mercado Livre":
		return channel.CommissionPercent == 1600 && channel.FixedFee == 0 && channel.SellerFreight == 0
	case "Elo7":
		return channel.CommissionPercent == 1200 && channel.FixedFee == 0 && channel.SellerFreight == 0
	}
	return false
}

func migrateLegacyProductSnapshots(db *sql.DB) error {
	rows, err := db.Query(`SELECT id, pricing_snapshot_json, created_at FROM products WHERE pricing_snapshot_json <> ''`)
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
		var raw, createdAt string
		if err := rows.Scan(&id, &raw, &createdAt); err != nil {
			rows.Close()
			return err
		}
		var old legacySnapshotWithChannel
		if err := json.Unmarshal([]byte(raw), &old); err != nil {
			// Runtime no longer knows the legacy channel shape, but the v2
			// fiscal payload may still be readable. Keep it and record the raw
			// row for audit instead of silently becoming a zeroed direct sale.
			var fallback domain.PricingSnapshot
			if fiscalErr := json.Unmarshal([]byte(raw), &fallback); fiscalErr != nil {
				fallback = domain.PricingSnapshot{}
			}
			fallback.SchemaVersion = domain.PricingSnapshotSchemaVersion
			fallback.MigrationError = migrationErrorLegacySnapshotUnmigratable
			fallback.LegacySnapshot = raw
			converted, marshalErr := json.Marshal(fallback)
			if marshalErr != nil {
				return marshalErr
			}
			updates = append(updates, update{id: id, raw: string(converted)})
			continue
		}
		pricing := old.PricingSnapshot
		if pricing.Marketplace != nil {
			pricing.SchemaVersion = domain.PricingSnapshotSchemaVersion
			converted, err := json.Marshal(pricing)
			if err != nil {
				return err
			}
			updates = append(updates, update{id: id, raw: string(converted)})
			continue
		}
		channel := old.Channel
		pricing.SchemaVersion = domain.PricingSnapshotSchemaVersion
		if channel.ID == 0 && channel.CommissionPercent == 0 &&
			channel.FixedFee == 0 && channel.SellerFreight == 0 && len(channel.Tiers) == 0 {
			pricing.Marketplace = nil
		} else {
			marketplaceID, versionID, name := legacyMarketplaceForChannel(db, channel.ID, channel.Name)
			if marketplaceID == 0 {
				// A non-nil snapshot may never carry id 0: the UI reads that as
				// "no marketplace". Keep the fiscal data and the raw audit and
				// degrade to a safe direct sale instead of a phantom marketplace.
				pricing.Marketplace = nil
				pricing.MigrationError = migrationErrorLegacyChannelUnresolved
				pricing.LegacySnapshot = raw
			} else {
				if name == "" {
					name = channel.Name
				}
				if name == "" {
					name = "Venda direta"
				}
				effective := createdAt
				if len(effective) > 10 {
					effective = effective[:10]
				}
				pricing.Marketplace = &domain.MarketplaceSnapshot{
					MarketplaceID:   marketplaceID,
					VersionID:       versionID,
					MarketplaceName: name,
					VersionLabel:    "Migrado",
					EffectiveFrom:   effective,
					Inputs:          domain.MarketplaceInputs{Quantity: 1},
					Fields:          []domain.MarketplaceInputField{{Key: "quantity", Label: "Quantidade", Type: "int", Default: "1"}},
					Rules:           legacyRulesFromChannel(channel),
				}
			}
		}
		converted, err := json.Marshal(pricing)
		if err != nil {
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
		if _, err := db.Exec(`UPDATE products SET pricing_snapshot_json = ? WHERE id = ?`, item.raw, item.id); err != nil {
			return err
		}
	}
	return nil
}

type legacySnapshotWithChannel struct {
	domain.PricingSnapshot
	Channel legacyChannelSnapshot `json:"channel"`
}

// legacyMarketplaceForChannel resolves the marketplace of a legacy channel.
// Non-default channels were copied with legacy_channel_id; default channels
// were skipped because the builtin seed already represents them, so fall back
// to the builtin marketplace by name.
func legacyMarketplaceForChannel(db *sql.DB, channelID int64, channelName string) (marketplaceID, versionID int64, name string) {
	if channelID != 0 {
		err := db.QueryRow(`
			SELECT m.id, COALESCE(v.id, 0), m.name
			FROM marketplaces m
			LEFT JOIN marketplace_versions v ON v.marketplace_id = m.id AND v.active = 1
			WHERE m.legacy_channel_id = ?`, channelID).
			Scan(&marketplaceID, &versionID, &name)
		if err == nil {
			return marketplaceID, versionID, name
		}
		if !errors.Is(err, sql.ErrNoRows) {
			return 0, 0, ""
		}
	}
	return builtinMarketplaceByName(db, channelName)
}

func builtinMarketplaceByName(db *sql.DB, name string) (marketplaceID, versionID int64, resolvedName string) {
	if name == "" {
		return 0, 0, ""
	}
	err := db.QueryRow(`
		SELECT m.id, COALESCE(v.id, 0), m.name
		FROM marketplaces m
		LEFT JOIN marketplace_versions v ON v.marketplace_id = m.id AND v.active = 1
		WHERE m.builtin = 1 AND m.name = ? COLLATE NOCASE`, name).
		Scan(&marketplaceID, &versionID, &resolvedName)
	if err != nil {
		return 0, 0, ""
	}
	return marketplaceID, versionID, resolvedName
}

// repairLegacyMarketplaceSnapshotIDs fixes frozen snapshots written by the
// first migration pass with MarketplaceID 0: the product form read that as "no
// marketplace" while the backend still applied their rules. Known builtin
// names get their identity back; an unresolvable snapshot becomes a safe direct
// sale with the raw payload kept for audit.
func repairLegacyMarketplaceSnapshotIDs(db *sql.DB) error {
	var value string
	err := db.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, legacyMarketplaceSnapshotRepairKey).Scan(&value)
	if err == nil && value == "done" {
		return nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	rows, err := db.Query(`SELECT id, pricing_snapshot_json FROM products WHERE pricing_snapshot_json <> ''`)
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
		var pricing domain.PricingSnapshot
		if err := json.Unmarshal([]byte(raw), &pricing); err != nil {
			continue
		}
		if pricing.Marketplace == nil || pricing.Marketplace.MarketplaceID != 0 {
			continue
		}
		marketplaceID, versionID, name := builtinMarketplaceByName(db, pricing.Marketplace.MarketplaceName)
		if marketplaceID == 0 {
			pricing.Marketplace = nil
			if pricing.MigrationError == "" {
				pricing.MigrationError = migrationErrorLegacyChannelUnresolved
			}
			if pricing.LegacySnapshot == "" {
				pricing.LegacySnapshot = raw
			}
		} else {
			pricing.Marketplace.MarketplaceID = marketplaceID
			pricing.Marketplace.VersionID = versionID
			if name != "" {
				pricing.Marketplace.MarketplaceName = name
			}
		}
		converted, err := json.Marshal(pricing)
		if err != nil {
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
		if _, err := db.Exec(`UPDATE products SET pricing_snapshot_json = ? WHERE id = ?`, item.raw, item.id); err != nil {
			return err
		}
	}
	_, err = db.Exec(`
		INSERT INTO schema_meta (key, value) VALUES (?, 'done')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, legacyMarketplaceSnapshotRepairKey)
	return err
}

// legacyRulesFromChannel converts the flat channel (including its tiers) into
// marketplace rules. Tiers replace both fixed fee and seller freight from their
// threshold onward, exactly like the old resolver.
func legacyRulesFromChannel(channel legacyChannelSnapshot) []domain.MarketplaceRule {
	rules := make([]domain.MarketplaceRule, 0, 4+len(channel.Tiers)*2)
	if channel.CommissionPercent != 0 {
		rules = append(rules, domain.MarketplaceRule{
			GroupKey: "commission_base", Kind: "commission", Calc: "percent",
			Label: "Comissão Base", Priority: 10, Enabled: true,
			RateBP: channel.CommissionPercent,
		})
	}

	tiers := append([]legacyTier(nil), channel.Tiers...)
	slices.SortStableFunc(tiers, func(a, b legacyTier) int { return cmp.Compare(a.Threshold, b.Threshold) })
	unique := tiers[:0]
	for _, tier := range tiers {
		if len(unique) > 0 && unique[len(unique)-1].Threshold == tier.Threshold {
			unique[len(unique)-1] = tier
			continue
		}
		unique = append(unique, tier)
	}
	tiers = unique

	if len(tiers) == 0 {
		if channel.FixedFee != 0 {
			rules = append(rules, legacyBand("fee_base", "fee", "fixed_per_unit", "Taxa Fixa Unitária", channel.FixedFee, 0, 0, true))
		}
		if channel.SellerFreight != 0 {
			rules = append(rules, legacyBand("shipping_base", "shipping", "fixed_per_order", "Frete do Vendedor", channel.SellerFreight, 0, 0, false))
		}
		return rules
	}

	first := tiers[0].Threshold
	if first > 0 {
		if channel.FixedFee != 0 {
			rules = append(rules, legacyBand("fee_base", "fee", "fixed_per_unit", "Taxa Fixa Unitária", channel.FixedFee, 0, first-1, true))
		}
		if channel.SellerFreight != 0 {
			rules = append(rules, legacyBand("shipping_base", "shipping", "fixed_per_order", "Frete do Vendedor", channel.SellerFreight, 0, first-1, false))
		}
	}
	for i, tier := range tiers {
		max := domain.Cents(0)
		if i+1 < len(tiers) {
			max = tiers[i+1].Threshold - 1
		}
		if tier.FixedFee != 0 {
			rules = append(rules, legacyBand("fee_base", "fee", "fixed_per_unit", "Taxa Fixa Unitária", tier.FixedFee, tier.Threshold, max, true))
		}
		if tier.SellerFreight != 0 {
			rules = append(rules, legacyBand("shipping_base", "shipping", "fixed_per_order", "Frete do Vendedor", tier.SellerFreight, tier.Threshold, max, false))
		}
	}
	return rules
}

func legacyBand(group, kind, calc, label string, amount, min, max domain.Cents, perUnit bool) domain.MarketplaceRule {
	return domain.MarketplaceRule{
		GroupKey: group, Kind: kind, Calc: calc, Label: label,
		Priority: 10, Enabled: true, AmountCents: amount,
		PriceMinCents: min, PriceMaxCents: max, PerUnit: perUnit,
	}
}
