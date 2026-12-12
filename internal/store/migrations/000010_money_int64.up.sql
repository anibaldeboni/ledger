-- Money and rates become exact integers:
--   * money: INTEGER cents (1 BRL = 100)
--   * rates: INTEGER basis points (1% = 100 bp, 100% = 10000)
-- JSON snapshots are migrated in Go after this schema migration.

CREATE TABLE schema_meta (
	key   TEXT PRIMARY KEY,
	value TEXT NOT NULL DEFAULT ''
);

CREATE TABLE printers_new (
	id                 INTEGER PRIMARY KEY AUTOINCREMENT,
	name               TEXT NOT NULL,
	purchase_price     INTEGER NOT NULL DEFAULT 0,
	resale_price       INTEGER NOT NULL DEFAULT 0,
	lifespan_hours     REAL NOT NULL DEFAULT 0,
	power_watts        REAL NOT NULL DEFAULT 0,
	maintenance_per_hour INTEGER NOT NULL DEFAULT 0
);
INSERT INTO printers_new (id, name, purchase_price, resale_price, lifespan_hours, power_watts, maintenance_per_hour)
SELECT id, name,
	CAST(ROUND(purchase_price * 100) AS INTEGER),
	CAST(ROUND(resale_price * 100) AS INTEGER),
	lifespan_hours, power_watts,
	CAST(ROUND(maintenance_per_hour * 100) AS INTEGER)
FROM printers;
DROP TABLE printers;
ALTER TABLE printers_new RENAME TO printers;

CREATE TABLE tariffs_new (
	id        INTEGER PRIMARY KEY AUTOINCREMENT,
	name      TEXT NOT NULL,
	kwh_price INTEGER NOT NULL DEFAULT 0
);
INSERT INTO tariffs_new (id, name, kwh_price)
SELECT id, name, CAST(ROUND(kwh_price * 100) AS INTEGER) FROM tariffs;
DROP TABLE tariffs;
ALTER TABLE tariffs_new RENAME TO tariffs;

CREATE TABLE filaments_new (
	id           INTEGER PRIMARY KEY AUTOINCREMENT,
	name         TEXT NOT NULL,
	material     TEXT NOT NULL DEFAULT '',
	color        TEXT NOT NULL DEFAULT '',
	price_per_kg INTEGER NOT NULL DEFAULT 0,
	source       TEXT NOT NULL DEFAULT 'manual',
	spoolman_id  INTEGER UNIQUE
);
INSERT INTO filaments_new (id, name, material, color, price_per_kg, source, spoolman_id)
SELECT id, name, material, color,
	CAST(ROUND(price_per_kg * 100) AS INTEGER),
	source, spoolman_id
FROM filaments;
DROP TABLE filaments;
ALTER TABLE filaments_new RENAME TO filaments;

CREATE TABLE cost_categories_new (
	id            INTEGER PRIMARY KEY AUTOINCREMENT,
	name          TEXT NOT NULL UNIQUE,
	default_value INTEGER NOT NULL DEFAULT 0
);
INSERT INTO cost_categories_new (id, name, default_value)
SELECT id, name, CAST(ROUND(default_value * 100) AS INTEGER) FROM cost_categories;
DROP TABLE cost_categories;
ALTER TABLE cost_categories_new RENAME TO cost_categories;

CREATE TABLE quotes_new (
	id                   INTEGER PRIMARY KEY AUTOINCREMENT,
	name                 TEXT NOT NULL,
	printer_id           INTEGER NOT NULL REFERENCES printers(id),
	tariff_id            INTEGER NOT NULL REFERENCES tariffs(id),
	margin_percent       INTEGER NOT NULL DEFAULT 0,
	final_price          INTEGER NOT NULL DEFAULT 0,
	created_at           TEXT NOT NULL,
	updated_at           TEXT NOT NULL,
	pricing_snapshot_json TEXT NOT NULL DEFAULT ''
);
INSERT INTO quotes_new (id, name, printer_id, tariff_id, margin_percent, final_price, created_at, updated_at, pricing_snapshot_json)
SELECT id, name, printer_id, tariff_id,
	CAST(ROUND(margin_percent * 100) AS INTEGER),
	CAST(ROUND(final_price * 100) AS INTEGER),
	created_at, updated_at, pricing_snapshot_json
FROM quotes;
DROP TABLE quotes;
ALTER TABLE quotes_new RENAME TO quotes;
CREATE INDEX idx_quotes_updated_at ON quotes(updated_at DESC, id DESC);
CREATE INDEX idx_quotes_printer ON quotes(printer_id);
CREATE INDEX idx_quotes_tariff ON quotes(tariff_id);

