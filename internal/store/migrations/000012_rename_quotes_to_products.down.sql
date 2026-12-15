-- Restores the quote entity vocabulary.
ALTER TABLE products RENAME TO quotes;
ALTER TABLE product_filaments RENAME TO quote_filaments;
ALTER TABLE product_fixed_costs RENAME TO quote_fixed_costs;

ALTER TABLE quote_filaments RENAME COLUMN product_id TO quote_id;
ALTER TABLE quote_fixed_costs RENAME COLUMN product_id TO quote_id;
ALTER TABLE production_tickets RENAME COLUMN product_id TO quote_id;
ALTER TABLE production_tickets RENAME COLUMN product_ref_id TO quote_ref_id;
ALTER TABLE production_tickets RENAME COLUMN product_name_snapshot TO quote_name_snapshot;

DROP INDEX idx_products_updated_at;
CREATE INDEX idx_quotes_updated_at ON quotes(updated_at DESC, id DESC);
DROP INDEX idx_products_printer;
CREATE INDEX idx_quotes_printer ON quotes(printer_id);
DROP INDEX idx_products_tariff;
CREATE INDEX idx_quotes_tariff ON quotes(tariff_id);

DROP INDEX idx_product_filaments_product;
CREATE INDEX idx_quote_filaments_quote ON quote_filaments(quote_id);
DROP INDEX idx_product_filaments_filament;
CREATE INDEX idx_quote_filaments_filament ON quote_filaments(filament_id);

DROP INDEX idx_product_fixed_costs_product;
CREATE INDEX idx_quote_fixed_costs_quote ON quote_fixed_costs(quote_id);
DROP INDEX idx_product_fixed_costs_category;
CREATE INDEX idx_quote_fixed_costs_category ON quote_fixed_costs(category_id);

DROP INDEX idx_production_tickets_product;
CREATE INDEX idx_production_tickets_quote ON production_tickets(quote_id);
