package store

import (
	"database/sql"
	"encoding/json"
	"sort"

	"ledger/internal/domain"
)

// ListSalesChannels lista os canais de venda configurados (sem o canal direto).
func (s *Store) ListSalesChannels() ([]domain.SalesChannel, error) {
	rows, err := s.db.Query(`SELECT id, name, commission_percent, fixed_fee, seller_freight, tiers_json FROM sales_channels ORDER BY name`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.SalesChannel, 0)
	for rows.Next() {
		var c domain.SalesChannel
		var tiersJSON string
		if err := rows.Scan(&c.ID, &c.Name, &c.CommissionPercent, &c.FixedFee, &c.SellerFreight, &tiersJSON); err != nil {
			return nil, err
		}
		if tiersJSON != "" {
			if err := json.Unmarshal([]byte(tiersJSON), &c.Tiers); err != nil {
				return nil, err
			}
		}
		out = append(out, c)
	}
	return out, rows.Err()
}

// SaveSalesChannel insere (ID=0) ou atualiza um canal; as faixas ficam em JSON.
func (s *Store) SaveSalesChannel(c *domain.SalesChannel) error {
	tiers := c.Tiers
	if tiers == nil {
		tiers = []domain.SalesChannelTier{}
	}
	sort.Slice(tiers, func(i, j int) bool { return tiers[i].Threshold < tiers[j].Threshold })
	raw, err := json.Marshal(tiers)
	if err != nil {
		return err
	}
	c.Tiers = tiers

	if c.ID == 0 {
		res, err := s.db.Exec(`INSERT INTO sales_channels (name, commission_percent, fixed_fee, seller_freight, tiers_json) VALUES (?,?,?,?,?)`,
			c.Name, c.CommissionPercent, c.FixedFee, c.SellerFreight, string(raw))
		if err != nil {
			return err
		}
		c.ID, _ = res.LastInsertId()
		return nil
	}
	_, err = s.db.Exec(`UPDATE sales_channels SET name=?, commission_percent=?, fixed_fee=?, seller_freight=?, tiers_json=? WHERE id=?`,
		c.Name, c.CommissionPercent, c.FixedFee, c.SellerFreight, string(raw), c.ID)
	return err
}

// DeleteSalesChannel remove o canal; orçamentos salvos mantêm o snapshot.
func (s *Store) DeleteSalesChannel(id int64) error {
	res, err := s.db.Exec(`DELETE FROM sales_channels WHERE id=?`, id)
	if err != nil {
		return err
	}
	if affected, _ := res.RowsAffected(); affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}
