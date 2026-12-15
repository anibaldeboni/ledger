package store

import (
	"database/sql"
	"errors"
	"strings"
	"time"

	"ledger/internal/domain"
)

func orderNow() string { return time.Now().UTC().Format(time.RFC3339) }

const (
	ErrSalesChannelNameRequired = "O nome do canal de venda é obrigatório."
	ErrSalesChannelMarketplace  = "Selecione o marketplace do canal de venda."
	ErrSalesChannelKind         = "Tipo de canal de venda inválido."
	ErrSalesChannelRates        = "As taxas do canal de venda não podem ser negativas."
	ErrSalesChannelRateTooHigh  = "A taxa do canal de venda deve ficar entre 0% e 100%."
	ErrSalesChannelInUse        = "Não é possível excluir este canal porque ele está vinculado a um pedido."
	ErrOrderProductLinked       = "Não é possível excluir este produto porque ele está vinculado a um pedido."
)

const clientSelectColumns = `
	c.id, c.name, c.document, c.phone, c.zip_code, c.street, c.number,
	c.complement, c.neighborhood, c.city, c.state, c.notes, c.created_at, c.updated_at`

type rowScanner interface {
	Scan(dest ...any) error
}

func scanClient(row rowScanner) (domain.Client, error) {
	var c domain.Client
	err := row.Scan(
		&c.ID, &c.Name, &c.Document, &c.Phone,
		&c.Address.ZipCode, &c.Address.Street, &c.Address.Number, &c.Address.Complement,
		&c.Address.Neighborhood, &c.Address.City, &c.Address.State,
		&c.Notes, &c.CreatedAt, &c.UpdatedAt,
	)
	return c, err
}

// ListClients returns all clients ordered by most recent use.
func (s *Store) ListClients() ([]domain.Client, error) {
	return s.searchClients("", 0)
}

// SearchClients searches by name substring or normalized document/phone digits,
// ordered by most recent use and limited to 15 results by default.
func (s *Store) SearchClients(query string, limit int) ([]domain.Client, error) {
	if limit <= 0 {
		limit = 15
	}
	if limit > 50 {
		limit = 50
	}
	return s.searchClients(query, limit)
}

func (s *Store) searchClients(query string, limit int) ([]domain.Client, error) {
	needle := strings.ToLower(strings.TrimSpace(query))
	digits := domain.NormalizeDigits(query)
	where := ""
	args := make([]any, 0, 4)
	if needle != "" || digits != "" {
		where = `WHERE (? <> '' AND lower(c.name) LIKE '%' || ? || '%')
			OR (? <> '' AND (c.document LIKE '%' || ? || '%' OR c.phone LIKE '%' || ? || '%'))`
		args = append(args, needle, needle, digits, digits, digits)
	}
	limitClause := ""
	if limit > 0 {
		limitClause = ` LIMIT ?`
		args = append(args, limit)
	}
	rows, err := s.db.Query(`
		SELECT `+clientSelectColumns+`
		FROM clients c
		LEFT JOIN orders o ON o.client_id = c.id
		`+where+`
		GROUP BY c.id
		ORDER BY COALESCE(MAX(o.created_at), c.updated_at) DESC, c.name COLLATE NOCASE ASC, c.id DESC`+limitClause, args...)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.Client, 0)
	for rows.Next() {
		client, err := scanClient(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, client)
	}
	return out, rows.Err()
}

// FindClientsByDocument returns clients with the exact normalized document.
func (s *Store) FindClientsByDocument(document string) ([]domain.Client, error) {
	document = domain.NormalizeDigits(document)
	if document == "" {
		return []domain.Client{}, nil
	}
	rows, err := s.db.Query(`
		SELECT `+clientSelectColumns+`
		FROM clients c WHERE c.document = ?
		ORDER BY c.updated_at DESC, c.id DESC`, document)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.Client, 0)
	for rows.Next() {
		client, err := scanClient(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, client)
	}
	return out, rows.Err()
}

// GetClient loads one client by id.
func (s *Store) GetClient(id int64) (domain.Client, error) {
	client, err := scanClient(s.db.QueryRow(`SELECT `+clientSelectColumns+` FROM clients c WHERE c.id = ?`, id))
	if err != nil {
		return domain.Client{}, err
	}
	return client, nil
}

// SaveClient inserts or updates a client, normalizing document and phone.
func (s *Store) SaveClient(c *domain.Client) error {
	c.Name = strings.TrimSpace(c.Name)
	if c.Name == "" {
		return errors.New(domain.ClientNameRequiredError)
	}
	c.Document = domain.NormalizeDigits(c.Document)
	c.Phone = domain.NormalizeDigits(c.Phone)
	c.Address.ZipCode = strings.TrimSpace(c.Address.ZipCode)
	c.Address.Street = strings.TrimSpace(c.Address.Street)
	c.Address.Number = strings.TrimSpace(c.Address.Number)
	c.Address.Complement = strings.TrimSpace(c.Address.Complement)
	c.Address.Neighborhood = strings.TrimSpace(c.Address.Neighborhood)
	c.Address.City = strings.TrimSpace(c.Address.City)
	c.Address.State = strings.TrimSpace(c.Address.State)
	c.Notes = strings.TrimSpace(c.Notes)
	now := orderNow()
	if c.ID == 0 {
		c.CreatedAt = now
		c.UpdatedAt = now
		res, err := s.db.Exec(`
			INSERT INTO clients (
				name, document, phone, zip_code, street, number, complement,
				neighborhood, city, state, notes, created_at, updated_at
			) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?)`,
			c.Name, c.Document, c.Phone, c.Address.ZipCode, c.Address.Street, c.Address.Number,
			c.Address.Complement, c.Address.Neighborhood, c.Address.City, c.Address.State,
			c.Notes, c.CreatedAt, c.UpdatedAt)
		if err != nil {
			return err
		}
		c.ID, err = res.LastInsertId()
		return err
	}
	c.UpdatedAt = now
	res, err := s.db.Exec(`
		UPDATE clients SET
			name=?, document=?, phone=?, zip_code=?, street=?, number=?, complement=?,
			neighborhood=?, city=?, state=?, notes=?, updated_at=?
		WHERE id=?`,
		c.Name, c.Document, c.Phone, c.Address.ZipCode, c.Address.Street, c.Address.Number,
		c.Address.Complement, c.Address.Neighborhood, c.Address.City, c.Address.State,
		c.Notes, c.UpdatedAt, c.ID)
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

// DeleteClient removes a client. Orders keep their snapshots and lose the FK.
func (s *Store) DeleteClient(id int64) error {
	res, err := s.db.Exec(`DELETE FROM clients WHERE id = ?`, id)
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
