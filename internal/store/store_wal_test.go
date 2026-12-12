package store

import (
	"crypto/sha256"
	"database/sql"
	"fmt"
	"os"
	"path/filepath"
	"strings"
	"sync"
	"testing"
	"testing/fstest"

	"ledger/internal/domain"
)

func testFileHash(t *testing.T, path string) [32]byte {
	t.Helper()
	data, err := os.ReadFile(path)
	if err != nil {
		t.Fatal(err)
	}
	return sha256.Sum256(data)
}

func testIntegrityCheck(t *testing.T, path string) string {
	t.Helper()
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=busy_timeout(5000)")
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	var result string
	if err := db.QueryRow(`PRAGMA integrity_check`).Scan(&result); err != nil {
		t.Fatalf("integrity_check %s: %v", path, err)
	}
	return result
}

// testLegacyPrinters creates a rollback-journal database with committed rows.
func testLegacyPrinters(t *testing.T, path string, rows int) {
	t.Helper()
	db, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	defer db.Close()
	if _, err := db.Exec(`CREATE TABLE printers (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, purchase_price REAL NOT NULL DEFAULT 0, resale_price REAL NOT NULL DEFAULT 0, lifespan_hours REAL NOT NULL DEFAULT 0, power_watts REAL NOT NULL DEFAULT 0)`); err != nil {
		t.Fatal(err)
	}
	for i := 0; i < rows; i++ {
		if _, err := db.Exec(`INSERT INTO printers (name, purchase_price) VALUES (?, ?)`, fmt.Sprintf("Impressora %04d", i), float64(i)+0.5); err != nil {
			t.Fatal(err)
		}
	}
}

// The backup must be the pre-conversion file, not a post-conversion copy.
func TestOpenBackupIsPreConversionCopy(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	testLegacyPrinters(t, path, 200)
	before := testFileHash(t, path)

	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()

	backup := path + ".bak"
	if got := testFileHash(t, backup); got != before {
		t.Fatal("backup is not byte-identical to the pre-conversion database")
	}
	backupDB, err := sql.Open("sqlite", "file:"+backup)
	if err != nil {
		t.Fatal(err)
	}
	defer backupDB.Close()
	if mode := journalMode(t, backupDB); mode != "delete" {
		t.Fatalf("backup journal mode = %q, want the pre-conversion delete mode", mode)
	}
	if got := testIntegrityCheck(t, backup); got != "ok" {
		t.Fatalf("backup integrity = %q", got)
	}
	var backupRows int
	if err := backupDB.QueryRow(`SELECT COUNT(*) FROM printers`).Scan(&backupRows); err != nil {
		t.Fatalf("backup is not a usable database: %v", err)
	}
	if backupRows != 200 {
		t.Fatalf("backup rows = %d, want 200", backupRows)
	}
}

// The first backup is never replaced, including after a second launch.
func TestOpenPreservesExistingBackup(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	testLegacyPrinters(t, path, 5)
	backup := path + ".bak"
	if err := os.WriteFile(backup, []byte("first backup"), 0o600); err != nil {
		t.Fatal(err)
	}
	before := testFileHash(t, backup)

	first, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	if err := first.Close(); err != nil {
		t.Fatal(err)
	}
	second, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer second.Close()

	if got := testFileHash(t, backup); got != before {
		t.Fatal("the first backup was overwritten")
	}
}

// A backup that cannot be written aborts startup and changes nothing.
func TestOpenBackupFailureLeavesDatabaseIntact(t *testing.T) {
	dir := t.TempDir()
	path := filepath.Join(dir, "legacy.db")
	testLegacyPrinters(t, path, 10)
	before := testFileHash(t, path)
	if err := os.Chmod(dir, 0o555); err != nil {
		t.Fatal(err)
	}
	t.Cleanup(func() { os.Chmod(dir, 0o755) })

	s, err := Open(path)
	if err == nil {
		s.Close()
		t.Fatal("Open succeeded although the backup could not be written")
	}
	if s != nil {
		t.Fatal("Open returned a store together with an error")
	}
	if !strings.Contains(err.Error(), "backup") {
		t.Fatalf("error does not name the backup step: %v", err)
	}
	if got := testFileHash(t, path); got != before {
		t.Fatal("a failed Open modified the database file")
	}
	for _, leftover := range []string{path + ".bak", fmt.Sprintf("%s.bak.tmp-%d", path, os.Getpid())} {
		if _, statErr := os.Stat(leftover); !os.IsNotExist(statErr) {
			t.Fatalf("failed backup left %s behind: %v", leftover, statErr)
		}
	}
	raw, err := sql.Open("sqlite", "file:"+path)
	if err != nil {
		t.Fatal(err)
	}
	defer raw.Close()
	if mode := journalMode(t, raw); mode != "delete" {
		t.Fatalf("journal mode after the failed backup = %q, want delete", mode)
	}
}

// An unreadable database file yields an error and is not modified.
func TestOpenCorruptDatabaseFailsSafely(t *testing.T) {
	path := filepath.Join(t.TempDir(), "garbage.db")
	if err := os.WriteFile(path, []byte(strings.Repeat("not a sqlite database ", 200)), 0o600); err != nil {
		t.Fatal(err)
	}
	before := testFileHash(t, path)
	s, err := Open(path)
	if err == nil {
		s.Close()
		t.Fatal("Open accepted a corrupt database file")
	}
	if s != nil {
		t.Fatal("Open returned a store for a corrupt database")
	}
	if got := testFileHash(t, path); got != before {
		t.Fatal("the corrupt file was modified")
	}
	if _, statErr := os.Stat(path + ".bak"); !os.IsNotExist(statErr) {
		t.Fatalf("a corrupt database was backed up: %v", statErr)
	}
}

