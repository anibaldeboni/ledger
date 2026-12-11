-- Child/foreign-key columns used by delete guards, EXISTS checks, and foreign
-- key enforcement. Without these indexes each parent delete or guard check
-- scans the child table.
CREATE INDEX idx_quote_filaments_filament ON quote_filaments(filament_id);
CREATE INDEX idx_quote_fixed_costs_category ON quote_fixed_costs(category_id);
CREATE INDEX idx_quotes_printer ON quotes(printer_id);
CREATE INDEX idx_quotes_tariff ON quotes(tariff_id);
CREATE INDEX idx_production_tickets_column ON production_tickets(column_id);
