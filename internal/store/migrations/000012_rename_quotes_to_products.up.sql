-- Renames the quote entity vocabulary to product across tables, columns and
-- indexes. Data and foreign-key relationships are preserved.
ALTER TABLE quotes RENAME TO products;
ALTER TABLE quote_filaments RENAME TO product_filaments;
ALTER TABLE quote_fixed_costs RENAME TO product_fixed_costs;

ALTER TABLE product_filaments RENAME COLUMN quote_id TO product_id;
ALTER TABLE product_fixed_costs RENAME COLUMN quote_id TO product_id;
ALTER TABLE production_tickets RENAME COLUMN quote_id TO product_id;
ALTER TABLE production_tickets RENAME COLUMN quote_ref_id TO product_ref_id;
ALTER TABLE production_tickets RENAME COLUMN quote_name_snapshot TO product_name_snapshot;

DROP INDEX idx_quotes_updated_at;
CREATE INDEX idx_products_updated_at ON products(updated_at DESC, id DESC);
DROP INDEX idx_quotes_printer;
CREATE INDEX idx_products_printer ON products(printer_id);
DROP INDEX idx_quotes_tariff;
CREATE INDEX idx_products_tariff ON products(tariff_id);

DROP INDEX idx_quote_filaments_quote;
CREATE INDEX idx_product_filaments_product ON product_filaments(product_id);
DROP INDEX idx_quote_filaments_filament;
CREATE INDEX idx_product_filaments_filament ON product_filaments(filament_id);

DROP INDEX idx_quote_fixed_costs_quote;
CREATE INDEX idx_product_fixed_costs_product ON product_fixed_costs(product_id);
DROP INDEX idx_quote_fixed_costs_category;
CREATE INDEX idx_product_fixed_costs_category ON product_fixed_costs(category_id);

DROP INDEX idx_production_tickets_quote;
CREATE INDEX idx_production_tickets_product ON production_tickets(product_id);
