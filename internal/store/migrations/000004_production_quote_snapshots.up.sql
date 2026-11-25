-- Freezes the commercial and report data of a production ticket before the
-- linked quote can be edited or deleted:
--   * agreed_price snapshots quotes.final_price when the quote is added;
--   * quote_ref_id keeps the original id for display after detaching;
--   * quote_name_snapshot freezes the quote name when the order is archived;
--   * production_ticket_filament_snapshots freezes the per-filament estimates.
-- quote_id becomes nullable so archived orders can detach their quotes.

CREATE TABLE production_tickets_new (
	id                  INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id            INTEGER NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
	quote_id            INTEGER REFERENCES quotes(id) ON DELETE SET NULL,
	quote_ref_id        INTEGER NOT NULL DEFAULT 0,
	agreed_price        REAL NOT NULL DEFAULT 0,
	quote_name_snapshot TEXT,
	column_id           INTEGER NOT NULL REFERENCES production_columns(id) ON DELETE RESTRICT,
	created_at          TEXT NOT NULL,
	updated_at          TEXT NOT NULL
);

INSERT INTO production_tickets_new (
	id, order_id, quote_id, quote_ref_id, agreed_price, quote_name_snapshot, column_id, created_at, updated_at
)
SELECT t.id, t.order_id, t.quote_id, t.quote_id, COALESCE(q.final_price, 0), NULL, t.column_id, t.created_at, t.updated_at
FROM production_tickets t
LEFT JOIN quotes q ON q.id = t.quote_id;

DROP TABLE production_tickets;
ALTER TABLE production_tickets_new RENAME TO production_tickets;

CREATE INDEX idx_production_tickets_order_column
	ON production_tickets(order_id, column_id, id);
CREATE INDEX idx_production_tickets_quote
	ON production_tickets(quote_id);

CREATE TABLE production_ticket_filament_snapshots (
	ticket_id        INTEGER NOT NULL REFERENCES production_tickets(id) ON DELETE CASCADE,
	position         INTEGER NOT NULL,
	filament_id      INTEGER NOT NULL,
	filament_name    TEXT NOT NULL,
	print_time_hours REAL NOT NULL,
	weight_g         REAL NOT NULL,
	PRIMARY KEY (ticket_id, position)
);

-- Existing archived orders keep the estimates already shown by the archive
-- screen and the report; the quote is detached right after the copy.
INSERT INTO production_ticket_filament_snapshots (
	ticket_id, position, filament_id, filament_name, print_time_hours, weight_g
)
SELECT t.id,
	ROW_NUMBER() OVER (PARTITION BY t.id ORDER BY qf.id) - 1,
	qf.filament_id, f.name, qf.print_time_hours, qf.weight_g
FROM production_tickets t
JOIN production_orders o ON o.id = t.order_id
JOIN quotes q ON q.id = t.quote_id
JOIN quote_filaments qf ON qf.quote_id = q.id
JOIN filaments f ON f.id = qf.filament_id
WHERE o.archived_at IS NOT NULL AND o.deleted_at IS NULL;

UPDATE production_tickets
SET quote_name_snapshot = (SELECT q.name FROM quotes q WHERE q.id = production_tickets.quote_id)
WHERE order_id IN (SELECT id FROM production_orders WHERE archived_at IS NOT NULL AND deleted_at IS NULL);

-- Deleted orders are not shown individually; only their count reaches reports.
UPDATE production_tickets SET quote_id = NULL
WHERE order_id IN (
	SELECT id FROM production_orders WHERE archived_at IS NOT NULL OR deleted_at IS NOT NULL
);
