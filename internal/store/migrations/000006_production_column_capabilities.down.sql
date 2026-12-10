-- Best-effort rollback to the legacy fixed stage keys. Capabilities that have
-- no legacy equivalent are dropped, and only the lowest id of each repeated
-- capability keeps its key so the legacy UNIQUE constraint holds.
CREATE TABLE production_columns_legacy (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	system_key TEXT UNIQUE CHECK (system_key IS NULL OR system_key IN ('todo', 'in_production', 'printed', 'completed', 'cancelled')),
	name       TEXT NOT NULL CHECK (length(trim(name)) > 0),
	position   INTEGER NOT NULL,
	deleted_at TEXT
);

INSERT INTO production_columns_legacy (id, system_key, name, position, deleted_at)
SELECT
	id,
	CASE
		WHEN is_entry = 1 AND deleted_at IS NULL THEN 'todo'
		WHEN counts_as_cancelled = 1 AND deleted_at IS NULL AND id = (
			SELECT MIN(id) FROM production_columns
			WHERE counts_as_cancelled = 1 AND deleted_at IS NULL
		) THEN 'cancelled'
		WHEN completes_order = 1 AND deleted_at IS NULL AND id = (
			SELECT MIN(id) FROM production_columns
			WHERE completes_order = 1 AND deleted_at IS NULL
		) THEN 'completed'
		WHEN marks_filaments_printed = 1 AND deleted_at IS NULL AND id = (
			SELECT MIN(id) FROM production_columns
			WHERE marks_filaments_printed = 1 AND deleted_at IS NULL
		) THEN 'printed'
		ELSE NULL
	END,
	name, position, deleted_at
FROM production_columns;

DROP TABLE production_columns;
ALTER TABLE production_columns_legacy RENAME TO production_columns;

CREATE INDEX idx_production_columns_position
	ON production_columns(position, id) WHERE deleted_at IS NULL;
