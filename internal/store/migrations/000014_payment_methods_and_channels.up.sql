-- Separates payment methods from sales channels. Sales channels are now the
-- built-in "Venda direta" plus configured marketplaces; payment methods are a
-- first-class configurable entity with their own fees.

CREATE TABLE payment_methods (
	id                   INTEGER PRIMARY KEY AUTOINCREMENT,
	name                 TEXT NOT NULL UNIQUE CHECK (length(trim(name)) > 0),
	fixed_fee_per_order  INTEGER NOT NULL DEFAULT 0 CHECK (fixed_fee_per_order >= 0),
	payment_gateway_rate INTEGER NOT NULL DEFAULT 0 CHECK (payment_gateway_rate >= 0),
	anticipation_fee     INTEGER NOT NULL DEFAULT 0 CHECK (anticipation_fee >= 0),
	is_default           INTEGER NOT NULL DEFAULT 0 CHECK (is_default IN (0, 1)),
	created_at           TEXT NOT NULL,
	updated_at           TEXT NOT NULL
);
CREATE UNIQUE INDEX idx_payment_methods_default ON payment_methods(is_default) WHERE is_default = 1;

INSERT INTO payment_methods (
	name, fixed_fee_per_order, payment_gateway_rate, anticipation_fee, is_default, created_at, updated_at
) VALUES
	('Pix', 0, 0, 0, 1, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
	('Dinheiro', 0, 0, 0, 0, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now')),
	('Cartão', 0, 0, 0, 0, strftime('%Y-%m-%dT%H:%M:%SZ', 'now'), strftime('%Y-%m-%dT%H:%M:%SZ', 'now'));

-- Preserve the fees configured on the old direct sales channels, if any.
UPDATE payment_methods SET
	fixed_fee_per_order = COALESCE((SELECT fixed_fee_per_order FROM sales_channels WHERE channel_type = 'DIRECT_PIX_CASH' ORDER BY is_default DESC, id LIMIT 1), 0),
	payment_gateway_rate = COALESCE((SELECT payment_gateway_rate FROM sales_channels WHERE channel_type = 'DIRECT_PIX_CASH' ORDER BY is_default DESC, id LIMIT 1), 0),
	anticipation_fee = COALESCE((SELECT anticipation_fee FROM sales_channels WHERE channel_type = 'DIRECT_PIX_CASH' ORDER BY is_default DESC, id LIMIT 1), 0)
WHERE name = 'Pix';
UPDATE payment_methods SET
	fixed_fee_per_order = COALESCE((SELECT fixed_fee_per_order FROM sales_channels WHERE channel_type = 'DIRECT_CARD_LINK' ORDER BY is_default DESC, id LIMIT 1), 0),
	payment_gateway_rate = COALESCE((SELECT payment_gateway_rate FROM sales_channels WHERE channel_type = 'DIRECT_CARD_LINK' ORDER BY is_default DESC, id LIMIT 1), 0),
	anticipation_fee = COALESCE((SELECT anticipation_fee FROM sales_channels WHERE channel_type = 'DIRECT_CARD_LINK' ORDER BY is_default DESC, id LIMIT 1), 0)
WHERE name = 'Cartão';
INSERT OR IGNORE INTO payment_methods (
	name, fixed_fee_per_order, payment_gateway_rate, anticipation_fee, is_default, created_at, updated_at
)
SELECT name, fixed_fee_per_order, payment_gateway_rate, anticipation_fee, 0, created_at, updated_at
FROM sales_channels
WHERE channel_type <> 'MARKETPLACE'
	AND name NOT IN ('Pix / Dinheiro', 'Cartão / Link', 'Pix', 'Dinheiro', 'Cartão');

CREATE TABLE orders_new (
	id                              INTEGER PRIMARY KEY AUTOINCREMENT,
	code                            TEXT NOT NULL UNIQUE,
	status                          TEXT NOT NULL DEFAULT 'draft' CHECK (status IN ('draft', 'confirmed', 'completed', 'canceled')),
	client_id                       INTEGER REFERENCES clients(id) ON DELETE SET NULL,
	client_name                     TEXT NOT NULL DEFAULT '',
	client_document                 TEXT NOT NULL DEFAULT '',
	client_phone                    TEXT NOT NULL DEFAULT '',
	client_address_snapshot         TEXT NOT NULL DEFAULT '{}',
	sales_channel_type              TEXT NOT NULL DEFAULT 'DIRECT' CHECK (sales_channel_type IN ('DIRECT', 'MARKETPLACE')),
	marketplace_id                  INTEGER REFERENCES marketplaces(id) ON DELETE RESTRICT,
	payment_method_id               INTEGER NOT NULL REFERENCES payment_methods(id) ON DELETE RESTRICT,
	payment_method_name_snapshot    TEXT NOT NULL DEFAULT '',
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
	payment_fixed_fee_snapshot      INTEGER NOT NULL DEFAULT 0,
	payment_gateway_rate_snapshot   INTEGER NOT NULL DEFAULT 0,
	anticipation_fee_snapshot       INTEGER NOT NULL DEFAULT 0,
	sales_channel_snapshot_json     TEXT NOT NULL DEFAULT '',
	notes                           TEXT NOT NULL DEFAULT '',
	order_date                      TEXT NOT NULL DEFAULT '',
	confirmed_at                    TEXT NOT NULL DEFAULT '',
	created_at                      TEXT NOT NULL,
	updated_at                      TEXT NOT NULL,
	CHECK (
		(sales_channel_type = 'MARKETPLACE' AND marketplace_id IS NOT NULL) OR
		(sales_channel_type = 'DIRECT' AND marketplace_id IS NULL)
	)
);

INSERT INTO orders_new (
	id, code, status, client_id, client_name, client_document, client_phone,
	client_address_snapshot, sales_channel_type, marketplace_id, payment_method_id,
	payment_method_name_snapshot, items_subtotal, discount_amount, customer_shipping_paid,
	shipping_cost_paid_by_seller, seller_shipping_subsidy_override, seller_shipping_subsidy,
	total_paid_by_customer, total_production_cost, total_tax_amount, total_fees_amount,
	net_profit, commission_rate_snapshot, fixed_fee_snapshot, payment_fixed_fee_snapshot,
	payment_gateway_rate_snapshot, anticipation_fee_snapshot, sales_channel_snapshot_json,
	notes, order_date, confirmed_at, created_at, updated_at
)
SELECT
	o.id, o.code, o.status, o.client_id, o.client_name, o.client_document, o.client_phone,
	o.client_address_snapshot,
	CASE WHEN sc.channel_type = 'MARKETPLACE' THEN 'MARKETPLACE' ELSE 'DIRECT' END,
	CASE WHEN sc.channel_type = 'MARKETPLACE' THEN sc.marketplace_id ELSE NULL END,
	CASE
		WHEN sc.channel_type = 'DIRECT_CARD_LINK' THEN COALESCE((SELECT id FROM payment_methods WHERE name = 'Cartão'), (SELECT id FROM payment_methods WHERE is_default = 1 LIMIT 1))
		WHEN sc.channel_type = 'DIRECT_PIX_CASH' THEN COALESCE((SELECT id FROM payment_methods WHERE name = 'Pix'), (SELECT id FROM payment_methods WHERE is_default = 1 LIMIT 1))
		ELSE COALESCE((SELECT id FROM payment_methods WHERE name = sc.name), (SELECT id FROM payment_methods WHERE is_default = 1 LIMIT 1))
	END,
	CASE
		WHEN sc.channel_type = 'DIRECT_CARD_LINK' THEN 'Cartão'
		WHEN sc.channel_type = 'DIRECT_PIX_CASH' THEN 'Pix'
		WHEN sc.channel_type = 'MARKETPLACE' THEN COALESCE((SELECT name FROM payment_methods WHERE is_default = 1 LIMIT 1), 'Pix')
		ELSE COALESCE(sc.name, 'Pix')
	END,
	o.items_subtotal, o.discount_amount, o.customer_shipping_paid,
	o.shipping_cost_paid_by_seller, o.seller_shipping_subsidy_override, o.seller_shipping_subsidy,
	o.total_paid_by_customer, o.total_production_cost, o.total_tax_amount, o.total_fees_amount,
	o.net_profit, o.commission_rate_snapshot,
	CASE WHEN sc.channel_type = 'MARKETPLACE' THEN o.fixed_fee_snapshot ELSE 0 END,
	CASE WHEN sc.channel_type IN ('DIRECT_PIX_CASH', 'DIRECT_CARD_LINK') THEN o.fixed_fee_snapshot ELSE 0 END,
	o.payment_gateway_rate_snapshot, o.anticipation_fee_snapshot,
	CASE
		WHEN sc.channel_type = 'MARKETPLACE' THEN o.sales_channel_snapshot_json
		ELSE '{"channel":{"id":0,"name":"Venda direta","channelType":"DIRECT","marketplaceId":0,"isDefault":true}}'
	END,
	o.notes, o.order_date, o.confirmed_at, o.created_at, o.updated_at
FROM orders o
LEFT JOIN sales_channels sc ON sc.id = o.sales_channel_id;

DROP TABLE orders;
ALTER TABLE orders_new RENAME TO orders;
CREATE INDEX idx_orders_status_created ON orders(status, created_at DESC, id DESC);
CREATE INDEX idx_orders_client_created ON orders(client_id, created_at DESC, id DESC);
CREATE INDEX idx_orders_channel ON orders(sales_channel_type, marketplace_id);
CREATE INDEX idx_orders_payment_method ON orders(payment_method_id);
CREATE INDEX idx_orders_order_date ON orders(order_date DESC, id DESC);

DROP TABLE IF EXISTS sales_channels;
