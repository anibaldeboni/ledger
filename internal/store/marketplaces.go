package store

import (
	"cmp"
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"slices"
	"strconv"
	"strings"
	"time"

	"ledger/internal/domain"
)

// ListMarketplaces returns marketplaces with their version summaries.
func (s *Store) ListMarketplaces() ([]domain.Marketplace, error) {
	rows, err := s.db.Query(`SELECT id, slug, name, builtin, notes FROM marketplaces ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.Marketplace, 0)
	positions := make(map[int64]int)
	for rows.Next() {
		var m domain.Marketplace
		var builtin int
		if err := rows.Scan(&m.ID, &m.Slug, &m.Name, &builtin, &m.Notes); err != nil {
			return nil, err
		}
		m.Builtin = builtin != 0
		m.Versions = []domain.MarketplaceVersionSummary{}
		positions[m.ID] = len(out)
		out = append(out, m)
	}
	if err := rows.Err(); err != nil {
		return nil, err
	}

	vrows, err := s.db.Query(`
		SELECT id, marketplace_id, revision, label, effective_from, active
		FROM marketplace_versions ORDER BY marketplace_id, revision DESC`)
	if err != nil {
		return nil, err
	}
	defer vrows.Close()
	for vrows.Next() {
		var v domain.MarketplaceVersionSummary
		var active int
		if err := vrows.Scan(&v.ID, &v.MarketplaceID, &v.Revision, &v.Label, &v.EffectiveFrom, &active); err != nil {
			return nil, err
		}
		v.Active = active != 0
		if pos, ok := positions[v.MarketplaceID]; ok {
			out[pos].Versions = append(out[pos].Versions, v)
		}
	}
	return out, vrows.Err()
}

// GetMarketplaceVersion loads one version with rules and weight tables.
func (s *Store) GetMarketplaceVersion(id int64) (domain.MarketplaceVersion, error) {
	var v domain.MarketplaceVersion
	var active int
	var inputsJSON string
	err := s.db.QueryRow(`
		SELECT id, marketplace_id, revision, label, effective_from, active, notes, inputs_json
		FROM marketplace_versions WHERE id = ?`, id).
		Scan(&v.ID, &v.MarketplaceID, &v.Revision, &v.Label, &v.EffectiveFrom, &active, &v.Notes, &inputsJSON)
	if err != nil {
		return v, err
	}
	v.Active = active != 0
	v.Rules = []domain.MarketplaceRule{}
	v.WeightTables = []domain.MarketplaceWeightTable{}
	if inputsJSON != "" {
		if err := json.Unmarshal([]byte(inputsJSON), &v.Inputs); err != nil {
			return v, fmt.Errorf("inputs do marketplace: %w", err)
		}
	}

	rows, err := s.db.Query(`
		SELECT id, version_id, group_key, kind, calc, label, priority, enabled,
			rate_bp, amount_cents, weight_table_id, cap_bp, cap_base, target_group, per_unit,
			price_min_cents, price_max_cents, order_min_cents, order_max_cents,
			weight_min_g, weight_max_g, listing_type, category, exposure, shipping_mode,
			reputation, account_type, sale_status, min_orders_90d, campaign_only, freight_only, notes
		FROM marketplace_rules WHERE version_id = ? ORDER BY priority DESC, group_key, id`, id)
	if err != nil {
		return v, err
	}
	for rows.Next() {
		var r domain.MarketplaceRule
		var enabled, perUnit, campaign, freight int
		if err := rows.Scan(
			&r.ID, &r.VersionID, &r.GroupKey, &r.Kind, &r.Calc, &r.Label, &r.Priority, &enabled,
			&r.RateBP, &r.AmountCents, &r.WeightTableID, &r.CapBP, &r.CapBase, &r.TargetGroup, &perUnit,
			&r.PriceMinCents, &r.PriceMaxCents, &r.OrderMinCents, &r.OrderMaxCents,
			&r.WeightMinG, &r.WeightMaxG, &r.ListingType, &r.Category, &r.Exposure, &r.ShippingMode,
			&r.Reputation, &r.AccountType, &r.SaleStatus, &r.MinOrders90d, &campaign, &freight, &r.Notes,
		); err != nil {
			rows.Close()
			return v, err
		}
		r.Enabled = enabled != 0
		r.PerUnit = perUnit != 0
		r.CampaignOnly = campaign != 0
		r.FreightOnly = freight != 0
		v.Rules = append(v.Rules, r)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return v, err
	}
	rows.Close()

	trows, err := s.db.Query(`SELECT id, version_id, name FROM marketplace_weight_tables WHERE version_id = ? ORDER BY id`, id)
	if err != nil {
		return v, err
	}
	for trows.Next() {
		var table domain.MarketplaceWeightTable
		if err := trows.Scan(&table.ID, &table.VersionID, &table.Name); err != nil {
			trows.Close()
			return v, err
		}
		table.Rows = []domain.MarketplaceWeightRow{}
		v.WeightTables = append(v.WeightTables, table)
	}
	if err := trows.Err(); err != nil {
		trows.Close()
		return v, err
	}
	trows.Close()

	for i := range v.WeightTables {
		rrows, err := s.db.Query(`
			SELECT id, table_id, priority, weight_min_g, weight_max_g,
				price_min_cents, price_max_cents, reputation, amount_cents
			FROM marketplace_weight_rows WHERE table_id = ? ORDER BY priority DESC, id`, v.WeightTables[i].ID)
		if err != nil {
			return v, err
		}
		for rrows.Next() {
			var row domain.MarketplaceWeightRow
			if err := rrows.Scan(&row.ID, &row.TableID, &row.Priority, &row.WeightMinG, &row.WeightMaxG,
				&row.PriceMinCents, &row.PriceMaxCents, &row.Reputation, &row.AmountCents); err != nil {
				rrows.Close()
				return v, err
			}
			v.WeightTables[i].Rows = append(v.WeightTables[i].Rows, row)
		}
		if err := rrows.Err(); err != nil {
			rrows.Close()
			return v, err
		}
		rrows.Close()
	}
	return v, nil
}

// SaveMarketplaceVersion inserts or replaces a version's rules and tables.
func (s *Store) SaveMarketplaceVersion(v *domain.MarketplaceVersion) error {
	v.Label = strings.TrimSpace(v.Label)
	if v.Label == "" {
		return errors.New("Informe o nome da versão.")
	}
	if err := validateMarketplaceVersion(*v); err != nil {
		return err
	}
	inputsJSON, err := json.Marshal(v.Inputs)
	if err != nil {
		return err
	}
	if v.Inputs == nil {
		inputsJSON = []byte("[]")
	}

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if v.ID == 0 {
		var revision int
		if err := tx.QueryRow(`SELECT COALESCE(MAX(revision), 0) + 1 FROM marketplace_versions WHERE marketplace_id = ?`, v.MarketplaceID).Scan(&revision); err != nil {
			return err
		}
		v.Revision = revision
		res, err := tx.Exec(`
			INSERT INTO marketplace_versions (marketplace_id, revision, label, effective_from, active, notes, inputs_json)
			VALUES (?, ?, ?, ?, 0, ?, ?)`,
			v.MarketplaceID, v.Revision, v.Label, v.EffectiveFrom, v.Notes, string(inputsJSON))
		if err != nil {
			return err
		}
		v.ID, err = res.LastInsertId()
		if err != nil {
			return err
		}
	} else {
		res, err := tx.Exec(`
			UPDATE marketplace_versions SET label = ?, effective_from = ?, notes = ?, inputs_json = ?
			WHERE id = ?`, v.Label, v.EffectiveFrom, v.Notes, string(inputsJSON), v.ID)
		if err != nil {
			return err
		}
		affected, err := res.RowsAffected()
		if err != nil {
			return err
		}
		if affected == 0 {
			return sql.ErrNoRows
		}
	}

	if v.Active {
		if _, err := tx.Exec(`UPDATE marketplace_versions SET active = 0 WHERE marketplace_id = ? AND id <> ?`, v.MarketplaceID, v.ID); err != nil {
			return err
		}
		if _, err := tx.Exec(`UPDATE marketplace_versions SET active = 1 WHERE id = ?`, v.ID); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(`DELETE FROM marketplace_rules WHERE version_id = ?`, v.ID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM marketplace_weight_tables WHERE version_id = ?`, v.ID); err != nil {
		return err
	}

	tableMap := make(map[int64]int64)
	newTableIDs := make([]int64, 0, len(v.WeightTables))
	for i := range v.WeightTables {
		table := &v.WeightTables[i]
		res, err := tx.Exec(`INSERT INTO marketplace_weight_tables (version_id, name) VALUES (?, ?)`, v.ID, table.Name)
		if err != nil {
			return err
		}
		newID, err := res.LastInsertId()
		if err != nil {
			return err
		}
		if table.ID != 0 {
			tableMap[table.ID] = newID
		}
		newTableIDs = append(newTableIDs, newID)
		table.ID = newID
		table.VersionID = v.ID
		for j := range table.Rows {
			row := &table.Rows[j]
			res, err := tx.Exec(`
				INSERT INTO marketplace_weight_rows (table_id, priority, weight_min_g, weight_max_g, price_min_cents, price_max_cents, reputation, amount_cents)
				VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				newID, row.Priority, row.WeightMinG, row.WeightMaxG, row.PriceMinCents, row.PriceMaxCents, row.Reputation, row.AmountCents)
			if err != nil {
				return err
			}
			row.ID, err = res.LastInsertId()
			if err != nil {
				return err
			}
			row.TableID = newID
		}
	}

	for i := range v.Rules {
		rule := &v.Rules[i]
		tableID := int64(0)
		if mapped, ok := tableMap[rule.WeightTableID]; ok {
			tableID = mapped
		} else if rule.WeightTableID > 0 && rule.WeightTableID <= int64(len(newTableIDs)) {
			tableID = newTableIDs[rule.WeightTableID-1]
		} else if len(newTableIDs) == 1 {
			tableID = newTableIDs[0]
		}
		res, err := tx.Exec(`
			INSERT INTO marketplace_rules (
				version_id, group_key, kind, calc, label, priority, enabled,
				rate_bp, amount_cents, weight_table_id, cap_bp, cap_base, target_group, per_unit,
				price_min_cents, price_max_cents, order_min_cents, order_max_cents,
				weight_min_g, weight_max_g, listing_type, category, exposure, shipping_mode,
				reputation, account_type, sale_status, min_orders_90d, campaign_only, freight_only, notes
			) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
			v.ID, rule.GroupKey, rule.Kind, rule.Calc, rule.Label, rule.Priority, boolInt(rule.Enabled),
			rule.RateBP, rule.AmountCents, tableID, rule.CapBP, rule.CapBase, rule.TargetGroup, boolInt(rule.PerUnit),
			rule.PriceMinCents, rule.PriceMaxCents, rule.OrderMinCents, rule.OrderMaxCents,
			rule.WeightMinG, rule.WeightMaxG, rule.ListingType, rule.Category, rule.Exposure, rule.ShippingMode,
			rule.Reputation, rule.AccountType, rule.SaleStatus, rule.MinOrders90d, boolInt(rule.CampaignOnly), boolInt(rule.FreightOnly), rule.Notes)
		if err != nil {
			return err
		}
		rule.ID, err = res.LastInsertId()
		if err != nil {
			return err
		}
		rule.VersionID = v.ID
		rule.WeightTableID = tableID
	}
	return tx.Commit()
}

func validateMarketplaceVersion(v domain.MarketplaceVersion) error {
	for i := range v.Rules {
		rule := v.Rules[i]
		if rule.GroupKey == "" || rule.Calc == "" {
			return errors.New("Toda regra precisa de grupo e cálculo.")
		}
		if rule.Calc == "fee_percent" {
			if rule.RateBP < -10000 || rule.RateBP > 10000 {
				return fmt.Errorf("O ajuste da regra %q deve ficar entre -100%% e 100%%.", rule.Label)
			}
		} else if rule.RateBP < 0 || rule.RateBP > 10000 {
			return fmt.Errorf("A alíquota da regra %q deve ficar entre 0%% e 100%%.", rule.Label)
		}
		if rule.AmountCents < 0 {
			return fmt.Errorf("O valor da regra %q não pode ser negativo.", rule.Label)
		}
		if rule.PriceMaxCents > 0 && rule.PriceMinCents > rule.PriceMaxCents {
			return fmt.Errorf("A faixa de preço da regra %q está invertida.", rule.Label)
		}
		if rule.WeightMaxG > 0 && rule.WeightMinG > rule.WeightMaxG {
			return fmt.Errorf("A faixa de peso da regra %q está invertida.", rule.Label)
		}
	}
	for i := 0; i < len(v.Rules); i++ {
		for j := i + 1; j < len(v.Rules); j++ {
			a, b := v.Rules[i], v.Rules[j]
			if !a.Enabled || !b.Enabled {
				continue
			}
			if a.GroupKey != b.GroupKey || a.Calc == "fee_cap" || a.Calc == "fee_percent" || b.Calc == "fee_cap" || b.Calc == "fee_percent" {
				continue
			}
			if ruleSignature(a) != ruleSignature(b) {
				continue
			}
			if bandsOverlap(int64(a.PriceMinCents), int64(a.PriceMaxCents), int64(b.PriceMinCents), int64(b.PriceMaxCents)) {
				return fmt.Errorf("As faixas de preço das regras %q e %q se sobrepõem.", a.Label, b.Label)
			}
		}
	}
	for _, table := range v.WeightTables {
		for i := 0; i < len(table.Rows); i++ {
			for j := i + 1; j < len(table.Rows); j++ {
				a, b := table.Rows[i], table.Rows[j]
				if !strings.EqualFold(a.Reputation, b.Reputation) {
					continue
				}
				if bandsOverlap(int64(a.PriceMinCents), int64(a.PriceMaxCents), int64(b.PriceMinCents), int64(b.PriceMaxCents)) &&
					bandsOverlap(a.WeightMinG, a.WeightMaxG, b.WeightMinG, b.WeightMaxG) {
					return fmt.Errorf("As faixas da tabela de peso %q se sobrepõem.", table.Name)
				}
			}
		}
	}
	return nil
}

func ruleSignature(r domain.MarketplaceRule) string {
	return strings.Join([]string{
		r.ListingType, r.Category, r.Exposure, r.ShippingMode, r.Reputation,
		r.AccountType, r.SaleStatus, fmt.Sprint(r.MinOrders90d),
		fmt.Sprint(r.CampaignOnly), fmt.Sprint(r.FreightOnly),
	}, "|")
}

func bandsOverlap(aMin, aMax, bMin, bMax int64) bool {
	if aMax == 0 {
		aMax = 1 << 62
	}
	if bMax == 0 {
		bMax = 1 << 62
	}
	return aMin <= bMax && bMin <= aMax
}

// ActivateMarketplaceVersion makes one version active and deactivates siblings.
func (s *Store) ActivateMarketplaceVersion(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var marketplaceID int64
	if err := tx.QueryRow(`SELECT marketplace_id FROM marketplace_versions WHERE id = ?`, id).Scan(&marketplaceID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE marketplace_versions SET active = 0 WHERE marketplace_id = ?`, marketplaceID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE marketplace_versions SET active = 1 WHERE id = ?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// DuplicateMarketplaceVersion creates a new inactive revision from an existing one.
func (s *Store) DuplicateMarketplaceVersion(id int64, label string) (domain.MarketplaceVersion, error) {
	version, err := s.GetMarketplaceVersion(id)
	if err != nil {
		return domain.MarketplaceVersion{}, err
	}
	version.ID = 0
	version.Active = false
	version.Label = label
	version.EffectiveFrom = time.Now().UTC().Format("2006-01-02")
	for i := range version.Rules {
		version.Rules[i].ID = 0
		version.Rules[i].VersionID = 0
	}
	for i := range version.WeightTables {
		version.WeightTables[i].ID = 0
		version.WeightTables[i].VersionID = 0
		for j := range version.WeightTables[i].Rows {
			version.WeightTables[i].Rows[j].ID = 0
			version.WeightTables[i].Rows[j].TableID = 0
		}
	}
	if err := s.SaveMarketplaceVersion(&version); err != nil {
		return domain.MarketplaceVersion{}, err
	}
	return version, nil
}

// CreateMarketplace creates an empty custom marketplace.
func (s *Store) CreateMarketplace(name string) (domain.Marketplace, error) {
	name = strings.TrimSpace(name)
	if name == "" {
		return domain.Marketplace{}, errors.New("Informe o nome do marketplace.")
	}
	base := slugify(name)
	slug := base
	for i := 2; ; i++ {
		var exists int
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM marketplaces WHERE slug = ?`, slug).Scan(&exists); err != nil {
			return domain.Marketplace{}, err
		}
		if exists == 0 {
			break
		}
		slug = fmt.Sprintf("%s-%d", base, i)
	}
	res, err := s.db.Exec(`INSERT INTO marketplaces (slug, name, builtin, notes, created_at) VALUES (?, ?, 0, '', ?)`,
		slug, name, time.Now().UTC().Format(time.RFC3339))
	if err != nil {
		return domain.Marketplace{}, err
	}
	id, err := res.LastInsertId()
	if err != nil {
		return domain.Marketplace{}, err
	}
	return domain.Marketplace{ID: id, Slug: slug, Name: name}, nil
}

