package store

import (
	"database/sql"
	"errors"
	"fmt"
	"strings"
	"time"

	"ledger/internal/domain"
)

var (
	ErrProductionColumnHasTickets      = errors.New("Não é possível excluir esta coluna porque ela contém tickets.")
	ErrProductionEntryColumn           = errors.New("A coluna de entrada é obrigatória e não pode ser excluída.") // deleting the entry stage
	ErrProductionEntryRequired         = errors.New("O quadro precisa de uma coluna de entrada.")                 // a save would leave no entry
	ErrProductionOrderNotComplete      = errors.New("Somente pedidos concluídos podem ser arquivados.")
	ErrProductionOrderUnavailable      = errors.New("Este pedido não está disponível para produção.")
	ErrProductionOrderAlreadyCompleted = errors.New("Este pedido já está concluído.")
	ErrProductionTicketStarted         = errors.New("Este produto já está em produção neste pedido e não pode ser removido.")
	ErrProductionProductLinked         = errors.New("Não é possível excluir este produto porque ele está vinculado a um pedido.")
)

func productionNow() string { return time.Now().UTC().Format(time.RFC3339) }

func productionFlag(value bool) int {
	if value {
		return 1
	}
	return 0
}

// productionEntryColumnID returns the single visible stage where new tickets
// start and where an unstarted ticket can still be removed from its order.
func productionEntryColumnID(tx *sql.Tx) (int64, error) {
	var id int64
	if err := tx.QueryRow(`SELECT id FROM production_columns WHERE deleted_at IS NULL AND is_entry = 1`).Scan(&id); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return 0, ErrProductionEntryRequired
		}
		return 0, err
	}
	return id, nil
}

