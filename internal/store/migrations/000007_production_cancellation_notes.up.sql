-- Optional reason recorded when a ticket enters a column that counts as
-- cancelled. The note describes the ticket's current cancellation; it is
-- cleared when the ticket leaves the cancelled stage.
ALTER TABLE production_tickets ADD COLUMN cancellation_note TEXT NOT NULL DEFAULT '';
