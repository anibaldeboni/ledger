DROP TABLE IF EXISTS order_item_fixed_costs;
DROP TABLE IF EXISTS order_fixed_costs;

ALTER TABLE order_items DROP COLUMN base_unit_price;
ALTER TABLE orders DROP COLUMN fixed_costs_total;
