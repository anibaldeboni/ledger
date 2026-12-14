package store

import (
	"database/sql"
	"errors"

	"ledger/internal/domain"
)

// GetFiscalProfile devolve o perfil fiscal global (zero se nunca configurado).
func (s *Store) GetFiscalProfile() (domain.FiscalProfile, error) {
	var p domain.FiscalProfile
	var regime string
	var hybrid int
	err := s.db.QueryRow(`
		SELECT regime, das_monthly_mei, productive_hours_month, hybrid_enabled,
		       cbs_rate, ibs_rate, reduced_das_rate, input_credit_percent, default_fiscal_rate_id
		FROM fiscal_profile WHERE id = 1`).
		Scan(&regime, &p.DasMonthlyMEI, &p.ProductiveHoursMonth, &hybrid,
			&p.CBSRate, &p.IBSRate, &p.ReducedDasRate, &p.InputCreditPercent, &p.DefaultFiscalRateID)
	if errors.Is(err, sql.ErrNoRows) {
		return domain.FiscalProfile{}, nil
	}
	if err != nil {
		return p, err
	}
	p.Regime = domain.TaxRegime(regime)
	p.HybridEnabled = hybrid != 0
	return p, nil
}

func boolInt(value bool) int {
	if value {
		return 1
	}
	return 0
}

// SaveFiscalProfile grava o perfil fiscal global (singleton id = 1).
func (s *Store) SaveFiscalProfile(p *domain.FiscalProfile) error {
	_, err := s.db.Exec(`
		INSERT INTO fiscal_profile (
			id, regime, das_monthly_mei, productive_hours_month, hybrid_enabled,
			cbs_rate, ibs_rate, reduced_das_rate, input_credit_percent, default_fiscal_rate_id
		) VALUES (1,?,?,?,?,?,?,?,?,?)
		ON CONFLICT(id) DO UPDATE SET
			regime = excluded.regime,
			das_monthly_mei = excluded.das_monthly_mei,
			productive_hours_month = excluded.productive_hours_month,
			hybrid_enabled = excluded.hybrid_enabled,
			cbs_rate = excluded.cbs_rate,
			ibs_rate = excluded.ibs_rate,
			reduced_das_rate = excluded.reduced_das_rate,
			input_credit_percent = excluded.input_credit_percent,
			default_fiscal_rate_id = excluded.default_fiscal_rate_id`,
		string(p.Regime), p.DasMonthlyMEI, p.ProductiveHoursMonth, boolInt(p.HybridEnabled),
		p.CBSRate, p.IBSRate, p.ReducedDasRate, p.InputCreditPercent, p.DefaultFiscalRateID)
	return err
}

// ListFiscalRates lista as alíquotas efetivas do Simples, ordenadas por nome.
func (s *Store) ListFiscalRates() ([]domain.FiscalRate, error) {
	rows, err := s.db.Query(`SELECT id, name, rate FROM fiscal_rates ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.FiscalRate, 0)
	for rows.Next() {
		var r domain.FiscalRate
		if err := rows.Scan(&r.ID, &r.Name, &r.Rate); err != nil {
			return nil, err
		}
		out = append(out, r)
	}
	return out, rows.Err()
}

// SaveFiscalRate insere (ID=0) ou atualiza uma alíquota nomeada.
func (s *Store) SaveFiscalRate(r *domain.FiscalRate) error {
	if r.ID == 0 {
		res, err := s.db.Exec(`INSERT INTO fiscal_rates (name, rate) VALUES (?,?)`, r.Name, r.Rate)
		if err != nil {
			return err
		}
		r.ID, err = res.LastInsertId()
		return err
	}
	_, err := s.db.Exec(`UPDATE fiscal_rates SET name=?, rate=? WHERE id=?`, r.Name, r.Rate, r.ID)
	return err
}

// DeleteFiscalRate remove a alíquota e limpa o padrão do perfil se necessário.
func (s *Store) DeleteFiscalRate(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	res, err := tx.Exec(`DELETE FROM fiscal_rates WHERE id=?`, id)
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
	if _, err := tx.Exec(`UPDATE fiscal_profile SET default_fiscal_rate_id=0 WHERE default_fiscal_rate_id=?`, id); err != nil {
		return err
	}
	return tx.Commit()
}