// ListProductionColumns returns visible stages in board order.
func (s *Store) ListProductionColumns() ([]domain.ProductionColumn, error) {
	rows, err := s.db.Query(`
		SELECT id, name, position, is_entry, counts_as_cancelled, marks_filaments_printed, completes_order
		FROM production_columns
		WHERE deleted_at IS NULL
		ORDER BY position, id`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	columns := make([]domain.ProductionColumn, 0)
	for rows.Next() {
		var column domain.ProductionColumn
		var entry, cancelled, marks, completes int
		if err := rows.Scan(&column.ID, &column.Name, &column.Position, &entry, &cancelled, &marks, &completes); err != nil {
			return nil, err
		}
		column.IsEntry = entry != 0
		column.CountsAsCancelled = cancelled != 0
		column.MarksFilamentsPrinted = marks != 0
		column.CompletesOrder = completes != 0
		columns = append(columns, column)
	}
	return columns, rows.Err()
}

// SaveProductionColumn creates a stage or updates its name and capabilities.
// Setting a column as the entry clears the previous entry in the same
// transaction; the board must always keep one visible entry.
func (s *Store) SaveProductionColumn(column *domain.ProductionColumn) error {
	column.Name = strings.TrimSpace(column.Name)
	if column.Name == "" {
		return errors.New("O nome da coluna é obrigatório.")
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	if column.ID == 0 {
		var position int64
		if err := tx.QueryRow(`SELECT COALESCE(MAX(position) + 1, 0) FROM production_columns WHERE deleted_at IS NULL`).Scan(&position); err != nil {
			return err
		}
		if column.IsEntry {
			if _, err := tx.Exec(`UPDATE production_columns SET is_entry = 0 WHERE is_entry = 1 AND deleted_at IS NULL`); err != nil {
				return err
			}
		}
		result, err := tx.Exec(`
			INSERT INTO production_columns (name, position, is_entry, counts_as_cancelled, marks_filaments_printed, completes_order)
			VALUES (?, ?, ?, ?, ?, ?)`,
			column.Name, position, productionFlag(column.IsEntry), productionFlag(column.CountsAsCancelled), productionFlag(column.MarksFilamentsPrinted), productionFlag(column.CompletesOrder))
		if err != nil {
			return err
		}
		column.ID, err = result.LastInsertId()
		if err != nil {
			return err
		}
		column.Position = position
		return tx.Commit()
	}

	if column.IsEntry {
		if _, err := tx.Exec(`UPDATE production_columns SET is_entry = 0 WHERE is_entry = 1 AND deleted_at IS NULL AND id <> ?`, column.ID); err != nil {
			return err
		}
	}
	result, err := tx.Exec(`
		UPDATE production_columns
		SET name = ?, is_entry = ?, counts_as_cancelled = ?, marks_filaments_printed = ?, completes_order = ?
		WHERE id = ? AND deleted_at IS NULL`,
		column.Name, productionFlag(column.IsEntry), productionFlag(column.CountsAsCancelled), productionFlag(column.MarksFilamentsPrinted), productionFlag(column.CompletesOrder), column.ID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	if !column.IsEntry {
		var entries int
		if err := tx.QueryRow(`SELECT COUNT(*) FROM production_columns WHERE deleted_at IS NULL AND is_entry = 1`).Scan(&entries); err != nil {
			return err
		}
		if entries == 0 {
			return ErrProductionEntryRequired
		}
	}
	return tx.Commit()
}

// ReorderProductionColumns requires every visible column exactly once.
func (s *Store) ReorderProductionColumns(ids []int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	rows, err := tx.Query(`SELECT id FROM production_columns WHERE deleted_at IS NULL`)
	if err != nil {
		return err
	}
	valid := make(map[int64]bool)
	for rows.Next() {
		var id int64
		if err := rows.Scan(&id); err != nil {
			rows.Close()
			return err
		}
		valid[id] = true
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return err
	}
	rows.Close()
	if len(ids) != len(valid) {
		return errors.New("A ordem deve incluir todas as colunas visíveis uma única vez.")
	}
	seen := make(map[int64]bool, len(ids))
	for position, id := range ids {
		if !valid[id] || seen[id] {
			return errors.New("A ordem contém uma coluna inválida ou repetida.")
		}
		seen[id] = true
		if _, err := tx.Exec(`UPDATE production_columns SET position = ? WHERE id = ? AND deleted_at IS NULL`, position, id); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// DeleteProductionColumn hides an empty custom stage while retaining its history.
func (s *Store) DeleteProductionColumn(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var entry int
	if err := tx.QueryRow(`SELECT is_entry FROM production_columns WHERE id = ? AND deleted_at IS NULL`, id).Scan(&entry); err != nil {
		return err
	}
	if entry != 0 {
		return ErrProductionEntryColumn
	}
	var occupied bool
	if err := tx.QueryRow(`SELECT EXISTS(SELECT 1 FROM production_tickets WHERE column_id = ?)`, id).Scan(&occupied); err != nil {
		return err
	}
	if occupied {
		return ErrProductionColumnHasTickets
	}
	if _, err := tx.Exec(`UPDATE production_columns SET deleted_at = ? WHERE id = ?`, productionNow(), id); err != nil {
		return err
	}
	return tx.Commit()
}

// CreateProductionOrder creates an identifiable production lane.
func (s *Store) CreateProductionOrder(title string) (domain.ProductionOrder, error) {
	title = strings.TrimSpace(title)
	if title == "" {
		return domain.ProductionOrder{}, errors.New("O nome do pedido é obrigatório.")
	}
	now := productionNow()
	result, err := s.db.Exec(`INSERT INTO production_orders (title, created_at, updated_at) VALUES (?, ?, ?)`, title, now, now)
	if err != nil {
		return domain.ProductionOrder{}, err
	}
	id, err := result.LastInsertId()
	if err != nil {
		return domain.ProductionOrder{}, err
	}
	return domain.ProductionOrder{ID: id, Title: title, CreatedAt: now, UpdatedAt: now, Tickets: []domain.ProductionTicket{}}, nil
}

// UpdateProductionOrderTitle renames an unarchived production order.
func (s *Store) UpdateProductionOrderTitle(id int64, title string) error {
	title = strings.TrimSpace(title)
	if title == "" {
		return errors.New("O nome do pedido é obrigatório.")
	}
	result, err := s.db.Exec(`
		UPDATE production_orders SET title = ?, updated_at = ?
		WHERE id = ? AND deleted_at IS NULL AND archived_at IS NULL`, title, productionNow(), id)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	return nil
}

// ListProductionOrders returns non-deleted, non-archived orders for the board.
func (s *Store) ListProductionOrders() ([]domain.ProductionOrder, error) {
	return s.listProductionOrders(false)
}

// ListArchivedProductionOrders returns archived orders for the archive screen.
func (s *Store) ListArchivedProductionOrders() ([]domain.ProductionOrder, error) {
	return s.listProductionOrders(true)
}

func (s *Store) listProductionOrders(archived bool) ([]domain.ProductionOrder, error) {
	filter := `o.deleted_at IS NULL AND o.archived_at IS NULL`
	orderBy := `o.created_at DESC, o.id DESC`
	if archived {
		filter = `o.deleted_at IS NULL AND o.archived_at IS NOT NULL`
		orderBy = `o.archived_at DESC, o.id DESC`
	}
	query := fmt.Sprintf(`
		SELECT o.id, COALESCE(o.sales_order_id, 0), COALESCE(so.code, ''), o.title, o.created_at, o.updated_at, o.completed_at, o.archived_at,
			t.id, COALESCE(t.sales_order_item_id, 0), t.product_ref_id, t.column_id, t.created_at, t.updated_at,
			COALESCE(t.product_name_snapshot, q.name), t.agreed_price,
			COALESCE(t.cancellation_note, ''),
			COALESCE(sf.filament_id, qf.filament_id), COALESCE(sf.filament_name, f.name),
			COALESCE(sf.print_time_hours, qf.print_time_hours), COALESCE(sf.weight_g, qf.weight_g),
			pf.ticket_id IS NOT NULL
		FROM production_orders o
		LEFT JOIN orders so ON so.id = o.sales_order_id
		LEFT JOIN production_tickets t ON t.order_id = o.id
		LEFT JOIN production_ticket_filament_snapshots sf ON sf.ticket_id = t.id
		LEFT JOIN products q ON q.id = t.product_id
		LEFT JOIN product_filaments qf ON qf.product_id = q.id AND sf.ticket_id IS NULL
		LEFT JOIN filaments f ON f.id = qf.filament_id
		LEFT JOIN production_ticket_printed_filaments pf
			ON pf.ticket_id = t.id AND pf.filament_id = COALESCE(sf.filament_id, qf.filament_id)
		WHERE %s
		ORDER BY %s, t.id, COALESCE(sf.position, qf.id)`, filter, orderBy)
	rows, err := s.db.Query(query)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	orders := make([]domain.ProductionOrder, 0)
	orderPositions := make(map[int64]int)
	ticketPositions := make(map[int64]int)
	filamentPositions := make(map[int64]map[int64]int)
	for rows.Next() {
		var orderID int64
		var order domain.ProductionOrder
		var completedAt, archivedAt sql.NullString
		var ticketID, salesOrderItemID, productID, columnID sql.NullInt64
		var ticketCreatedAt, ticketUpdatedAt, productName sql.NullString
		var agreedPrice sql.NullInt64
		var cancellationNote sql.NullString
		var filamentID sql.NullInt64
		var filamentLabel sql.NullString
		var printTime, weight sql.NullFloat64
		var printed int64
		if err := rows.Scan(
			&orderID, &order.SalesOrderID, &order.SalesOrderCode, &order.Title, &order.CreatedAt, &order.UpdatedAt, &completedAt, &archivedAt,
			&ticketID, &salesOrderItemID, &productID, &columnID, &ticketCreatedAt, &ticketUpdatedAt, &productName, &agreedPrice, &cancellationNote,
			&filamentID, &filamentLabel, &printTime, &weight, &printed,
		); err != nil {
			return nil, err
		}
		order.ID = orderID
		order.CompletedAt = completedAt.String
		order.ArchivedAt = archivedAt.String
		if _, ok := orderPositions[orderID]; !ok {
			order.Tickets = []domain.ProductionTicket{}
			orderPositions[orderID] = len(orders)
			orders = append(orders, order)
		}
		if !ticketID.Valid {
			continue
		}

		orderPosition := orderPositions[orderID]
		if _, ok := ticketPositions[ticketID.Int64]; !ok {
			ticket := domain.ProductionTicket{
				ID:               ticketID.Int64,
				OrderID:          orderID,
				SalesOrderItemID: salesOrderItemID.Int64,
				ProductID:        productID.Int64,
				ProductName:      productName.String,
				ColumnID:         columnID.Int64,
				AgreedPrice:      domain.Cents(agreedPrice.Int64),
				CancellationNote: cancellationNote.String,
				CreatedAt:        ticketCreatedAt.String,
				UpdatedAt:        ticketUpdatedAt.String,
				Filaments:        []domain.ProductionFilamentUsage{},
			}
			orders[orderPosition].Tickets = append(orders[orderPosition].Tickets, ticket)
			ticketPositions[ticketID.Int64] = len(orders[orderPosition].Tickets) - 1
			filamentPositions[ticketID.Int64] = make(map[int64]int)
		}
		if !filamentID.Valid {
			continue
		}

		ticket := &orders[orderPosition].Tickets[ticketPositions[ticketID.Int64]]
		ticket.EstimatedPrintHours += printTime.Float64
		if position, ok := filamentPositions[ticketID.Int64][filamentID.Int64]; ok {
			ticket.Filaments[position].PrintTimeHours += printTime.Float64
			ticket.Filaments[position].WeightG += weight.Float64
			ticket.Filaments[position].Printed = ticket.Filaments[position].Printed || printed != 0
		} else {
			filamentPositions[ticketID.Int64][filamentID.Int64] = len(ticket.Filaments)
			ticket.Filaments = append(ticket.Filaments, domain.ProductionFilamentUsage{
				FilamentID:     filamentID.Int64,
				Name:           filamentLabel.String,
				PrintTimeHours: printTime.Float64,
				WeightG:        weight.Float64,
				Printed:        printed != 0,
			})
		}
	}
	return orders, rows.Err()
}

// ListProductOrderUsage returns the open (not completed, archived, or deleted)
// orders and how many executions of the given product each one holds, for the
// product list's order popover.
func (s *Store) ListProductOrderUsage(productID int64) ([]domain.ProductionOrderProductUsage, error) {
	rows, err := s.db.Query(`
		SELECT o.id, o.title, COUNT(t.id)
		FROM production_orders o
		LEFT JOIN orders so ON so.id = o.sales_order_id
		LEFT JOIN production_tickets t ON t.order_id = o.id AND t.product_id = ?
		WHERE o.deleted_at IS NULL AND o.archived_at IS NULL AND o.completed_at IS NULL
		GROUP BY o.id, o.title, o.created_at
		ORDER BY o.created_at DESC, o.id DESC`, productID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()

	out := make([]domain.ProductionOrderProductUsage, 0)
	for rows.Next() {
		var usage domain.ProductionOrderProductUsage
		if err := rows.Scan(&usage.ID, &usage.Title, &usage.Count); err != nil {
			return nil, err
		}
		out = append(out, usage)
	}
	return out, rows.Err()
}

// AddProductionTicket adds one execution of an existing product to an order.
func (s *Store) AddProductionTicket(orderID, productID int64) (domain.ProductionTicket, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return domain.ProductionTicket{}, err
	}
	defer tx.Rollback()

	var archivedAt, deletedAt, completedAt sql.NullString
	if err := tx.QueryRow(`SELECT archived_at, deleted_at, completed_at FROM production_orders WHERE id = ?`, orderID).Scan(&archivedAt, &deletedAt, &completedAt); err != nil {
		return domain.ProductionTicket{}, err
	}
	if archivedAt.Valid || deletedAt.Valid {
		return domain.ProductionTicket{}, ErrProductionOrderUnavailable
	}
	if completedAt.Valid {
		return domain.ProductionTicket{}, ErrProductionOrderAlreadyCompleted
	}

	var columnID int64
	columnID, err = productionEntryColumnID(tx)
	if err != nil {
		return domain.ProductionTicket{}, err
	}
	productName, filaments, printHours, agreedPrice, err := loadProductionProduct(tx, productID)
	if err != nil {
		return domain.ProductionTicket{}, err
	}
	now := productionNow()
	result, err := tx.Exec(`
		INSERT INTO production_tickets (order_id, product_id, product_ref_id, agreed_price, column_id, created_at, updated_at)
		VALUES (?, ?, ?, ?, ?, ?, ?)`, orderID, productID, productID, agreedPrice, columnID, now, now)
	if err != nil {
		return domain.ProductionTicket{}, err
	}
	ticketID, err := result.LastInsertId()
	if err != nil {
		return domain.ProductionTicket{}, err
	}
	if _, err := tx.Exec(`INSERT INTO production_ticket_stage_history (ticket_id, column_id, entered_at) VALUES (?, ?, ?)`, ticketID, columnID, now); err != nil {
		return domain.ProductionTicket{}, err
	}
	if _, err := tx.Exec(`UPDATE production_orders SET updated_at = ? WHERE id = ?`, now, orderID); err != nil {
		return domain.ProductionTicket{}, err
	}
	if err := tx.Commit(); err != nil {
		return domain.ProductionTicket{}, err
	}
	return domain.ProductionTicket{
		ID:                  ticketID,
		OrderID:             orderID,
		ProductID:           productID,
		ProductName:         productName,
		ColumnID:            columnID,
		AgreedPrice:         agreedPrice,
		EstimatedPrintHours: printHours,
		Filaments:           filaments,
		CreatedAt:           now,
		UpdatedAt:           now,
	}, nil
}

// RemoveProductionProductFromOrder removes one execution of a product from an
// order, but only while that execution is still in the entry stage and has no
// stage time recorded elsewhere; recorded time feeds the production report.
// It refuses when every remaining execution already left the entry stage.
func (s *Store) RemoveProductionProductFromOrder(orderID, productID int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var archivedAt, deletedAt, completedAt sql.NullString
	if err := tx.QueryRow(`SELECT archived_at, deleted_at, completed_at FROM production_orders WHERE id = ?`, orderID).Scan(&archivedAt, &deletedAt, &completedAt); err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return ErrProductionOrderUnavailable
		}
		return err
	}
	if archivedAt.Valid || deletedAt.Valid {
		return ErrProductionOrderUnavailable
	}
	if completedAt.Valid {
		return ErrProductionOrderAlreadyCompleted
	}

	var firstColumnID int64
	firstColumnID, err = productionEntryColumnID(tx)
	if err != nil {
		return err
	}

	var ticketID int64
	err = tx.QueryRow(`
		SELECT t.id FROM production_tickets t
		WHERE t.order_id = ? AND t.product_id = ? AND t.column_id = ?
			AND NOT EXISTS (
				SELECT 1 FROM production_ticket_stage_history h
				WHERE h.ticket_id = t.id AND h.column_id <> ?
			)
		ORDER BY t.id DESC LIMIT 1`, orderID, productID, firstColumnID, firstColumnID).Scan(&ticketID)
	if errors.Is(err, sql.ErrNoRows) {
		var linked int
		if err := tx.QueryRow(`SELECT COUNT(*) FROM production_tickets WHERE order_id = ? AND product_id = ?`, orderID, productID).Scan(&linked); err != nil {
			return err
		}
		if linked > 0 {
			return ErrProductionTicketStarted
		}
		return tx.Commit()
	}
	if err != nil {
		return err
	}

	if _, err := tx.Exec(`DELETE FROM production_ticket_stage_history WHERE ticket_id = ?`, ticketID); err != nil {
		return err
	}
	if _, err := tx.Exec(`DELETE FROM production_tickets WHERE id = ?`, ticketID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE production_orders SET updated_at = ? WHERE id = ?`, productionNow(), orderID); err != nil {
		return err
	}
	return tx.Commit()
}

func loadProductionProduct(tx *sql.Tx, productID int64) (string, []domain.ProductionFilamentUsage, float64, domain.Cents, error) {
	var name string
	var price domain.Cents
	if err := tx.QueryRow(`SELECT name, final_price FROM products WHERE id = ?`, productID).Scan(&name, &price); err != nil {
		return "", nil, 0, 0, err
	}
	rows, err := tx.Query(`
		SELECT qf.filament_id, f.name, qf.print_time_hours, qf.weight_g
		FROM product_filaments qf
	JOIN filaments f ON f.id = qf.filament_id
		WHERE qf.product_id = ?
		ORDER BY qf.id`, productID)
	if err != nil {
		return "", nil, 0, 0, err
	}
	defer rows.Close()
	filaments := make([]domain.ProductionFilamentUsage, 0)
	positions := make(map[int64]int)
	var printHours float64
	for rows.Next() {
		var filamentID int64
		var filamentName string
		var hours, weight float64
		if err := rows.Scan(&filamentID, &filamentName, &hours, &weight); err != nil {
			return "", nil, 0, 0, err
		}
		printHours += hours
		if position, ok := positions[filamentID]; ok {
			filaments[position].PrintTimeHours += hours
			filaments[position].WeightG += weight
		} else {
			positions[filamentID] = len(filaments)
			filaments = append(filaments, domain.ProductionFilamentUsage{
				FilamentID:     filamentID,
				Name:           filamentName,
				PrintTimeHours: hours,
				WeightG:        weight,
			})
		}
	}
	return name, filaments, printHours, price, rows.Err()
}

// MoveProductionTicket records a stage transition, applies the destination
// stage capabilities, and reopens a completed order when production resumes
// outside a stage that completes orders. The cancellation note describes the
// ticket's current cancellation and is cleared when it leaves a cancelled
// stage.
func (s *Store) MoveProductionTicket(ticketID, columnID int64, note string) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	note = strings.TrimSpace(note)
	var orderID, currentColumnID int64
	var currentNote string
	var completedAt, archivedAt, deletedAt sql.NullString
	var salesOrderID sql.NullInt64
	if err := tx.QueryRow(`
		SELECT t.order_id, t.column_id, COALESCE(t.cancellation_note, ''), o.completed_at, o.archived_at, o.deleted_at, o.sales_order_id
		FROM production_tickets t JOIN production_orders o ON o.id = t.order_id
		WHERE t.id = ?`, ticketID).Scan(&orderID, &currentColumnID, &currentNote, &completedAt, &archivedAt, &deletedAt, &salesOrderID); err != nil {
		return err
	}
	if archivedAt.Valid || deletedAt.Valid {
		return ErrProductionOrderUnavailable
	}
	var countsAsCancelled, marksFilamentsPrinted, completesOrder int
	if err := tx.QueryRow(`
		SELECT counts_as_cancelled, marks_filaments_printed, completes_order
		FROM production_columns WHERE id = ? AND deleted_at IS NULL`, columnID).
		Scan(&countsAsCancelled, &marksFilamentsPrinted, &completesOrder); err != nil {
		return err
	}
	if currentColumnID == columnID {
		return tx.Commit()
	}
	now := productionNow()
	if completedAt.Valid && completesOrder == 0 {
		if _, err := tx.Exec(`UPDATE production_orders SET completed_at = NULL WHERE id = ?`, orderID); err != nil {
			return err
		}
		if salesOrderID.Valid {
			if _, err := tx.Exec(`UPDATE orders SET status = 'confirmed', updated_at = ? WHERE id = ? AND status = 'completed'`, now, salesOrderID.Int64); err != nil {
				return err
			}
		}
		rows, err := tx.Query(`
			SELECT t.id, t.column_id FROM production_tickets t
			WHERE t.order_id = ? AND t.id <> ?
				-- Tickets already moved into a completes-order stage may hold an
				-- open interval; only siblings without one need a new row.
				AND NOT EXISTS (
					SELECT 1 FROM production_ticket_stage_history h
					WHERE h.ticket_id = t.id AND h.exited_at IS NULL
				)`, orderID, ticketID)
		if err != nil {
			return err
		}
		var otherTickets [][2]int64
		for rows.Next() {
			var id, currentID int64
			if err := rows.Scan(&id, &currentID); err != nil {
				rows.Close()
				return err
			}
			otherTickets = append(otherTickets, [2]int64{id, currentID})
		}
		if err := rows.Err(); err != nil {
			rows.Close()
			return err
		}
		rows.Close()
		for _, other := range otherTickets {
			if _, err := tx.Exec(`INSERT INTO production_ticket_stage_history (ticket_id, column_id, entered_at) VALUES (?, ?, ?)`, other[0], other[1], now); err != nil {
				return err
			}
		}
	}
	result, err := tx.Exec(`UPDATE production_ticket_stage_history SET exited_at = ? WHERE ticket_id = ? AND exited_at IS NULL`, now, ticketID)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 && !completedAt.Valid {
		return fmt.Errorf("ticket %d has no open stage history", ticketID)
	}
	if countsAsCancelled == 0 {
		note = ""
	} else if note == "" {
		// A cancelled-to-cancelled move without a new reason keeps the current
		// one; the reason is only cleared by leaving the cancelled stages.
		note = currentNote
	}
	if _, err := tx.Exec(`UPDATE production_tickets SET column_id = ?, cancellation_note = ?, updated_at = ? WHERE id = ?`, columnID, note, now, ticketID); err != nil {
		return err
	}
	if marksFilamentsPrinted != 0 {
		if err := markTicketFilamentsPrinted(tx, ticketID, now); err != nil {
			return err
		}
	}
	// A completed order keeps every stage interval closed. Moving a ticket into
	// another completes-order stage records the transition with zero duration.
	var exitedAt sql.NullString
	if completedAt.Valid && completesOrder != 0 {
		exitedAt = sql.NullString{String: now, Valid: true}
	}
	if _, err := tx.Exec(`INSERT INTO production_ticket_stage_history (ticket_id, column_id, entered_at, exited_at) VALUES (?, ?, ?, ?)`, ticketID, columnID, now, exitedAt); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE production_orders SET updated_at = ? WHERE id = ?`, now, orderID); err != nil {
		return err
	}
	return tx.Commit()
}

// markTicketFilamentsPrinted records every filament estimate of one ticket as
// printed. It is idempotent and keeps the first printed_at of each filament.
func markTicketFilamentsPrinted(tx *sql.Tx, ticketID int64, now string) error {
	_, err := tx.Exec(`
		INSERT INTO production_ticket_printed_filaments (ticket_id, filament_id, printed_at)
		SELECT DISTINCT ?, COALESCE(sf.filament_id, qf.filament_id), ?
		FROM production_tickets t
		LEFT JOIN production_ticket_filament_snapshots sf ON sf.ticket_id = t.id
		LEFT JOIN products q ON q.id = t.product_id
		LEFT JOIN product_filaments qf ON qf.product_id = q.id AND sf.ticket_id IS NULL
		WHERE t.id = ? AND COALESCE(sf.filament_id, qf.filament_id) IS NOT NULL
		ON CONFLICT(ticket_id, filament_id) DO NOTHING`, ticketID, now, ticketID)
	return err
}

// SetProductionFilamentPrinted toggles the print mark of one filament on a
// ticket that is still on the active board.
func (s *Store) SetProductionFilamentPrinted(ticketID, filamentID int64, printed bool) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var orderID int64
	var archivedAt, deletedAt sql.NullString
	if err := tx.QueryRow(`
		SELECT t.order_id, o.archived_at, o.deleted_at
		FROM production_tickets t JOIN production_orders o ON o.id = t.order_id
		WHERE t.id = ?`, ticketID).Scan(&orderID, &archivedAt, &deletedAt); err != nil {
		return err
	}
	if archivedAt.Valid || deletedAt.Valid {
		return ErrProductionOrderUnavailable
	}
	now := productionNow()
	var result sql.Result
	if printed {
		result, err = tx.Exec(`
			INSERT INTO production_ticket_printed_filaments (ticket_id, filament_id, printed_at)
			VALUES (?, ?, ?) ON CONFLICT(ticket_id, filament_id) DO NOTHING`, ticketID, filamentID, now)
	} else {
		result, err = tx.Exec(`DELETE FROM production_ticket_printed_filaments WHERE ticket_id = ? AND filament_id = ?`, ticketID, filamentID)
	}
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return tx.Commit()
	}
	if _, err := tx.Exec(`UPDATE production_tickets SET updated_at = ? WHERE id = ?`, now, ticketID); err != nil {
		return err
	}
	if _, err := tx.Exec(`UPDATE production_orders SET updated_at = ? WHERE id = ?`, now, orderID); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteProductionOrder soft-deletes an order without removing report history.
// The tickets stay, but their product links are released so those products can be
// deleted; deleted orders only reach reports as a cancelled-order count.
func (s *Store) DeleteProductionOrder(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	now := productionNow()
	result, err := tx.Exec(`
		UPDATE production_orders SET deleted_at = ?, updated_at = ?
		WHERE id = ? AND deleted_at IS NULL`, now, now, id)
	if err != nil {
		return err
	}
	affected, err := result.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	if _, err := tx.Exec(`UPDATE production_tickets SET product_id = NULL WHERE order_id = ?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// CompleteProductionOrder records completion and stops active stage clocks.
func (s *Store) CompleteProductionOrder(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var completedAt, archivedAt, deletedAt sql.NullString
	if err := tx.QueryRow(`SELECT completed_at, archived_at, deleted_at FROM production_orders WHERE id = ?`, id).Scan(&completedAt, &archivedAt, &deletedAt); err != nil {
		return err
	}
	if archivedAt.Valid || deletedAt.Valid {
		return ErrProductionOrderUnavailable
	}
	if completedAt.Valid {
		return tx.Commit()
	}
	now := productionNow()
	if _, err := tx.Exec(`UPDATE production_orders SET completed_at = ?, updated_at = ? WHERE id = ?`, now, now, id); err != nil {
		return err
	}
	if _, err := tx.Exec(`
		UPDATE production_ticket_stage_history SET exited_at = ?
		WHERE exited_at IS NULL AND ticket_id IN (SELECT id FROM production_tickets WHERE order_id = ?)`, now, id); err != nil {
		return err
	}
	var salesOrderID sql.NullInt64
	if err := tx.QueryRow(`SELECT sales_order_id FROM production_orders WHERE id = ?`, id).Scan(&salesOrderID); err != nil {
		return err
	}
	if salesOrderID.Valid {
		if _, err := tx.Exec(`UPDATE orders SET status = 'completed', updated_at = ? WHERE id = ? AND status = 'confirmed'`, now, salesOrderID.Int64); err != nil {
			return err
		}
	}
	return tx.Commit()
}

// ArchiveProductionOrder hides a completed order from the active board.
func (s *Store) ArchiveProductionOrder(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()

	var completedAt, archivedAt, deletedAt sql.NullString
	if err := tx.QueryRow(`SELECT completed_at, archived_at, deleted_at FROM production_orders WHERE id = ?`, id).Scan(&completedAt, &archivedAt, &deletedAt); err != nil {
		return err
	}
	if deletedAt.Valid || archivedAt.Valid {
		return ErrProductionOrderUnavailable
	}
	if !completedAt.Valid {
		return ErrProductionOrderNotComplete
	}
	if err := snapshotProductionProducts(tx, id); err != nil {
		return err
	}
	now := productionNow()
	if _, err := tx.Exec(`UPDATE production_orders SET archived_at = ?, updated_at = ? WHERE id = ?`, now, now, id); err != nil {
		return err
	}
	return tx.Commit()
}

// snapshotProductionProducts freezes the product data that the archive screen and
// reports display, then detaches the tickets so their products can be edited or
// deleted without changing archived history.
func snapshotProductionProducts(tx *sql.Tx, orderID int64) error {
	type filamentSnapshot struct {
		ticketID int64
		position int
		id       int64
		name     string
		hours    float64
		grams    float64
	}
	var filaments []filamentSnapshot
	positions := make(map[int64]int)
	rows, err := tx.Query(`
		SELECT t.id, qf.filament_id, f.name, qf.print_time_hours, qf.weight_g
		FROM production_tickets t
		JOIN products q ON q.id = t.product_id
		JOIN product_filaments qf ON qf.product_id = q.id
		JOIN filaments f ON f.id = qf.filament_id
		WHERE t.order_id = ?
		ORDER BY t.id, qf.id`, orderID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var snapshot filamentSnapshot
		if err := rows.Scan(&snapshot.ticketID, &snapshot.id, &snapshot.name, &snapshot.hours, &snapshot.grams); err != nil {
			rows.Close()
			return err
		}
		snapshot.position = positions[snapshot.ticketID]
		positions[snapshot.ticketID] = snapshot.position + 1
		filaments = append(filaments, snapshot)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	type nameSnapshot struct {
		ticketID int64
		name     string
	}
	var names []nameSnapshot
	rows, err = tx.Query(`
		SELECT t.id, q.name
		FROM production_tickets t
		JOIN products q ON q.id = t.product_id
		WHERE t.order_id = ?`, orderID)
	if err != nil {
		return err
	}
	for rows.Next() {
		var snapshot nameSnapshot
		if err := rows.Scan(&snapshot.ticketID, &snapshot.name); err != nil {
			rows.Close()
			return err
		}
		names = append(names, snapshot)
	}
	rows.Close()
	if err := rows.Err(); err != nil {
		return err
	}

	for _, snapshot := range filaments {
		if _, err := tx.Exec(`
			INSERT INTO production_ticket_filament_snapshots
				(ticket_id, position, filament_id, filament_name, print_time_hours, weight_g)
			VALUES (?, ?, ?, ?, ?, ?)`,
			snapshot.ticketID, snapshot.position, snapshot.id, snapshot.name, snapshot.hours, snapshot.grams); err != nil {
			return err
		}
	}
	for _, snapshot := range names {
		if _, err := tx.Exec(`
			UPDATE production_tickets SET product_name_snapshot = ?, product_id = NULL
			WHERE id = ?`, snapshot.name, snapshot.ticketID); err != nil {
			return err
		}
	}
	return nil
}
