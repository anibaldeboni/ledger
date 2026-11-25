-- Destructive rollback: tickets detached from deleted quotes are dropped
-- because the previous schema required a live quote reference.
DROP TABLE IF EXISTS production_ticket_filament_snapshots;

DELETE FROM production_ticket_stage_history
WHERE ticket_id NOT IN (SELECT id FROM production_tickets WHERE quote_id IS NOT NULL);

CREATE TABLE production_tickets_old (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id   INTEGER NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
	quote_id   INTEGER NOT NULL REFERENCES quotes(id) ON DELETE RESTRICT,
	column_id  INTEGER NOT NULL REFERENCES production_columns(id) ON DELETE RESTRICT,
	created_at TEXT NOT NULL,
	updated_at TEXT NOT NULL
);

INSERT INTO production_tickets_old (id, order_id, quote_id, column_id, created_at, updated_at)
SELECT id, order_id, quote_id, column_id, created_at, updated_at
FROM production_tickets
WHERE quote_id IS NOT NULL;

DROP TABLE production_tickets;
ALTER TABLE production_tickets_old RENAME TO production_tickets;

CREATE INDEX idx_production_tickets_order_column
	ON production_tickets(order_id, column_id, id);
CREATE INDEX idx_production_tickets_quote
	ON production_tickets(quote_id);
