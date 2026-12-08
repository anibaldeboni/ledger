-- Tracks, per ticket, which filaments of the quote estimate were already
-- printed. The mark is keyed by filament_id because the board aggregates quote
-- lines of the same filament and archived tickets keep the frozen filament id.
CREATE TABLE production_ticket_printed_filaments (
	ticket_id   INTEGER NOT NULL REFERENCES production_tickets(id) ON DELETE CASCADE,
	filament_id INTEGER NOT NULL,
	printed_at  TEXT NOT NULL,
	PRIMARY KEY (ticket_id, filament_id)
);
