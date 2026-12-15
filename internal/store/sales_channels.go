package store

import (
	"database/sql"
	"errors"
	"strings"

	"ledger/internal/domain"
)

const salesChannelSelectColumns = `
	id, name, channel_type, COALESCE(marketplace_id, 0), fixed_fee_per_order,
	payment_gateway_rate, anticipation_fee, is_default, created_at, updated_at`

func scanSalesChannel(row rowScanner) (domain.SalesChannel, error) {
	var channel domain.SalesChannel
	var isDefault int
	err := row.Scan(
		&channel.ID, &channel.Name, &channel.ChannelType, &channel.MarketplaceID,
		&channel.FixedFeePerOrder, &channel.PaymentGatewayRate, &channel.AnticipationFee,
		&isDefault, &channel.CreatedAt, &channel.UpdatedAt,
	)
	channel.IsDefault = isDefault != 0
	return channel, err
}

// ListSalesChannels returns channels with the default first.
func (s *Store) ListSalesChannels() ([]domain.SalesChannel, error) {
	rows, err := s.db.Query(`SELECT ` + salesChannelSelectColumns + ` FROM sales_channels ORDER BY is_default DESC, name COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.SalesChannel, 0)
	for rows.Next() {
		channel, err := scanSalesChannel(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, channel)
	}
	return out, rows.Err()
}

// GetSalesChannel loads one channel.
func (s *Store) GetSalesChannel(id int64) (domain.SalesChannel, error) {
	return scanSalesChannel(s.db.QueryRow(`SELECT `+salesChannelSelectColumns+` FROM sales_channels WHERE id = ?`, id))
}

// GetDefaultSalesChannel returns the default channel, if configured.
func (s *Store) GetDefaultSalesChannel() (domain.SalesChannel, error) {
	return scanSalesChannel(s.db.QueryRow(`SELECT ` + salesChannelSelectColumns + ` FROM sales_channels WHERE is_default = 1 LIMIT 1`))
}

// SaveSalesChannel creates or updates a channel and keeps at most one default.
func (s *Store) SaveSalesChannel(c *domain.SalesChannel) error {
	c.Name = strings.TrimSpace(c.Name)
	if c.Name == "" {
		return errors.New(ErrSalesChannelNameRequired)
	}
	if c.FixedFeePerOrder < 0 || c.PaymentGatewayRate < 0 || c.AnticipationFee < 0 {
		return errors.New(ErrSalesChannelRates)
	}
	if int64(c.PaymentGatewayRate) > domain.BasisPointsScale {
		return errors.New(ErrSalesChannelRateTooHigh)
	}
	switch c.ChannelType {
	case domain.SalesChannelMarketplace:
		if c.MarketplaceID <= 0 {
			return errors.New(ErrSalesChannelMarketplace)
		}
		var exists int
		if err := s.db.QueryRow(`SELECT COUNT(*) FROM marketplaces WHERE id = ?`, c.MarketplaceID).Scan(&exists); err != nil {
			return err
		}
		if exists == 0 {
			return errors.New(ErrSalesChannelMarketplace)
		}
		c.FixedFeePerOrder = 0
		c.PaymentGatewayRate = 0
		c.AnticipationFee = 0
	case domain.SalesChannelDirectPixCash, domain.SalesChannelDirectCardLink:
		c.MarketplaceID = 0
	default:
		return errors.New(ErrSalesChannelKind)
	}

	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := orderNow()
	if c.IsDefault {
		if _, err := tx.Exec(`UPDATE sales_channels SET is_default = 0 WHERE id <> ?`, c.ID); err != nil {
			return err
		}
	}
	if c.ID == 0 {
		c.CreatedAt = now
		c.UpdatedAt = now
		res, err := tx.Exec(`
			INSERT INTO sales_channels (
				name, channel_type, marketplace_id, fixed_fee_per_order,
				payment_gateway_rate, anticipation_fee, is_default, created_at, updated_at
			) VALUES (?,?,?,?,?,?,?,?,?)`,
			c.Name, string(c.ChannelType), nullableID(c.MarketplaceID), c.FixedFeePerOrder,
			c.PaymentGatewayRate, c.AnticipationFee, boolInt(c.IsDefault), c.CreatedAt, c.UpdatedAt)
		if err != nil {
			return err
		}
		c.ID, err = res.LastInsertId()
		if err != nil {
			return err
		}
		return tx.Commit()
	}
	c.UpdatedAt = now
	res, err := tx.Exec(`
		UPDATE sales_channels SET
			name=?, channel_type=?, marketplace_id=?, fixed_fee_per_order=?,
			payment_gateway_rate=?, anticipation_fee=?, is_default=?, updated_at=?
		WHERE id=?`,
		c.Name, string(c.ChannelType), nullableID(c.MarketplaceID), c.FixedFeePerOrder,
		c.PaymentGatewayRate, c.AnticipationFee, boolInt(c.IsDefault), c.UpdatedAt, c.ID)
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

// DeleteSalesChannel removes an unused channel.
func (s *Store) DeleteSalesChannel(id int64) error {
	var used int
	if err := s.db.QueryRow(`SELECT COUNT(*) FROM orders WHERE sales_channel_id = ?`, id).Scan(&used); err != nil {
		return err
	}
	if used > 0 {
		return errors.New(ErrSalesChannelInUse)
	}
	res, err := s.db.Exec(`DELETE FROM sales_channels WHERE id = ?`, id)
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

func nullableID(id int64) any {
	if id == 0 {
		return nil
	}
	return id
}
