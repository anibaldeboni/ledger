-- Replaces the fixed stage roles (system_key) with independent column
-- capabilities. The table rebuild removes the old UNIQUE and CHECK
-- constraints, which SQLite cannot alter in place.
CREATE TABLE production_columns_new (
	id                      INTEGER PRIMARY KEY AUTOINCREMENT,
	name                    TEXT NOT NULL CHECK (length(trim(name)) > 0),
	position                INTEGER NOT NULL,
	is_entry                INTEGER NOT NULL DEFAULT 0 CHECK (is_entry IN (0, 1)),
	counts_as_cancelled     INTEGER NOT NULL DEFAULT 0 CHECK (counts_as_cancelled IN (0, 1)),
	marks_filaments_printed INTEGER NOT NULL DEFAULT 0 CHECK (marks_filaments_printed IN (0, 1)),
	completes_order         INTEGER NOT NULL DEFAULT 0 CHECK (completes_order IN (0, 1)),
	deleted_at              TEXT
);

-- Preserve the current behavior of every seeded stage:
--   todo      -> entry
--   printed   -> marks filaments printed
--   completed -> marks filaments printed and completes the order
--   cancelled -> counts as cancelled
--   in_production and custom stages -> no capability
INSERT INTO production_columns_new (
	id, name, position, is_entry, counts_as_cancelled,
	marks_filaments_printed, completes_order, deleted_at
)
SELECT
	id, name, position,
	CASE WHEN deleted_at IS NULL AND system_key = 'todo' THEN 1 ELSE 0 END,
	CASE WHEN deleted_at IS NULL AND system_key = 'cancelled' THEN 1 ELSE 0 END,
	CASE WHEN deleted_at IS NULL AND system_key IN ('printed', 'completed') THEN 1 ELSE 0 END,
	CASE WHEN deleted_at IS NULL AND system_key = 'completed' THEN 1 ELSE 0 END,
	deleted_at
FROM production_columns;

DROP TABLE production_columns;
ALTER TABLE production_columns_new RENAME TO production_columns;

-- A board always has exactly one visible entry column. A legacy board whose
-- To-do stage was deleted falls back to its first visible stage.
UPDATE production_columns
SET is_entry = 1
WHERE id = (
	SELECT id FROM production_columns
	WHERE deleted_at IS NULL
	ORDER BY position, id
	LIMIT 1
)
AND NOT EXISTS (
	SELECT 1 FROM production_columns WHERE deleted_at IS NULL AND is_entry = 1
);

INSERT INTO production_columns (name, position, is_entry)
SELECT 'To-do', 0, 1
WHERE NOT EXISTS (SELECT 1 FROM production_columns WHERE deleted_at IS NULL);

CREATE INDEX idx_production_columns_position
	ON production_columns(position, id) WHERE deleted_at IS NULL;
CREATE UNIQUE INDEX idx_production_columns_single_entry
	ON production_columns(is_entry) WHERE is_entry = 1 AND deleted_at IS NULL;
