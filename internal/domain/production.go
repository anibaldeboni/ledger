package domain

// ProductionColumn is a user-visible Kanban stage. SystemKey stays stable when
// the user changes the stage name or position; custom columns have an empty key.
type ProductionColumn struct {
	ID        int64  `json:"id"`
	SystemKey string `json:"systemKey"`
	Name      string `json:"name"`
	Position  int64  `json:"position"`
}

// ProductionFilamentUsage is the current quote estimate for one filament.
// PricePerKg is populated only by production reports, from the current
// filament catalog price, and is used to estimate material cost. Printed is
// populated only by the production board, from the per-ticket print marks.
type ProductionFilamentUsage struct {
	FilamentID     int64   `json:"filamentId"`
	Name           string  `json:"name"`
	PrintTimeHours float64 `json:"printTimeHours"`
	WeightG        float64 `json:"weightG"`
	PricePerKg     float64 `json:"pricePerKg"`
	Printed        bool    `json:"printed"`
}

// ProductionTicket is one execution of a quote in an order. QuoteName and
// Filaments follow the live quote until the order is archived, when they are
// frozen; AgreedPrice is frozen when the ticket is added.
type ProductionTicket struct {
	ID                  int64                     `json:"id"`
	OrderID             int64                     `json:"orderId"`
	QuoteID             int64                     `json:"quoteId"`
	QuoteName           string                    `json:"quoteName"`
	ColumnID            int64                     `json:"columnId"`
	AgreedPrice         float64                   `json:"agreedPrice"`
	EstimatedPrintHours float64                   `json:"estimatedPrintHours"`
	Filaments           []ProductionFilamentUsage `json:"filaments"`
	CreatedAt           string                    `json:"createdAt"`
	UpdatedAt           string                    `json:"updatedAt"`
}

// ProductionOrder groups quote tickets into one horizontal board lane.
type ProductionOrder struct {
	ID          int64              `json:"id"`
	Title       string             `json:"title"`
	CreatedAt   string             `json:"createdAt"`
	UpdatedAt   string             `json:"updatedAt"`
	CompletedAt string             `json:"completedAt"`
	ArchivedAt  string             `json:"archivedAt"`
	Tickets     []ProductionTicket `json:"tickets"`
}

// ProductionStageDuration is cumulative time spent by a ticket in one stage.
type ProductionStageDuration struct {
	ColumnID        int64  `json:"columnId"`
	ColumnName      string `json:"columnName"`
	Position        int64  `json:"position"`
	DurationSeconds int64  `json:"durationSeconds"`
}

// ProductionTicketReport contains one ticket's lifecycle and its quote
// estimates, which are live until the order is archived and frozen afterwards.
type ProductionTicketReport struct {
	TicketID            int64                     `json:"ticketId"`
	QuoteID             int64                     `json:"quoteId"`
	QuoteName           string                    `json:"quoteName"`
	ColumnID            int64                     `json:"columnId"`
	AgreedPrice         float64                   `json:"agreedPrice"`
	Cancelled           bool                      `json:"cancelled"`
	EstimatedPrintHours float64                   `json:"estimatedPrintHours"`
	Filaments           []ProductionFilamentUsage `json:"filaments"`
	StageDurations      []ProductionStageDuration `json:"stageDurations"`
}

// ProductionOrderReport contains one completed order and its full lifecycle.
type ProductionOrderReport struct {
	OrderID              int64                     `json:"orderId"`
	Title                string                    `json:"title"`
	CreatedAt            string                    `json:"createdAt"`
	CompletedAt          string                    `json:"completedAt"`
	OrderDurationSeconds int64                     `json:"orderDurationSeconds"`
	EstimatedPrintHours  float64                   `json:"estimatedPrintHours"`
	Filaments            []ProductionFilamentUsage `json:"filaments"`
	Tickets              []ProductionTicketReport  `json:"tickets"`
}

// ProductionReport contains completed-order details and a count of soft-deleted orders in range.
type ProductionReport struct {
	StartAt string `json:"startAt"`
	EndAt   string `json:"endAt"`
	// CancelledOrderCount counts soft-deleted orders by deleted_at; it is not the number of tickets in the Cancelado stage.
	CancelledOrderCount int64                   `json:"cancelledOrderCount"`
	Orders              []ProductionOrderReport `json:"orders"`
}
