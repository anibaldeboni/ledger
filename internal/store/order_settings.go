package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
)

const (
	defaultOrderCodePrefix = "ORD"
	orderCodePrefixKey     = "order_code_prefix"
	ErrOrderCodePrefix     = "O prefixo do código do pedido deve ter até 10 letras ou números."
)

// NormalizeOrderCodePrefix normalizes and validates the user-configurable
// order code prefix. An empty prefix is allowed and generates numeric-only codes.
func NormalizeOrderCodePrefix(raw string) (string, error) {
	prefix := strings.ToUpper(strings.TrimSpace(raw))
	if len(prefix) > 10 {
		return "", errors.New(ErrOrderCodePrefix)
	}
	for _, r := range prefix {
		if (r < 'A' || r > 'Z') && (r < '0' || r > '9') {
			return "", errors.New(ErrOrderCodePrefix)
		}
	}
	return prefix, nil
}

type orderCodePrefixQueryer interface {
	QueryRow(query string, args ...any) *sql.Row
}

func readOrderCodePrefix(q orderCodePrefixQueryer) (string, error) {
	var value string
	err := q.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, orderCodePrefixKey).Scan(&value)
	if errors.Is(err, sql.ErrNoRows) {
		return defaultOrderCodePrefix, nil
	}
	if err != nil {
		return "", err
	}
	return value, nil
}

// GetOrderCodePrefix returns the configured prefix, falling back to the seeded default.
func (s *Store) GetOrderCodePrefix() (string, error) {
	return readOrderCodePrefix(s.db)
}

// SaveOrderCodePrefix stores the normalized prefix used for future order codes.
func (s *Store) SaveOrderCodePrefix(raw string) (string, error) {
	prefix, err := NormalizeOrderCodePrefix(raw)
	if err != nil {
		return "", err
	}
	_, err = s.db.Exec(`
		INSERT INTO schema_meta (key, value) VALUES (?, ?)
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`,
		orderCodePrefixKey, prefix)
	return prefix, err
}

func formatOrderCode(prefix string, id int64) string {
	suffix := fmt.Sprintf("%04d", id)
	if prefix == "" {
		return suffix
	}
	return prefix + "-" + suffix
}
