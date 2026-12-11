-- Tax engine: global fiscal profile, named Simples rates, sales channels with
-- price tiers, printer maintenance cost and the per-quote pricing snapshot.

ALTER TABLE printers ADD COLUMN maintenance_per_hour REAL NOT NULL DEFAULT 0;

CREATE TABLE fiscal_profile (
	id                      INTEGER PRIMARY KEY CHECK (id = 1),
	regime                  TEXT NOT NULL DEFAULT '',
	das_monthly_mei         REAL NOT NULL DEFAULT 0,
	productive_hours_month  REAL NOT NULL DEFAULT 0,
	hybrid_enabled          INTEGER NOT NULL DEFAULT 0,
	cbs_rate                REAL NOT NULL DEFAULT 0,
	ibs_rate                REAL NOT NULL DEFAULT 0,
	reduced_das_rate        REAL NOT NULL DEFAULT 0,
	input_credit_percent    REAL NOT NULL DEFAULT 0,
	default_fiscal_rate_id  INTEGER NOT NULL DEFAULT 0
);

CREATE TABLE fiscal_rates (
	id   INTEGER PRIMARY KEY AUTOINCREMENT,
	name TEXT NOT NULL UNIQUE,
	rate REAL NOT NULL DEFAULT 0
);

CREATE TABLE sales_channels (
	id                 INTEGER PRIMARY KEY AUTOINCREMENT,
	name               TEXT NOT NULL UNIQUE,
	commission_percent REAL NOT NULL DEFAULT 0,
	fixed_fee          REAL NOT NULL DEFAULT 0,
	seller_freight     REAL NOT NULL DEFAULT 0,
	tiers_json         TEXT NOT NULL DEFAULT '[]'
);

-- Editable examples; the UI warns that the real platform rates must be checked.
INSERT INTO sales_channels (name, commission_percent, fixed_fee, seller_freight, tiers_json) VALUES
	('Shopee', 0.14, 4.00, 0, '[]'),
	('Mercado Livre', 0.16, 0, 0, '[]'),
	('Elo7', 0.12, 0, 0, '[]');

ALTER TABLE quotes ADD COLUMN pricing_snapshot_json TEXT NOT NULL DEFAULT '';
