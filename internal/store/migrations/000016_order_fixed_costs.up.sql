-- Order-level fixed costs and per-item choices to keep or remove matching
-- product fixed costs from the item unit price.

ALTER TABLE orders ADD COLUMN fixed_costs_total INTEGER NOT NULL DEFAULT 0;

ALTER TABLE order_items ADD COLUMN base_unit_price INTEGER NOT NULL DEFAULT 0;
UPDATE order_items SET base_unit_price = unit_price;

CREATE TABLE order_fixed_costs (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
	category_id   INTEGER NOT NULL REFERENCES cost_categories(id),
	category_name TEXT NOT NULL DEFAULT '',
	value         INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
	created_at    TEXT NOT NULL,
	updated_at    TEXT NOT NULL
);
CREATE INDEX idx_order_fixed_costs_order ON order_fixed_costs(order_id, id);

CREATE TABLE order_item_fixed_costs (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id      INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
	order_item_id INTEGER NOT NULL REFERENCES order_items(id) ON DELETE CASCADE,
	category_id   INTEGER NOT NULL REFERENCES cost_categories(id),
	category_name TEXT NOT NULL DEFAULT '',
	value         INTEGER NOT NULL DEFAULT 0 CHECK (value >= 0),
	kept          INTEGER NOT NULL DEFAULT 0 CHECK (kept IN (0, 1)),
	created_at    TEXT NOT NULL,
	updated_at    TEXT NOT NULL
);
CREATE INDEX idx_order_item_fixed_costs_order ON order_item_fixed_costs(order_id, id);
CREATE INDEX idx_order_item_fixed_costs_item ON order_item_fixed_costs(order_item_id, id);
