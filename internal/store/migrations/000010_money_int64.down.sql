-- Reverts the column types to REAL. JSON snapshots are intentionally not
-- downgraded: once the Go migration writes cents/basis points they remain in
-- the newer shape. Down migrations are a best-effort rollback aid.

CREATE TABLE printers_old (
	id                 INTEGER PRIMARY KEY AUTOINCREMENT,
	name               TEXT NOT NULL,
	purchase_price     REAL NOT NULL DEFAULT 0,
	resale_price       REAL NOT NULL DEFAULT 0,
	lifespan_hours     REAL NOT NULL DEFAULT 0,
	power_watts        REAL NOT NULL DEFAULT 0,
	maintenance_per_hour REAL NOT NULL DEFAULT 0
);
INSERT INTO printers_old SELECT id, name, purchase_price / 100.0, resale_price / 100.0, lifespan_hours, power_watts, maintenance_per_hour / 100.0 FROM printers;
DROP TABLE printers;
ALTER TABLE printers_old RENAME TO printers;

CREATE TABLE tariffs_old (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, kwh_price REAL NOT NULL DEFAULT 0);
INSERT INTO tariffs_old SELECT id, name, kwh_price / 100.0 FROM tariffs;
DROP TABLE tariffs;
ALTER TABLE tariffs_old RENAME TO tariffs;

CREATE TABLE filaments_old (
	id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL, material TEXT NOT NULL DEFAULT '',
	color TEXT NOT NULL DEFAULT '', price_per_kg REAL NOT NULL DEFAULT 0,
	source TEXT NOT NULL DEFAULT 'manual', spoolman_id INTEGER UNIQUE
);
INSERT INTO filaments_old SELECT id, name, material, color, price_per_kg / 100.0, source, spoolman_id FROM filaments;
DROP TABLE filaments;
ALTER TABLE filaments_old RENAME TO filaments;

CREATE TABLE cost_categories_old (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, default_value REAL NOT NULL DEFAULT 0);
INSERT INTO cost_categories_old SELECT id, name, default_value / 100.0 FROM cost_categories;
DROP TABLE cost_categories;
ALTER TABLE cost_categories_old RENAME TO cost_categories;

CREATE TABLE quotes_old (
	id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL,
	printer_id INTEGER NOT NULL REFERENCES printers(id),
	tariff_id INTEGER NOT NULL REFERENCES tariffs(id),
	margin_percent REAL NOT NULL DEFAULT 0, final_price REAL NOT NULL DEFAULT 0,
	created_at TEXT NOT NULL, updated_at TEXT NOT NULL,
	pricing_snapshot_json TEXT NOT NULL DEFAULT ''
);
INSERT INTO quotes_old SELECT id, name, printer_id, tariff_id, margin_percent / 100.0, final_price / 100.0, created_at, updated_at, pricing_snapshot_json FROM quotes;
DROP TABLE quotes;
ALTER TABLE quotes_old RENAME TO quotes;
CREATE INDEX idx_quotes_updated_at ON quotes(updated_at DESC, id DESC);
CREATE INDEX idx_quotes_printer ON quotes(printer_id);
CREATE INDEX idx_quotes_tariff ON quotes(tariff_id);

CREATE TABLE quote_fixed_costs_old (
	id INTEGER PRIMARY KEY AUTOINCREMENT, quote_id INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
	category_id INTEGER NOT NULL REFERENCES cost_categories(id), value REAL NOT NULL DEFAULT 0
);
INSERT INTO quote_fixed_costs_old SELECT id, quote_id, category_id, value / 100.0 FROM quote_fixed_costs;
DROP TABLE quote_fixed_costs;
ALTER TABLE quote_fixed_costs_old RENAME TO quote_fixed_costs;
CREATE INDEX idx_quote_fixed_costs_quote ON quote_fixed_costs(quote_id);
CREATE INDEX idx_quote_fixed_costs_category ON quote_fixed_costs(category_id);

CREATE TABLE fiscal_profile_old (
	id INTEGER PRIMARY KEY CHECK (id = 1), regime TEXT NOT NULL DEFAULT '',
	das_monthly_mei REAL NOT NULL DEFAULT 0, productive_hours_month REAL NOT NULL DEFAULT 0,
	hybrid_enabled INTEGER NOT NULL DEFAULT 0, cbs_rate REAL NOT NULL DEFAULT 0,
	ibs_rate REAL NOT NULL DEFAULT 0, reduced_das_rate REAL NOT NULL DEFAULT 0,
	input_credit_percent REAL NOT NULL DEFAULT 0, default_fiscal_rate_id INTEGER NOT NULL DEFAULT 0
);
INSERT INTO fiscal_profile_old SELECT id, regime, das_monthly_mei / 100.0, productive_hours_month, hybrid_enabled,
	cbs_rate / 10000.0, ibs_rate / 10000.0, reduced_das_rate / 10000.0, input_credit_percent / 10000.0, default_fiscal_rate_id
FROM fiscal_profile;
DROP TABLE fiscal_profile;
ALTER TABLE fiscal_profile_old RENAME TO fiscal_profile;

CREATE TABLE fiscal_rates_old (id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE, rate REAL NOT NULL DEFAULT 0);
INSERT INTO fiscal_rates_old SELECT id, name, rate / 10000.0 FROM fiscal_rates;
DROP TABLE fiscal_rates;
ALTER TABLE fiscal_rates_old RENAME TO fiscal_rates;

CREATE TABLE sales_channels_old (
	id INTEGER PRIMARY KEY AUTOINCREMENT, name TEXT NOT NULL UNIQUE,
	commission_percent REAL NOT NULL DEFAULT 0, fixed_fee REAL NOT NULL DEFAULT 0,
	seller_freight REAL NOT NULL DEFAULT 0, tiers_json TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO sales_channels_old SELECT id, name, commission_percent / 10000.0, fixed_fee / 100.0, seller_freight / 100.0, tiers_json FROM sales_channels;
DROP TABLE sales_channels;
ALTER TABLE sales_channels_old RENAME TO sales_channels;

CREATE TABLE production_tickets_old (
	id INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id INTEGER NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
	quote_id INTEGER REFERENCES quotes(id) ON DELETE SET NULL,
	quote_ref_id INTEGER NOT NULL DEFAULT 0, agreed_price REAL NOT NULL DEFAULT 0,
	quote_name_snapshot TEXT,
	column_id INTEGER NOT NULL REFERENCES production_columns(id) ON DELETE RESTRICT,
	created_at TEXT NOT NULL, updated_at TEXT NOT NULL, cancellation_note TEXT NOT NULL DEFAULT ''
);
INSERT INTO production_tickets_old SELECT id, order_id, quote_id, quote_ref_id, agreed_price / 100.0,
	quote_name_snapshot, column_id, created_at, updated_at, cancellation_note FROM production_tickets;
DROP TABLE production_tickets;
ALTER TABLE production_tickets_old RENAME TO production_tickets;
CREATE INDEX idx_production_tickets_order_column ON production_tickets(order_id, column_id, id);
CREATE INDEX idx_production_tickets_quote ON production_tickets(quote_id);
CREATE INDEX idx_production_tickets_column ON production_tickets(column_id);

DROP TABLE IF EXISTS schema_meta;
