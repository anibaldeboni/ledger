package store

import "ledger/internal/domain"

// directSalesChannel is the built-in direct-sale channel.
func directSalesChannel() domain.SalesChannel {
	return domain.SalesChannel{
		ID:          0,
		Name:        domain.SalesChannelDirectName,
		ChannelType: domain.SalesChannelDirect,
		IsDefault:   true,
	}
}

// ListSalesChannels returns the built-in direct sale plus every configured
// marketplace. Sales channels are derived from the marketplace catalog.
func (s *Store) ListSalesChannels() ([]domain.SalesChannel, error) {
	rows, err := s.db.Query(`SELECT id, name FROM marketplaces ORDER BY name COLLATE NOCASE`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := []domain.SalesChannel{directSalesChannel()}
	for rows.Next() {
		var market domain.Marketplace
		if err := rows.Scan(&market.ID, &market.Name); err != nil {
			return nil, err
		}
		out = append(out, domain.SalesChannel{
			ID:            market.ID,
			Name:          market.Name,
			ChannelType:   domain.SalesChannelMarketplace,
			MarketplaceID: market.ID,
		})
	}
	return out, rows.Err()
}

// GetDefaultSalesChannel returns the built-in direct-sale channel.
func (s *Store) GetDefaultSalesChannel() (domain.SalesChannel, error) {
	return directSalesChannel(), nil
}
