-- Data-driven marketplace rules. Money is INTEGER cents and rates are INTEGER
-- basis points, both established by migration 000010.

CREATE TABLE marketplaces (
	id                INTEGER PRIMARY KEY AUTOINCREMENT,
	slug              TEXT NOT NULL UNIQUE,
	name              TEXT NOT NULL,
	builtin           INTEGER NOT NULL DEFAULT 0,
	legacy_channel_id INTEGER UNIQUE,
	notes             TEXT NOT NULL DEFAULT '',
	created_at        TEXT NOT NULL DEFAULT ''
);

CREATE TABLE marketplace_versions (
	id             INTEGER PRIMARY KEY AUTOINCREMENT,
	marketplace_id INTEGER NOT NULL REFERENCES marketplaces(id) ON DELETE CASCADE,
	revision       INTEGER NOT NULL,
	label          TEXT NOT NULL,
	effective_from TEXT NOT NULL DEFAULT '',
	active         INTEGER NOT NULL DEFAULT 0,
	notes          TEXT NOT NULL DEFAULT '',
	inputs_json    TEXT NOT NULL DEFAULT '[]',
	UNIQUE(marketplace_id, revision)
);
CREATE UNIQUE INDEX idx_marketplace_versions_active
	ON marketplace_versions(marketplace_id) WHERE active = 1;

CREATE TABLE marketplace_weight_tables (
	id         INTEGER PRIMARY KEY AUTOINCREMENT,
	version_id INTEGER NOT NULL REFERENCES marketplace_versions(id) ON DELETE CASCADE,
	name       TEXT NOT NULL
);
CREATE INDEX idx_marketplace_weight_tables_version ON marketplace_weight_tables(version_id);

CREATE TABLE marketplace_weight_rows (
	id              INTEGER PRIMARY KEY AUTOINCREMENT,
	table_id        INTEGER NOT NULL REFERENCES marketplace_weight_tables(id) ON DELETE CASCADE,
	priority        INTEGER NOT NULL DEFAULT 0,
	weight_min_g    INTEGER NOT NULL DEFAULT 0,
	weight_max_g    INTEGER NOT NULL DEFAULT 0,
	price_min_cents INTEGER NOT NULL DEFAULT 0,
	price_max_cents INTEGER NOT NULL DEFAULT 0,
	reputation      TEXT NOT NULL DEFAULT '',
	amount_cents    INTEGER NOT NULL DEFAULT 0
);
CREATE INDEX idx_marketplace_weight_rows_table ON marketplace_weight_rows(table_id, priority);

CREATE TABLE marketplace_rules (
	id              INTEGER PRIMARY KEY AUTOINCREMENT,
	version_id      INTEGER NOT NULL REFERENCES marketplace_versions(id) ON DELETE CASCADE,
	group_key       TEXT NOT NULL,
	kind            TEXT NOT NULL,
	calc            TEXT NOT NULL,
	label           TEXT NOT NULL DEFAULT '',
	priority        INTEGER NOT NULL DEFAULT 0,
	enabled         INTEGER NOT NULL DEFAULT 1,
	rate_bp         INTEGER NOT NULL DEFAULT 0,
	amount_cents    INTEGER NOT NULL DEFAULT 0,
	weight_table_id INTEGER NOT NULL DEFAULT 0,
	cap_bp          INTEGER NOT NULL DEFAULT 0,
	cap_base        TEXT NOT NULL DEFAULT 'unit',
	target_group    TEXT NOT NULL DEFAULT '',
	per_unit        INTEGER NOT NULL DEFAULT 0,
	price_min_cents INTEGER NOT NULL DEFAULT 0,
	price_max_cents INTEGER NOT NULL DEFAULT 0,
	order_min_cents INTEGER NOT NULL DEFAULT 0,
	order_max_cents INTEGER NOT NULL DEFAULT 0,
	weight_min_g    INTEGER NOT NULL DEFAULT 0,
	weight_max_g    INTEGER NOT NULL DEFAULT 0,
	listing_type    TEXT NOT NULL DEFAULT '',
	category        TEXT NOT NULL DEFAULT '',
	exposure        TEXT NOT NULL DEFAULT '',
	shipping_mode   TEXT NOT NULL DEFAULT '',
	reputation      TEXT NOT NULL DEFAULT '',
	account_type    TEXT NOT NULL DEFAULT '',
	sale_status     TEXT NOT NULL DEFAULT '',
	min_orders_90d  INTEGER NOT NULL DEFAULT 0,
	campaign_only   INTEGER NOT NULL DEFAULT 0,
	freight_only    INTEGER NOT NULL DEFAULT 0,
	notes           TEXT NOT NULL DEFAULT ''
);
CREATE INDEX idx_marketplace_rules_version ON marketplace_rules(version_id, group_key, priority);
