package domain

// ProductionColumn is a user-visible Kanban stage. Its name and position are
// independent from its capabilities, which define what moving a ticket into the
// stage does. Only the entry capability is unique and required.
type ProductionColumn struct {
	ID                    int64  `json:"id"`
	Name                  string `json:"name"`
	Position              int64  `json:"position"`
	IsEntry               bool   `json:"isEntry"`
	CountsAsCancelled     bool   `json:"countsAsCancelled"`
	MarksFilamentsPrinted bool   `json:"marksFilamentsPrinted"`
	CompletesOrder        bool   `json:"completesOrder"`
}

// ProductionFilamentUsage is the current product estimate for one filament.
// PricePerKg is populated only by production reports, from the current
// filament catalog price, and is used to estimate material cost. Printed is
// populated only by the production board, from the per-ticket print marks.
type ProductionFilamentUsage struct {
	FilamentID     int64   `json:"filamentId"`
	Name           string  `json:"name"`
	PrintTimeHours float64 `json:"printTimeHours"`
	WeightG        float64 `json:"weightG"`
	PricePerKg     Cents   `json:"pricePerKg"`
	Printed        bool    `json:"printed"`
}

// ProductionTicket is one execution of a product in an order. ProductName and
// Filaments follow the live product until the order is archived, when they are
// frozen; AgreedPrice is frozen when the ticket is added.
type ProductionTicket struct {
	ID                  int64                     `json:"id"`
	OrderID             int64                     `json:"orderId"`
	SalesOrderItemID    int64                     `json:"salesOrderItemId"`
	ProductID           int64                     `json:"productId"`
	ProductName         string                    `json:"productName"`
	ColumnID            int64                     `json:"columnId"`
	AgreedPrice         Cents                     `json:"agreedPrice"`
	EstimatedPrintHours float64                   `json:"estimatedPrintHours"`
	Filaments           []ProductionFilamentUsage `json:"filaments"`
	CancellationNote    string                    `json:"cancellationNote"`
	CreatedAt           string                    `json:"createdAt"`
	UpdatedAt           string                    `json:"updatedAt"`
}

// ProductionOrder groups product tickets into one horizontal board lane.
type ProductionOrder struct {
	ID             int64              `json:"id"`
	SalesOrderID   int64              `json:"salesOrderId"`
	SalesOrderCode string             `json:"salesOrderCode"`
	Title          string             `json:"title"`
	CreatedAt      string             `json:"createdAt"`
	UpdatedAt      string             `json:"updatedAt"`
	CompletedAt    string             `json:"completedAt"`
	ArchivedAt     string             `json:"archivedAt"`
	Tickets        []ProductionTicket `json:"tickets"`
}

// ProductionOrderProductUsage is one open order and how many executions of a
// product it holds, used by the product list to add or remove tickets.
type ProductionOrderProductUsage struct {
	ID    int64  `json:"id"`
	Title string `json:"title"`
	Count int64  `json:"count"`
}

// ProductionStageDuration is cumulative time spent by a ticket in one stage.
type ProductionStageDuration struct {
	ColumnID        int64  `json:"columnId"`
	ColumnName      string `json:"columnName"`
	Position        int64  `json:"position"`
	DurationSeconds int64  `json:"durationSeconds"`
}

// ProductionTicketReport contains one ticket's lifecycle and its product
// estimates, which are live until the order is archived and frozen afterwards.
type ProductionTicketReport struct {
	TicketID            int64                     `json:"ticketId"`
	ProductID           int64                     `json:"productId"`
	ProductName         string                    `json:"productName"`
	ColumnID            int64                     `json:"columnId"`
	AgreedPrice         Cents                     `json:"agreedPrice"`
	Cancelled           bool                      `json:"cancelled"`
	CancellationNote    string                    `json:"cancellationNote"`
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
