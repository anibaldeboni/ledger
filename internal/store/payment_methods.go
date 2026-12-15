package store

import (
	"database/sql"
	"errors"
	"strings"

	"ledger/internal/domain"
)

const paymentMethodSelectColumns = `
	id, name, fixed_fee_per_order, payment_gateway_rate, anticipation_fee,
	is_default, created_at, updated_at`

func scanPaymentMethod(row rowScanner) (domain.PaymentMethod, error) {
	var method domain.PaymentMethod
	var isDefault int
	err := row.Scan(
		&method.ID, &method.Name, &method.FixedFeePerOrder, &method.PaymentGatewayRate,
		&method.AnticipationFee, &isDefault, &method.CreatedAt, &method.UpdatedAt,
	)
	method.IsDefault = isDefault != 0
	return method, err
}

// ListPaymentMethods returns payment methods with the default first.
func (s *Store) ListPaymentMethods() ([]domain.PaymentMethod, error) {
	rows, err := s.db.Query(`SELECT ` + paymentMethodSelectColumns + `
		FROM payment_methods ORDER BY is_default DESC, name COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.PaymentMethod, 0)
	for rows.Next() {
		method, err := scanPaymentMethod(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, method)
	}
	return out, rows.Err()
}

// GetPaymentMethod loads one payment method.
func (s *Store) GetPaymentMethod(id int64) (domain.PaymentMethod, error) {
	return scanPaymentMethod(s.db.QueryRow(`SELECT `+paymentMethodSelectColumns+` FROM payment_methods WHERE id = ?`, id))
}

// GetDefaultPaymentMethod returns the default payment method, if configured.
func (s *Store) GetDefaultPaymentMethod() (domain.PaymentMethod, error) {
	return scanPaymentMethod(s.db.QueryRow(`SELECT ` + paymentMethodSelectColumns + ` FROM payment_methods WHERE is_default = 1 LIMIT 1`))
}

// SavePaymentMethod creates or updates a payment method and keeps at most one default.
func (s *Store) SavePaymentMethod(m *domain.PaymentMethod) error {
	m.Name = strings.TrimSpace(m.Name)
	if m.Name == "" {
		return errors.New(ErrPaymentMethodNameRequired)
	}
	if m.FixedFeePerOrder < 0 || m.PaymentGatewayRate < 0 || m.AnticipationFee < 0 {
		return errors.New(ErrPaymentMethodRates)
	}
	if int64(m.PaymentGatewayRate) > domain.BasisPointsScale {
		return errors.New(ErrPaymentMethodRateTooHigh)
	}

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := orderNow()
	if m.IsDefault {
		if _, err := tx.Exec(`UPDATE payment_methods SET is_default = 0 WHERE id <> ?`, m.ID); err != nil {
			return err
		}
	}
	if m.ID == 0 {
		m.CreatedAt = now
		m.UpdatedAt = now
		res, err := tx.Exec(`
			INSERT INTO payment_methods (
				name, fixed_fee_per_order, payment_gateway_rate, anticipation_fee,
				is_default, created_at, updated_at
			) VALUES (?,?,?,?,?,?,?)`,
			m.Name, m.FixedFeePerOrder, m.PaymentGatewayRate, m.AnticipationFee,
			boolInt(m.IsDefault), m.CreatedAt, m.UpdatedAt)
		if err != nil {
			return err
		}
		m.ID, err = res.LastInsertId()
		if err != nil {
			return err
		}
		return tx.Commit()
	}
	m.UpdatedAt = now
	res, err := tx.Exec(`
		UPDATE payment_methods SET
			name=?, fixed_fee_per_order=?, payment_gateway_rate=?, anticipation_fee=?,
			is_default=?, updated_at=?
		WHERE id=?`,
		m.Name, m.FixedFeePerOrder, m.PaymentGatewayRate, m.AnticipationFee,
		boolInt(m.IsDefault), m.UpdatedAt, m.ID)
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
	return tx.Commit()
}

// DeletePaymentMethod removes a payment method not used by any order.
func (s *Store) DeletePaymentMethod(id int64) error {
	var used int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM orders WHERE payment_method_id = ?`, id).Scan(&used); err != nil {
		return err
	}
	if used > 0 {
		return errors.New(ErrPaymentMethodInUse)
	}
	res, err := s.db.Exec(`DELETE FROM payment_methods WHERE id = ?`, id)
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
