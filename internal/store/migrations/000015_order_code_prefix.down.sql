-- Best-effort rollback: remove the configurable prefix and restore the old
-- seeded ORD- codes/titles to PED-.

DELETE FROM schema_meta WHERE key = 'order_code_prefix';

UPDATE orders
SET code = 'PED-' || substr(code, 5)
WHERE code LIKE 'ORD-%';

UPDATE production_orders
SET title = replace(title, '#ORD-', '#PED-')
WHERE title LIKE '#ORD-%';
