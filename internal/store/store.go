// Package store persiste as entidades do domínio em SQLite (driver modernc, sem cgo).
package store

import (
	"database/sql"
	"errors"
	"fmt"
	"io"
	"io/fs"
	"os"
	"path/filepath"
	"strings"

	_ "modernc.org/sqlite"
)

// Store encapsula o banco da aplicação. O zero value não é utilizável;
// instancie com Open.
type Store struct{ db *sql.DB }

// Open cria/abre o banco em path, aplica o schema e migra os snapshots JSON
// que o SQLite não consegue converter com ALTER/CAST.
func Open(path string) (*Store, error) {
	s, err := open(path, migrationFiles)
	if err != nil {
		return nil, err
	}
	if err := migrateMoneyData(s.db); err != nil {
		s.Close()
		return nil, fmt.Errorf("migrar snapshots para centavos: %w", err)
	}
	if err := seedMarketplaceDefaults(s.db); err != nil {
		s.Close()
		return nil, fmt.Errorf("semear marketplaces: %w", err)
	}
	if err := migrateLegacyChannelsAndProducts(s.db); err != nil {
		s.Close()
		return nil, fmt.Errorf("migrar canais legados para marketplaces: %w", err)
	}
	if err := repairLegacyMarketplaceSnapshotIDs(s.db); err != nil {
		s.Close()
		return nil, fmt.Errorf("reparar snapshots de marketplace: %w", err)
	}
	return s, nil
}

func open(path string, migrations fs.FS) (*Store, error) {
	if dir := filepath.Dir(path); dir != "" && dir != "." {
		if err := os.MkdirAll(dir, 0o755); err != nil {
			return nil, fmt.Errorf("criar diretório do banco: %w", err)
		}
	}
	if err := migrateDatabaseFile(path); err != nil {
		return nil, err
	}
	// WAL permite leitores concorrentes com um único escritor; NORMAL reduz o
	// custo de fsync por transação. O busy_timeout serializa escritas concorrentes.
	dsn := fmt.Sprintf("file:%s?_pragma=foreign_keys(1)&_pragma=busy_timeout(5000)&_pragma=journal_mode(WAL)&_pragma=synchronous(NORMAL)", path)
	if _, err := fs.Stat(migrations, "migrations/"+ordersMigrationName); err == nil {
		version, err := currentMigrationVersion(path)
		if err != nil {
			return nil, err
		}
		if version < 13 {
			if err := applyMigrations(dsn, withoutMigration{base: migrations, skipPrefixes: preOrdersSkipPrefixes}); err != nil {
				return nil, fmt.Errorf("migrar schema (pré-pedidos): %w", err)
			}
			if err := preserveLegacySalesChannelsTable(path); err != nil {
				return nil, err
			}
		}
	}
	if err := applyMigrations(dsn, migrations); err != nil {
		return nil, fmt.Errorf("migrar schema: %w", err)
	}
	db, err := sql.Open("sqlite", dsn)
	if err != nil {
		return nil, fmt.Errorf("abrir banco: %w", err)
	}
	// O WAL permite que as listagens concorrentes do frontend leiam em paralelo;
	// escritas continuam serializadas pelo próprio SQLite.
	db.SetMaxOpenConns(4)
	db.SetMaxIdleConns(4)
	return &Store{db: db}, nil
}

// migrateDatabaseFile converte um banco existente para WAL de forma transparente:
// faz uma cópia de segurança e troca o journal mode uma única vez, antes de
// qualquer migração de schema. Bancos novos e já convertidos não são alterados.
func migrateDatabaseFile(path string) error {
	info, err := os.Stat(path)
	if errors.Is(err, os.ErrNotExist) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("inspecionar banco: %w", err)
	}
	if info.Size() == 0 {
		return nil
	}

	db, err := sql.Open("sqlite", fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)", path))
	if err != nil {
		return fmt.Errorf("abrir banco para migrar journal: %w", err)
	}
	db.SetMaxOpenConns(1)
	defer db.Close()

	var mode string
	if err := db.QueryRow(`PRAGMA journal_mode`).Scan(&mode); err != nil {
		return fmt.Errorf("ler journal mode: %w", err)
	}
	if strings.EqualFold(mode, "wal") {
		return nil
	}

	if err := backupDatabaseFile(path); err != nil {
		return fmt.Errorf("backup do banco antes de migrar para WAL: %w", err)
	}
	if err := db.QueryRow(`PRAGMA journal_mode=WAL`).Scan(&mode); err != nil {
		return fmt.Errorf("migrar banco para WAL: %w", err)
	}
	if !strings.EqualFold(mode, "wal") {
		return fmt.Errorf("banco não entrou em modo WAL (journal_mode=%q)", mode)
	}
	return nil
}

// backupDatabaseFile copia o banco antes da conversão para WAL. A primeira
// cópia é preservada; execuções seguintes não a substituem.
func backupDatabaseFile(path string) (err error) {
	backup := path + ".bak"
	if _, statErr := os.Stat(backup); statErr == nil {
		return nil
	} else if !errors.Is(statErr, os.ErrNotExist) {
		return statErr
	}

	src, err := os.Open(path)
	if err != nil {
		return err
	}
	defer src.Close()

	tmp := fmt.Sprintf("%s.tmp-%d", backup, os.Getpid())
	dst, err := os.OpenFile(tmp, os.O_WRONLY|os.O_CREATE|os.O_TRUNC, 0o600)
	if err != nil {
		return err
	}
	_, copyErr := io.Copy(dst, src)
	syncErr := dst.Sync()
	closeErr := dst.Close()
	if copyErr != nil || syncErr != nil || closeErr != nil {
		os.Remove(tmp)
		return errors.Join(copyErr, syncErr, closeErr)
	}
	if err := os.Rename(tmp, backup); err != nil {
		os.Remove(tmp)
		return err
	}
	return nil
}

func (s *Store) Close() error { return s.db.Close() }

// GetSpoolmanURL devolve a URL configurada do Spoolman ("" se não configurada).
func (s *Store) GetSpoolmanURL() (string, error) {
	var url string
	err := s.db.QueryRow(`SELECT base_url FROM spoolman WHERE id = 1`).Scan(&url)
	if errors.Is(err, sql.ErrNoRows) {
		return "", nil
	}
	return url, err
}

// SetSpoolmanURL grava a URL do Spoolman.
func (s *Store) SetSpoolmanURL(url string) error {
	_, err := s.db.Exec(`
		INSERT INTO spoolman (id, base_url) VALUES (1, ?)
		ON CONFLICT(id) DO UPDATE SET base_url = excluded.base_url`, url)
	return err
}
