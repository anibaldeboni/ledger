-- Configurable order code prefix, seeded with ORD, and migrate the old PED-
-- codes/titles to the new seeded prefix.

INSERT INTO schema_meta (key, value) VALUES ('order_code_prefix', 'ORD')
ON CONFLICT(key) DO NOTHING;

UPDATE orders
SET code = 'ORD-' || substr(code, 5)
WHERE code LIKE 'PED-%';

UPDATE production_orders
SET title = replace(title, '#PED-', '#ORD-')
WHERE title LIKE '#PED-%';