// DeleteMarketplaceVersion removes a non-active version.
func (s *Store) DeleteMarketplaceVersion(id int64) error {
	var active int
	if err := s.db.QueryRow(`SELECT active FROM marketplace_versions WHERE id = ?`, id).Scan(&active); err != nil {
		return err
	}
	if active != 0 {
		return errors.New("Não é possível excluir a versão ativa; ative outra versão primeiro.")
	}
	res, err := s.db.Exec(`DELETE FROM marketplace_versions WHERE id = ?`, id)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}

const ErrMarketplaceInUse = "Não é possível excluir este marketplace porque ele está vinculado a um pedido."

// DeleteMarketplace removes a custom marketplace not referenced by any order.
func (s *Store) DeleteMarketplace(id int64) error {
	var builtin int
	if err := s.db.QueryRow(`SELECT builtin FROM marketplaces WHERE id = ?`, id).Scan(&builtin); err != nil {
		return err
	}
	if builtin != 0 {
		return errors.New("Marketplaces de fábrica não podem ser excluídos; use restaurar padrões.")
	}
	var used int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM orders WHERE marketplace_id = ?`, id).Scan(&used); err != nil {
		return err
	}
	if used > 0 {
		return errors.New(ErrMarketplaceInUse)
	}
	_, err := s.db.Exec(`DELETE FROM marketplaces WHERE id = ?`, id)
	return err
}

// ExportMarketplaceVersion returns one version as JSON.
func (s *Store) ExportMarketplaceVersion(id int64) (string, error) {
	version, err := s.GetMarketplaceVersion(id)
	if err != nil {
		return "", err
	}
	raw, err := json.MarshalIndent(version, "", "  ")
	if err != nil {
		return "", err
	}
	return string(raw), nil
}

// ImportMarketplaceVersion creates an inactive version from JSON.
func (s *Store) ImportMarketplaceVersion(marketplaceID int64, raw string) (domain.MarketplaceVersion, error) {
	var version domain.MarketplaceVersion
	if err := json.Unmarshal([]byte(raw), &version); err != nil {
		return domain.MarketplaceVersion{}, fmt.Errorf("JSON do marketplace: %w", err)
	}
	version.ID = 0
	version.MarketplaceID = marketplaceID
	version.Active = false
	if version.Label == "" {
		version.Label = "Importada"
	}
	for i := range version.Rules {
		version.Rules[i].ID = 0
		version.Rules[i].VersionID = 0
	}
	for i := range version.WeightTables {
		version.WeightTables[i].ID = 0
		version.WeightTables[i].VersionID = 0
		for j := range version.WeightTables[i].Rows {
			version.WeightTables[i].Rows[j].ID = 0
			version.WeightTables[i].Rows[j].TableID = 0
		}
	}
	if err := s.SaveMarketplaceVersion(&version); err != nil {
		return domain.MarketplaceVersion{}, err
	}
	return version, nil
}

func slugify(name string) string {
	var b strings.Builder
	lastDash := false
	for _, r := range strings.ToLower(name) {
		ok := (r >= 'a' && r <= 'z') || (r >= '0' && r <= '9')
		if ok {
			b.WriteRune(r)
			lastDash = false
		} else if !lastDash {
			b.WriteByte('-')
			lastDash = true
		}
	}
	slug := strings.Trim(b.String(), "-")
	if slug == "" {
		slug = "marketplace"
	}
	return slug
}

// sortedRules is a small helper used by seed and tests.
func sortedRules(rules []domain.MarketplaceRule) []domain.MarketplaceRule {
	out := append([]domain.MarketplaceRule(nil), rules...)
	slices.SortStableFunc(out, func(a, b domain.MarketplaceRule) int { return cmp.Compare(b.Priority, a.Priority) })
	return out
}

// GetActiveMarketplaceSnapshot returns the active version with its default
// inputs and frozen rules/weight tables.
func (s *Store) GetActiveMarketplaceSnapshot(marketplaceID int64) (domain.MarketplaceSnapshot, error) {
	marketplaces, err := s.ListMarketplaces()
	if err != nil {
		return domain.MarketplaceSnapshot{}, err
	}
	for _, marketplace := range marketplaces {
		if marketplace.ID != marketplaceID {
			continue
		}
		for _, summary := range marketplace.Versions {
			if !summary.Active {
				continue
			}
			version, err := s.GetMarketplaceVersion(summary.ID)
			if err != nil {
				return domain.MarketplaceSnapshot{}, err
			}
			return domain.MarketplaceSnapshot{
				MarketplaceID:   marketplace.ID,
				VersionID:       version.ID,
				MarketplaceName: marketplace.Name,
				VersionLabel:    version.Label,
				EffectiveFrom:   version.EffectiveFrom,
				Inputs:          repositoryDefaultInputs(version.Inputs),
				Fields:          version.Inputs,
				Rules:           version.Rules,
				WeightTables:    version.WeightTables,
			}, nil
		}
	}
	return domain.MarketplaceSnapshot{}, fmt.Errorf("marketplace %d não encontrado ou sem versão ativa", marketplaceID)
}

func repositoryDefaultInputs(fields []domain.MarketplaceInputField) domain.MarketplaceInputs {
	inputs := domain.MarketplaceInputs{Quantity: 1}
	for _, field := range fields {
		switch field.Key {
		case "listingType":
			inputs.ListingType = field.Default
		case "category":
			inputs.Category = field.Default
		case "shippingMode":
			inputs.ShippingMode = field.Default
		case "exposure":
			inputs.Exposure = field.Default
		case "reputation":
			inputs.Reputation = field.Default
		case "accountType":
			inputs.AccountType = field.Default
		case "saleStatus":
			inputs.SaleStatus = field.Default
		case "quantity":
			inputs.Quantity = intFromText(field.Default)
		case "ordersLast90d":
			inputs.OrdersLast90d = intFromText(field.Default)
		case "campaignActive":
			inputs.CampaignActive = field.Default == "true"
		case "freightEligible":
			inputs.FreightEligible = field.Default == "true"
		case "weightG":
			inputs.WeightG = int64FromText(field.Default)
		case "heightMm":
			inputs.HeightMM = int64FromText(field.Default)
		case "widthMm":
			inputs.WidthMM = int64FromText(field.Default)
		case "lengthMm":
			inputs.LengthMM = int64FromText(field.Default)
		}
	}
	if inputs.Quantity <= 0 {
		inputs.Quantity = 1
	}
	return inputs
}

func intFromText(raw string) int {
	value, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil {
		return 0
	}
	return value
}

func int64FromText(raw string) int64 {
	value, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil {
		return 0
	}
	return value
}
