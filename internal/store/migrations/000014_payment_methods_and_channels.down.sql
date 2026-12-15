-- Best-effort rollback of the channel/payment method split. Legacy custom
-- payment methods are converted back into direct sales channels.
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
)
SELECT name,
	CASE WHEN payment_gateway_rate > 0 OR anticipation_fee > 0 THEN 'DIRECT_CARD_LINK' ELSE 'DIRECT_PIX_CASH' END,
	NULL, fixed_fee_per_order, payment_gateway_rate, anticipation_fee, is_default, created_at, updated_at
FROM payment_methods;

CREATE TABLE orders_old (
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

INSERT INTO orders_old (
	id, code, status, client_id, client_name, client_document, client_phone,
	client_address_snapshot, sales_channel_id, items_subtotal, discount_amount,
	customer_shipping_paid, shipping_cost_paid_by_seller, seller_shipping_subsidy_override,
	seller_shipping_subsidy, total_paid_by_customer, total_production_cost, total_tax_amount,
	total_fees_amount, net_profit, commission_rate_snapshot, fixed_fee_snapshot,
	payment_gateway_rate_snapshot, anticipation_fee_snapshot, sales_channel_snapshot_json,
	notes, order_date, confirmed_at, created_at, updated_at
)
SELECT
	o.id, o.code, o.status, o.client_id, o.client_name, o.client_document, o.client_phone,
	o.client_address_snapshot,
	COALESCE((SELECT id FROM sales_channels WHERE name = o.payment_method_name_snapshot),
		(SELECT id FROM sales_channels WHERE is_default = 1 LIMIT 1)),
	o.items_subtotal, o.discount_amount, o.customer_shipping_paid,
	o.shipping_cost_paid_by_seller, o.seller_shipping_subsidy_override, o.seller_shipping_subsidy,
	o.total_paid_by_customer, o.total_production_cost, o.total_tax_amount, o.total_fees_amount,
	o.net_profit, o.commission_rate_snapshot,
	o.fixed_fee_snapshot + o.payment_fixed_fee_snapshot, o.payment_gateway_rate_snapshot,
	o.anticipation_fee_snapshot, o.sales_channel_snapshot_json, o.notes, o.order_date,
	o.confirmed_at, o.created_at, o.updated_at
FROM orders o;

DROP TABLE orders;
ALTER TABLE orders_old RENAME TO orders;
CREATE INDEX idx_orders_status_created ON orders(status, created_at DESC, id DESC);
CREATE INDEX idx_orders_client_created ON orders(client_id, created_at DESC, id DESC);
CREATE INDEX idx_orders_channel ON orders(sales_channel_id);
CREATE INDEX idx_orders_order_date ON orders(order_date DESC, id DESC);

DROP TABLE payment_methods;
