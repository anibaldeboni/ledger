DROP INDEX IF EXISTS idx_production_tickets_sales_order_item;
ALTER TABLE production_tickets DROP COLUMN sales_order_item_id;
DROP INDEX IF EXISTS idx_production_orders_sales_order;
ALTER TABLE production_orders DROP COLUMN sales_order_id;

DROP INDEX IF EXISTS idx_order_items_product;
DROP INDEX IF EXISTS idx_order_items_order;
DROP TABLE IF EXISTS order_items;

DROP INDEX IF EXISTS idx_orders_order_date;
DROP INDEX IF EXISTS idx_orders_channel;
DROP INDEX IF EXISTS idx_orders_client_created;
DROP INDEX IF EXISTS idx_orders_status_created;
DROP TABLE IF EXISTS orders;

DROP INDEX IF EXISTS idx_sales_channels_marketplace;
DROP INDEX IF EXISTS idx_sales_channels_default;
DROP TABLE IF EXISTS sales_channels;

DROP INDEX IF EXISTS idx_clients_phone;
DROP INDEX IF EXISTS idx_clients_document;
DROP TABLE IF EXISTS clients;
