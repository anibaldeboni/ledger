-- Commercial orders: clients, typed sales channels, orders/items and links to
-- the existing production board. Money is INTEGER cents, rates are INTEGER bp.

-- Retires the legacy flat channel table (kept as legacy_sales_channels by the
-- Go upgrade path when it still holds custom data) before reusing the name.
DROP TABLE IF EXISTS sales_channels;

CREATE TABLE clients (
	id          INTEGER PRIMARY KEY AUTOINCREMENT,
	name        TEXT NOT NULL CHECK (length(trim(name)) > 0),
	document    TEXT NOT NULL DEFAULT '',
	phone       TEXT NOT NULL DEFAULT '',
	zip_code    TEXT NOT NULL DEFAULT '',
	street      TEXT NOT NULL DEFAULT '',
	number      TEXT NOT NULL DEFAULT '',
	complement  TEXT NOT NULL DEFAULT '',
	neighborhood TEXT NOT NULL DEFAULT '',
	city        TEXT NOT NULL DEFAULT '',
	state       TEXT NOT NULL DEFAULT '',
	notes       TEXT NOT NULL DEFAULT '',
	created_at  TEXT NOT NULL,
	updated_at  TEXT NOT NULL
);
CREATE INDEX idx_clients_document ON clients(document);
CREATE INDEX idx_clients_phone ON clients(phone);

CREATE TABLE sales_channels (
	id                   INTEGER PRIMARY KEY AUTOINCREMENT,
	name                 TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
	channel_type         TEXT NOT NULL CHECK (channel_type IN ('MARKETPLACE', 'DIRECT_PIX_CASH', 'DIRECT_CARD_LINK')),
	marketplace_id       INTEGER REFERENCES marketplaces(id) ON DELETE RESTRICT,
	fixed_fee_per_order  INTEGER NOT NULL DEFAULT 0 CHECK (fixed_fee_per_order >= 0),
	payment_gateway_rate INTEGER NOT NULL DEFAULT 0 CHECK (payment_gateway_rate >= 0),
	anticipation_fee     INTEGER NOT NULL DEFAULT 0 CHECK (anticipation_fee >= 0),
	is_default           INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
	created_at           TEXT NOT NULL,
	updated_at           TEXT NOT NULL,
	CHECK (
		(channel_type = 'MARKETPLACE' AND marketplace_id IS NOT NULL) OR
		(channel_type <> 'MARKETPLACE' AND marketplace_id IS NULL)
	)
);
CREATE UNIQUE INDEX idx_sales_channels_default ON sales_channels(is_default) WHERE is_default = 1;
CREATE INDEX idx_sales_channels_marketplace ON sales_channels(marketplace_id);

INSERT INTO sales_channels (
	name, channel_type, marketplace_id, fixed_fee_per_order, payment_gateway_rate,
	anticipation_fee, is_default, created_at, updated_at
) VALUES
	('Pix / Dinheiro', 'DIRECT_PIX_CASH', NULL, 0, 0, 0, 1,
	 strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
	('Cartão / Link', 'DIRECT_CARD_LINK', NULL, 0, 0, 0, 0,
	 strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

CREATE TABLE orders (
	id                              INTEGER PRIMARY KEY AUTOINCREMENT,
	code                            TEXT NOT NULL UNIQUE,
	status                          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'completed', 'canceled')),
	client_id                       INTEGER REFERENCES clients(id) ON DELETE SET NULL,
	client_name                     TEXT NOT NULL DEFAULT '',
	client_document                 TEXT NOT NULL DEFAULT '',
	client_phone                    TEXT NOT NULL DEFAULT '',
	client_address_snapshot         TEXT NOT NULL DEFAULT '{}',
	sales_channel_id                INTEGER NOT NULL REFERENCES sales_channels(id) ON DELETE RESTRICT,
	items_subtotal                  INTEGER NOT NULL DEFAULT 0,
	discount_amount                 INTEGER NOT NULL DEFAULT 0,
	customer_shipping_paid          INTEGER NOT NULL DEFAULT 0,
	shipping_cost_paid_by_seller    INTEGER NOT NULL DEFAULT 0,
	seller_shipping_subsidy_override INTEGER NOT NULL DEFAULT 0 CHECK (seller_shipping_subsidy_override IN (0, 1)),
	seller_shipping_subsidy         INTEGER NOT NULL DEFAULT 0,
	total_paid_by_customer          INTEGER NOT NULL DEFAULT 0,
	total_production_cost           INTEGER NOT NULL DEFAULT 0,
	total_tax_amount                INTEGER NOT NULL DEFAULT 0,
	total_fees_amount               INTEGER NOT NULL DEFAULT 0,
	net_profit                      INTEGER NOT NULL DEFAULT 0,
	commission_rate_snapshot        INTEGER NOT NULL DEFAULT 0,
	fixed_fee_snapshot              INTEGER NOT NULL DEFAULT 0,
	payment_gateway_rate_snapshot   INTEGER NOT NULL DEFAULT 0,
	anticipation_fee_snapshot       INTEGER NOT NULL DEFAULT 0,
	sales_channel_snapshot_json     TEXT NOT NULL DEFAULT '',
	notes                           TEXT NOT NULL DEFAULT '',
	order_date                      TEXT NOT NULL DEFAULT '',
	confirmed_at                    TEXT NOT NULL DEFAULT '',
	created_at                      TEXT NOT NULL,
	updated_at                      TEXT NOT NULL
);
CREATE INDEX idx_orders_status_created ON orders(status, created_at DESC, id DESC);
CREATE INDEX idx_orders_client_created ON orders(client_id, created_at DESC, id DESC);
CREATE INDEX idx_orders_channel ON orders(sales_channel_id);
CREATE INDEX idx_orders_order_date ON orders(order_date DESC, id DESC);

CREATE TABLE order_items (
	id                       INTEGER PRIMARY KEY AUTOINCREMENT,
	order_id                 INTEGER NOT NULL REFERENCES orders(id) ON DELETE CASCADE,
	product_id               INTEGER REFERENCES products(id) ON DELETE SET NULL,
	product_name             TEXT NOT NULL DEFAULT '',
	quantity                 INTEGER NOT NULL DEFAULT 1 CHECK (quantity > 0),
	unit_price               INTEGER NOT NULL DEFAULT 0,
	discount_allocated       INTEGER NOT NULL DEFAULT 0,
	production_cost_snapshot INTEGER NOT NULL DEFAULT 0,
	tax_rate_snapshot        INTEGER NOT NULL DEFAULT 0,
	tax_amount               INTEGER NOT NULL DEFAULT 0,
	das_amount               INTEGER NOT NULL DEFAULT 0,
	cbs_amount               INTEGER NOT NULL DEFAULT 0,
	ibs_amount               INTEGER NOT NULL DEFAULT 0,
	tax_snapshot_json        TEXT NOT NULL DEFAULT '',
	created_at               TEXT NOT NULL,
	updated_at               TEXT NOT NULL
);
CREATE INDEX idx_order_items_order ON order_items(order_id, id);
CREATE INDEX idx_order_items_product ON order_items(product_id);

ALTER TABLE production_orders ADD COLUMN sales_order_id INTEGER REFERENCES orders(id) ON DELETE SET NULL;
CREATE INDEX idx_production_orders_sales_order ON production_orders(sales_order_id);

ALTER TABLE production_tickets ADD COLUMN sales_order_item_id INTEGER REFERENCES order_items(id) ON DELETE SET NULL;
CREATE INDEX idx_production_tickets_sales_order_item ON production_tickets(sales_order_item_id);
