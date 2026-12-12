package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"ledger/internal/domain"
)

// ListQuotes devolve os orçamentos (mais recentes primeiro), sem os filamentos:
// as cores são carregadas só para a página visível por ListQuoteFilaments.
func (s *Store) ListQuotes() ([]domain.QuoteSummary, error) {
	rows, err := s.db.Query(`
		SELECT id, name, final_price, margin_percent, updated_at
		FROM quotes
		ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.QuoteSummary, 0)
	for rows.Next() {
		var q domain.QuoteSummary
		if err := rows.Scan(&q.ID, &q.Name, &q.FinalPrice, &q.MarginPercent, &q.UpdatedAt); err != nil {
			return nil, err
		}
		out = append(out, q)
	}
	return out, rows.Err()
}

// ListQuoteFilaments devolve, para os orçamentos pedidos, as cores distintas
// usadas em cada um, na ordem do primeiro plate que usa cada filamento.
func (s *Store) ListQuoteFilaments(quoteIDs []int64) ([]domain.QuoteFilaments, error) {
	if len(quoteIDs) == 0 {
		return []domain.QuoteFilaments{}, nil
	}
	placeholders := make([]string, len(quoteIDs))
	args := make([]any, len(quoteIDs))
	for i, id := range quoteIDs {
		placeholders[i] = "?"
		args[i] = id
	}
	rows, err := s.db.Query(fmt.Sprintf(`
		SELECT qf.quote_id, f.id, f.name, f.color
		FROM quote_filaments qf
		JOIN filaments f ON f.id = qf.filament_id
		WHERE qf.quote_id IN (%s)
		ORDER BY qf.quote_id, qf.id`, strings.Join(placeholders, ",")), args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.QuoteFilaments, 0)
	seen := make(map[int64]map[int64]bool)
	for rows.Next() {
		var quoteID int64
		var color domain.QuoteFilamentColor
		if err := rows.Scan(&quoteID, &color.ID, &color.Name, &color.Color); err != nil {
			return nil, err
		}
		if seen[quoteID] == nil {
			seen[quoteID] = make(map[int64]bool)
			out = append(out, domain.QuoteFilaments{QuoteID: quoteID, Filaments: []domain.QuoteFilamentColor{}})
		}
		if seen[quoteID][color.ID] {
			continue
		}
		seen[quoteID][color.ID] = true
		last := &out[len(out)-1]
		last.Filaments = append(last.Filaments, color)
	}
	return out, rows.Err()
}

// ListQuoteOptions returns the minimal quote references used by selectors.
func (s *Store) ListQuoteOptions() ([]domain.QuoteOption, error) {
	rows, err := s.db.Query(`SELECT id, name FROM quotes ORDER BY updated_at DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	options := make([]domain.QuoteOption, 0)
	for rows.Next() {
		var option domain.QuoteOption
		if err := rows.Scan(&option.ID, &option.Name); err != nil {
			return nil, err
		}
		options = append(options, option)
	}
	return options, rows.Err()
}

// GetQuote carrega um orçamento com seus filamentos e custos fixos.
func (s *Store) GetQuote(id int64) (domain.Quote, error) {
	var q domain.Quote
	var pricingJSON string
	err := s.db.QueryRow(`SELECT id, name, printer_id, tariff_id, margin_percent, final_price, pricing_snapshot_json, created_at, updated_at FROM quotes WHERE id=?`, id).
		Scan(&q.ID, &q.Name, &q.PrinterID, &q.TariffID, &q.MarginPercent, &q.FinalPrice, &pricingJSON, &q.CreatedAt, &q.UpdatedAt)
	if err != nil {
		return q, err
	}
	if pricingJSON != "" {
		if err := json.Unmarshal([]byte(pricingJSON), &q.Pricing); err != nil {
			return q, fmt.Errorf("snapshot de preço do orçamento: %w", err)
		}
	}

	rows, err := s.db.Query(`SELECT filament_id, print_time_hours, weight_g FROM quote_filaments WHERE quote_id=? ORDER BY id`, id)
	if err != nil {
		return q, err
	}
	for rows.Next() {
		var qf domain.QuoteFilament
		if err := rows.Scan(&qf.FilamentID, &qf.PrintTimeHours, &qf.WeightG); err != nil {
			rows.Close()
			return q, err
		}
		q.Filaments = append(q.Filaments, qf)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return q, err
	}

	rows, err = s.db.Query(`SELECT category_id, value FROM quote_fixed_costs WHERE quote_id=? ORDER BY id`, id)
	if err != nil {
		return q, err
	}
	for rows.Next() {
		var fc domain.QuoteFixedCost
		if err := rows.Scan(&fc.CategoryID, &fc.Value); err != nil {
			rows.Close()
			return q, err
		}
		q.FixedCosts = append(q.FixedCosts, fc)
	}
	rows.Close()
	return q, rows.Err()
}

// SaveQuote inserts or updates a quote, deriving its price from margin unless one is supplied.
func (s *Store) SaveQuote(q *domain.Quote) error {
	costs, err := s.CalculateQuote(q)
	if err != nil {
		return err
	}
	if costs.Selected.Error != "" {
		return errors.New(costs.Selected.Error)
	}
	if q.FinalPrice > 0 {
		q.MarginPercent = costs.Selected.MarginPercent
	} else {
		q.FinalPrice = costs.Selected.FinalPrice
	}
	q.Pricing.SchemaVersion = 2
	pricingJSON, err := json.Marshal(q.Pricing)
	if err != nil {
		return err
	}
	now := time.Now().UTC().Format(time.RFC3339)

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if q.ID == 0 {
		q.CreatedAt = now
		res, err := tx.Exec(`INSERT INTO quotes (name, printer_id, tariff_id, margin_percent, final_price, pricing_snapshot_json, created_at, updated_at) VALUES (?,?,?,?,?,?,?,?)`,
			q.Name, q.PrinterID, q.TariffID, q.MarginPercent, q.FinalPrice, string(pricingJSON), q.CreatedAt, now)
		if err != nil {
			return err
		}
		q.ID, _ = res.LastInsertId()
	} else {
		if _, err := tx.Exec(`UPDATE quotes SET name=?, printer_id=?, tariff_id=?, margin_percent=?, final_price=?, pricing_snapshot_json=?, updated_at=? WHERE id=?`,
			q.Name, q.PrinterID, q.TariffID, q.MarginPercent, q.FinalPrice, string(pricingJSON), now, q.ID); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(`DELETE FROM quote_filaments WHERE quote_id=?`, q.ID); err != nil {
		return err
	}
	filamentInsert, err := tx.Prepare(`INSERT INTO quote_filaments (quote_id, filament_id, print_time_hours, weight_g) VALUES (?,?,?,?)`)
	if err != nil {
		return err
	}
	defer filamentInsert.Close()
	for _, qf := range q.Filaments {
		if _, err := filamentInsert.Exec(q.ID, qf.FilamentID, qf.PrintTimeHours, qf.WeightG); err != nil {
			return err
		}
	}

	if _, err := tx.Exec(`DELETE FROM quote_fixed_costs WHERE quote_id=?`, q.ID); err != nil {
		return err
	}
	costInsert, err := tx.Prepare(`INSERT INTO quote_fixed_costs (quote_id, category_id, value) VALUES (?,?,?)`)
	if err != nil {
		return err
	}
	defer costInsert.Close()
	for _, fc := range q.FixedCosts {
		if _, err := costInsert.Exec(q.ID, fc.CategoryID, fc.Value); err != nil {
			return err
		}
	}

	q.UpdatedAt = now
	return tx.Commit()
}

func (s *Store) DeleteQuote(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var linked bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM production_tickets WHERE quote_id = ?)`, id).Scan(&linked); err != nil {
		return err
	}
	if linked {
		return ErrProductionQuoteLinked
	}
	res, err := tx.Exec(`DELETE FROM quotes WHERE id=?`, id)
	if err != nil {
		return err
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		return sql.ErrNoRows
	}
	return tx.Commit()
}

// CalculateQuote monta o CalcInput de um orçamento a partir dos cadastros e
// aplica as regras de cálculo.
func (s *Store) CalculateQuote(q *domain.Quote) (domain.Costs, error) {
	var p domain.Printer
	if err := s.db.QueryRow(`SELECT id, name, purchase_price, resale_price, lifespan_hours, power_watts, maintenance_per_hour FROM printers WHERE id=?`, q.PrinterID).
		Scan(&p.ID, &p.Name, &p.PurchasePrice, &p.ResalePrice, &p.LifespanHours, &p.PowerWatts, &p.MaintenancePerHour); err != nil {
		return domain.Costs{}, fmt.Errorf("impressora do orçamento: %w", err)
	}

	var t domain.Tariff
	if err := s.db.QueryRow(`SELECT id, name, kwh_price FROM tariffs WHERE id=?`, q.TariffID).
		Scan(&t.ID, &t.Name, &t.KwhPrice); err != nil {
		return domain.Costs{}, fmt.Errorf("bandeira tarifária do orçamento: %w", err)
	}

	in := domain.CalcInput{
		PrinterPowerW:      p.PowerWatts,
		PrinterPurchase:    p.PurchasePrice,
		PrinterResale:      p.ResalePrice,
		LifespanHours:      p.LifespanHours,
		MaintenancePerHour: p.MaintenancePerHour,
		KwhPrice:           t.KwhPrice,
		MarginPercent:      q.MarginPercent,
		FinalPrice:         q.FinalPrice,
		Pricing:            q.Pricing,
	}

	filamentIDs := make([]any, 0, len(q.Filaments))
	filamentPlaceholders := make([]string, 0, len(q.Filaments))
	seenFilaments := make(map[int64]bool, len(q.Filaments))
	for _, qf := range q.Filaments {
		if seenFilaments[qf.FilamentID] {
			continue
		}
		seenFilaments[qf.FilamentID] = true
		filamentIDs = append(filamentIDs, qf.FilamentID)
		filamentPlaceholders = append(filamentPlaceholders, "?")
	}
	prices := make(map[int64]domain.Cents, len(filamentIDs))
	if len(filamentIDs) > 0 {
		rows, err := s.db.Query(`SELECT id, price_per_kg FROM filaments WHERE id IN (`+strings.Join(filamentPlaceholders, ",")+`)`, filamentIDs...)
		if err != nil {
			return domain.Costs{}, err
		}
		for rows.Next() {
			var id int64
			var price domain.Cents
			if err := rows.Scan(&id, &price); err != nil {
				rows.Close()
				return domain.Costs{}, err
			}
			prices[id] = price
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return domain.Costs{}, err
		}
	}
	for _, qf := range q.Filaments {
		pricePerKg, ok := prices[qf.FilamentID]
		if !ok {
			return domain.Costs{}, fmt.Errorf("filamento %d do orçamento: %w", qf.FilamentID, sql.ErrNoRows)
		}
		in.Filaments = append(in.Filaments, domain.FilamentUsage{
			PricePerKg: pricePerKg,
			WeightG:    qf.WeightG,
			TimeHours:  qf.PrintTimeHours,
		})
	}

	categoryIDs := make([]any, 0, len(q.FixedCosts))
	categoryPlaceholders := make([]string, 0, len(q.FixedCosts))
	seenCategories := make(map[int64]bool, len(q.FixedCosts))
	for _, fc := range q.FixedCosts {
		if seenCategories[fc.CategoryID] {
			continue
		}
		seenCategories[fc.CategoryID] = true
		categoryIDs = append(categoryIDs, fc.CategoryID)
		categoryPlaceholders = append(categoryPlaceholders, "?")
	}
	names := make(map[int64]string, len(categoryIDs))
	if len(categoryIDs) > 0 {
		rows, err := s.db.Query(`SELECT id, name FROM cost_categories WHERE id IN (`+strings.Join(categoryPlaceholders, ",")+`)`, categoryIDs...)
		if err != nil {
			return domain.Costs{}, err
		}
		for rows.Next() {
			var id int64
			var name string
			if err := rows.Scan(&id, &name); err != nil {
				rows.Close()
				return domain.Costs{}, err
			}
			names[id] = name
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return domain.Costs{}, err
		}
	}
	for _, fc := range q.FixedCosts {
		name, ok := names[fc.CategoryID]
		if !ok {
			return domain.Costs{}, fmt.Errorf("categoria de custo %d do orçamento: %w", fc.CategoryID, sql.ErrNoRows)
		}
		in.FixedCosts = append(in.FixedCosts, domain.FixedCost{CategoryName: name, Value: fc.Value})
	}

	channels, err := s.ListSalesChannels()
	if err != nil {
		return domain.Costs{}, err
	}
	in.AvailableChannels = make([]domain.ChannelSnapshot, 0, len(channels)+1)
	for _, channel := range channels {
		snapshot := channel.Snapshot()
		if q.Pricing.Channel.ID != 0 && snapshot.ID == q.Pricing.Channel.ID {
			// O canal selecionado usa o snapshot do orçamento; os demais usam a
			// configuração atual para a comparação.
			snapshot = q.Pricing.Channel
		}
		in.AvailableChannels = append(in.AvailableChannels, snapshot)
	}
	direct := domain.DirectChannel()
	if q.Pricing.Channel.ID == 0 {
		direct = q.Pricing.Channel
	}
	in.AvailableChannels = append(in.AvailableChannels, direct)

	return domain.Calculate(in), nil
}