CREATE TABLE quote_fixed_costs_new (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	quote_id    INTEGER NOT NULL REFERENCES quotes(id) ON DELETE CASCADE,
	category_id INTEGER NOT NULL REFERENCES cost_categories(id),
	value       INTEGER NOT NULL DEFAULT 0
);
INSERT INTO quote_fixed_costs_new (id, quote_id, category_id, value)
SELECT id, quote_id, category_id, CAST(ROUND(value * 100) AS INTEGER) FROM quote_fixed_costs;
DROP TABLE quote_fixed_costs;
ALTER TABLE quote_fixed_costs_new RENAME TO quote_fixed_costs;
CREATE INDEX idx_quote_fixed_costs_quote ON quote_fixed_costs(quote_id);
CREATE INDEX idx_quote_fixed_costs_category ON quote_fixed_costs(category_id);

CREATE TABLE fiscal_profile_new (
	id                      INTEGER PRIMARY KEY CHECK (id = 1),
	regime                  TEXT NOT NULL DEFAULT '',
	das_monthly_mei         INTEGER NOT NULL DEFAULT 0,
	productive_hours_month  REAL NOT NULL DEFAULT 0,
	hybrid_enabled          INTEGER NOT NULL DEFAULT 0,
	cbs_rate                INTEGER NOT NULL DEFAULT 0,
	ibs_rate                INTEGER NOT NULL DEFAULT 0,
	reduced_das_rate        INTEGER NOT NULL DEFAULT 0,
	input_credit_percent    INTEGER NOT NULL DEFAULT 0,
	default_fiscal_rate_id  INTEGER NOT NULL DEFAULT 0
);
INSERT INTO fiscal_profile_new (
	id, regime, das_monthly_mei, productive_hours_month, hybrid_enabled,
	cbs_rate, ibs_rate, reduced_das_rate, input_credit_percent, default_fiscal_rate_id
)
SELECT id, regime,
	CAST(ROUND(das_monthly_mei * 100) AS INTEGER),
	productive_hours_month,
	hybrid_enabled,
	CAST(ROUND(cbs_rate * 10000) AS INTEGER),
	CAST(ROUND(ibs_rate * 10000) AS INTEGER),
	CAST(ROUND(reduced_das_rate * 10000) AS INTEGER),
	CAST(ROUND(input_credit_percent * 10000) AS INTEGER),
	default_fiscal_rate_id
FROM fiscal_profile;
DROP TABLE fiscal_profile;
ALTER TABLE fiscal_profile_new RENAME TO fiscal_profile;

CREATE TABLE fiscal_rates_new (
	id   INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL UNIQUE,
	rate INTEGER NOT NULL DEFAULT 0
);
INSERT INTO fiscal_rates_new (id, name, rate)
SELECT id, name, CAST(ROUND(rate * 10000) AS INTEGER) FROM fiscal_rates;
DROP TABLE fiscal_rates;
ALTER TABLE fiscal_rates_new RENAME TO fiscal_rates;

CREATE TABLE sales_channels_new (
	id                 INTEGER PRIMARY KEY AUTOINCREMENT,
	name               TEXT NOT NULL UNIQUE,
	commission_percent INTEGER NOT NULL DEFAULT 0,
	fixed_fee          INTEGER NOT NULL DEFAULT 0,
	seller_freight     INTEGER NOT NULL DEFAULT 0,
	tiers_json         TEXT NOT NULL DEFAULT '[]'
);
INSERT INTO sales_channels_new (id, name, commission_percent, fixed_fee, seller_freight, tiers_json)
SELECT id, name,
	CAST(ROUND(commission_percent * 10000) AS INTEGER),
	CAST(ROUND(fixed_fee * 100) AS INTEGER),
	CAST(ROUND(seller_freight * 100) AS INTEGER),
	tiers_json
FROM sales_channels;
DROP TABLE sales_channels;
ALTER TABLE sales_channels_new RENAME TO sales_channels;

CREATE TABLE production_tickets_new (
	id                  INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id            INTEGER NOT NULL REFERENCES production_orders(id) ON DELETE RESTRICT,
	quote_id            INTEGER REFERENCES quotes(id) ON DELETE SET NULL,
	quote_ref_id        INTEGER NOT NULL DEFAULT 0,
	agreed_price        INTEGER NOT NULL DEFAULT 0,
	quote_name_snapshot TEXT,
	column_id           INTEGER NOT NULL REFERENCES production_columns(id) ON DELETE RESTRICT,
	created_at          TEXT NOT NULL,
	updated_at          TEXT NOT NULL,
	cancellation_note   TEXT NOT NULL DEFAULT ''
);
INSERT INTO production_tickets_new (
	id, order_id, quote_id, quote_ref_id, agreed_price, quote_name_snapshot,
	column_id, created_at, updated_at, cancellation_note
)
SELECT id, order_id, quote_id, quote_ref_id,
	CAST(ROUND(agreed_price * 100) AS INTEGER),
	quote_name_snapshot, column_id, created_at, updated_at, cancellation_note
FROM production_tickets;
DROP TABLE production_tickets;
ALTER TABLE production_tickets_new RENAME TO production_tickets;
CREATE INDEX idx_production_tickets_order_column ON production_tickets(order_id, column_id, id);
CREATE INDEX idx_production_tickets_quote ON production_tickets(quote_id);
CREATE INDEX idx_production_tickets_column ON production_tickets(column_id);