// A zero-byte database file is a new database, not a legacy one.
func TestOpenEmptyFileStartsFresh(t *testing.T) {
	path := filepath.Join(t.TempDir(), "empty.db")
	if err := os.WriteFile(path, nil, 0o600); err != nil {
		t.Fatal(err)
	}
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	if mode := journalMode(t, s.db); mode != "wal" {
		t.Fatalf("journal mode = %q, want wal", mode)
	}
	var version int
	if err := s.db.QueryRow(`SELECT version FROM schema_migrations`).Scan(&version); err != nil {
		t.Fatalf("migrations did not run: %v", err)
	}
	if _, statErr := os.Stat(path + ".bak"); !os.IsNotExist(statErr) {
		t.Fatalf("a zero-byte database got a backup: %v", statErr)
	}
}

// An already-WAL database is left alone.
func TestOpenAlreadyWALDatabaseIsUntouched(t *testing.T) {
	path := filepath.Join(t.TempDir(), "wal.db")
	db, err := sql.Open("sqlite", "file:"+path+"?_pragma=journal_mode(WAL)")
	if err != nil {
		t.Fatal(err)
	}
	if _, err := db.Exec(`CREATE TABLE printers (id INTEGER PRIMARY KEY, name TEXT NOT NULL, purchase_price REAL NOT NULL DEFAULT 0, resale_price REAL NOT NULL DEFAULT 0, lifespan_hours REAL NOT NULL DEFAULT 0, power_watts REAL NOT NULL DEFAULT 0); INSERT INTO printers (id, name) VALUES (1,'Fonte WAL');`); err != nil {
		db.Close()
		t.Fatal(err)
	}
	if mode := journalMode(t, db); mode != "wal" {
		db.Close()
		t.Fatalf("setup journal mode = %q", mode)
	}
	if err := db.Close(); err != nil {
		t.Fatal(err)
	}
	s, err := Open(path)
	if err != nil {
		t.Fatal(err)
	}
	defer s.Close()
	var name string
	if err := s.db.QueryRow(`SELECT name FROM printers WHERE id = 1`).Scan(&name); err != nil {
		t.Fatal(err)
	}
	if name != "Fonte WAL" {
		t.Fatalf("data changed: %q", name)
	}
	if _, statErr := os.Stat(path + ".bak"); !os.IsNotExist(statErr) {
		t.Fatalf("an already-WAL database got a backup: %v", statErr)
	}
}

// The 4-connection pool must allow parallel readers with serialized writes.
func TestOpenAllowsConcurrentReadersAndWriters(t *testing.T) {
	s := newTestStore(t)
	const writers, perWriter = 8, 25
	var wg sync.WaitGroup
	errCh := make(chan error, writers*(perWriter+1)+4)
	for w := 0; w < writers; w++ {
		wg.Add(1)
		go func(w int) {
			defer wg.Done()
			for i := 0; i < perWriter; i++ {
				p := domain.Printer{Name: fmt.Sprintf("P-%d-%d", w, i), PurchasePrice: 1}
				if err := s.SavePrinter(&p); err != nil {
					errCh <- fmt.Errorf("writer %d: %w", w, err)
					return
				}
				if _, err := s.ListPrinters(); err != nil {
					errCh <- fmt.Errorf("read inside writer %d: %w", w, err)
					return
				}
			}
		}(w)
	}
	for r := 0; r < 4; r++ {
		wg.Add(1)
		go func() {
			defer wg.Done()
			for i := 0; i < 50; i++ {
				if _, err := s.ListPrinters(); err != nil {
					errCh <- fmt.Errorf("reader: %w", err)
					return
				}
			}
		}()
	}
	wg.Wait()
	close(errCh)
	for err := range errCh {
		t.Fatalf("concurrent access failed: %v", err)
	}
	list, err := s.ListPrinters()
	if err != nil {
		t.Fatal(err)
	}
	if len(list) != writers*perWriter {
		t.Fatalf("rows after concurrent writes = %d, want %d", len(list), writers*perWriter)
	}
}

// The backup is written before the schema migration runs.
func TestOpenBackupPrecedesSchemaMigration(t *testing.T) {
	path := filepath.Join(t.TempDir(), "legacy.db")
	testLegacyPrinters(t, path, 20)
	migrations := fstest.MapFS{
		"migrations/000001_invalid.up.sql": &fstest.MapFile{Data: []byte("UPDATE printers SET name = 'Alterado'; CREATE TABLE broken (")},
	}
	s, err := open(path, migrations)
	if err == nil {
		s.Close()
		t.Fatal("open succeeded with an invalid migration")
	}
	backupDB, err := sql.Open("sqlite", "file:"+path+".bak")
	if err != nil {
		t.Fatal(err)
	}
	defer backupDB.Close()
	var name string
	if err := backupDB.QueryRow(`SELECT name FROM printers WHERE id = 1`).Scan(&name); err != nil {
		t.Fatalf("backup unusable after a failed schema migration: %v", err)
	}
	if name != "Impressora 0000" {
		t.Fatalf("backup reflects the failed migration: %q", name)
	}
}
