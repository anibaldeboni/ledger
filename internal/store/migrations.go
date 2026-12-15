package store

import (
	"database/sql"
	"embed"
	"errors"
	"fmt"
	"io/fs"
	"os"
	"strings"

	"github.com/golang-migrate/migrate/v4"
	"github.com/golang-migrate/migrate/v4/database/sqlite"
	"github.com/golang-migrate/migrate/v4/source/iofs"
)

const (
	ordersMigrationName   = "000013_orders_clients_sales_channels.up.sql"
	ordersMigrationPrefix = "000013_orders_clients_sales_channels."
)

//go:embed migrations/*.sql
var migrationFiles embed.FS

// withoutMigration hides one migration file while the schema up to the
// previous version is applied before the legacy channel table is preserved.
type withoutMigration struct {
	base       fs.FS
	skipPrefix string
}

func (f withoutMigration) skipped(name string) bool {
	return name == "migrations/"+f.skipPrefix || strings.HasPrefix(name, "migrations/"+f.skipPrefix)
}

func (f withoutMigration) Open(name string) (fs.File, error) {
	if f.skipped(name) {
		return nil, &fs.PathError{Op: "open", Path: name, Err: fs.ErrNotExist}
	}
	return f.base.Open(name)
}

func (f withoutMigration) ReadFile(name string) ([]byte, error) {
	if f.skipped(name) {
		return nil, &fs.PathError{Op: "read", Path: name, Err: fs.ErrNotExist}
	}
	return fs.ReadFile(f.base, name)
}

func (f withoutMigration) ReadDir(name string) ([]fs.DirEntry, error) {
	entries, err := fs.ReadDir(f.base, name)
	if err != nil {
		return nil, err
	}
	out := make([]fs.DirEntry, 0, len(entries))
	for _, entry := range entries {
		if strings.HasPrefix(entry.Name(), f.skipPrefix) {
			continue
		}
		out = append(out, entry)
	}
	return out, nil
}

func currentMigrationVersion(path string) (int, error) {
	if info, err := os.Stat(path); errors.Is(err, os.ErrNotExist) || (err == nil && info.Size() == 0) {
		return 0, nil
	} else if err != nil {
		return 0, err
	}
	db, err := sql.Open("sqlite", fmt.Sprintf("file:%s?_pragma=busy_timeout(5000)", path))
	if err != nil {
		return 0, err
	}
	defer db.Close()
	var exists int
	if err := db.QueryRow(`SELECT COUNT(*) FROM sqlite_master WHERE type = 'table' AND name = 'schema_migrations'`).Scan(&exists); err != nil {
		return 0, err
	}
	if exists == 0 {
		return 0, nil
	}
	var version int
	err = db.QueryRow(`SELECT version FROM schema_migrations LIMIT 1`).Scan(&version)
	if errors.Is(err, sql.ErrNoRows) {
		return 0, nil
	}
	return version, err
}

func applyMigrations(dsn string, files fs.FS) (err error) {
	source, err := iofs.New(files, "migrations")
	if err != nil {
		return fmt.Errorf("carregar arquivos de migration: %w", err)
	}
	// SQLite table rebuilds need foreign keys disabled while the migration runs;
	// application connections keep enforcing them through their own DSN.
	migrationDSN := strings.Replace(dsn, "foreign_keys(1)", "foreign_keys(0)", 1)
	db, err := sql.Open("sqlite", migrationDSN)
	if err != nil {
		source.Close()
		return fmt.Errorf("abrir banco para migrations: %w", err)
	}
	db.SetMaxOpenConns(1)
	driver, err := sqlite.WithInstance(db, &sqlite.Config{})
	if err != nil {
		source.Close()
		db.Close()
		return fmt.Errorf("conectar driver de migrations: %w", err)
	}
	m, err := migrate.NewWithInstance("iofs", source, "sqlite", driver)
	if err != nil {
		source.Close()
		db.Close()
		return fmt.Errorf("inicializar migrations: %w", err)
	}
	defer func() {
		sourceErr, databaseErr := m.Close()
		if sourceErr != nil {
			err = errors.Join(err, fmt.Errorf("fechar fonte de migrations: %w", sourceErr))
		}
		if databaseErr != nil {
			err = errors.Join(err, fmt.Errorf("fechar banco de migrations: %w", databaseErr))
		}
	}()

	if err = m.Up(); errors.Is(err, migrate.ErrNoChange) {
		return nil
	}
	if err != nil {
		return fmt.Errorf("executar migrations: %w", err)
	}
	return nil
}
