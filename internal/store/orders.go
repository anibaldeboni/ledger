package store

import (
	"database/sql"
	"encoding/json"
	"errors"
	"fmt"
	"strings"
	"time"

	"ledger/internal/domain"
)

var (
	ErrOrderNotDraft            = errors.New("Somente pedidos em rascunho podem ser editados.")
	ErrOrderNotDraftConfirm     = errors.New("Somente pedidos em rascunho podem ser confirmados.")
	ErrOrderNotConfirmedRevert  = errors.New("Somente pedidos confirmados podem voltar para rascunho.")
	ErrOrderProductionStarted   = errors.New("Não é possível voltar para rascunho: a produção já saiu da etapa de entrada.")
	ErrOrderProductionAction    = errors.New("Ação de produção inválida; use keep ou cancel.")
	ErrOrderAlreadyCanceled     = errors.New("Este pedido já está cancelado.")
	ErrOrderCompleteDraft       = errors.New("Somente pedidos confirmados podem ser concluídos.")
	ErrOrderOnlyDraftDelete     = errors.New("Somente pedidos em rascunho podem ser excluídos.")
	ErrOrderItemProductRequired = errors.New("Selecione um produto para cada item do pedido.")
)

type queryer interface {
	Query(query string, args ...any) (*sql.Rows, error)
	QueryRow(query string, args ...any) *sql.Row
}

const orderSelectColumns = `
	id, code, status, COALESCE(client_id, 0), client_name, client_document, client_phone,
	client_address_snapshot, sales_channel_type, COALESCE(marketplace_id, 0), payment_method_id,
	payment_method_name_snapshot, fixed_costs_total, items_subtotal, discount_amount,
	customer_shipping_paid, shipping_cost_paid_by_seller, seller_shipping_subsidy_override,
	seller_shipping_subsidy, total_paid_by_customer, total_production_cost, total_tax_amount,
	total_fees_amount, net_profit, commission_rate_snapshot, fixed_fee_snapshot,
	payment_fixed_fee_snapshot, payment_gateway_rate_snapshot, anticipation_fee_snapshot,
	sales_channel_snapshot_json, notes, order_date, confirmed_at, created_at, updated_at`

const orderItemSelectColumns = `
	id, order_id, COALESCE(product_id, 0), product_name, quantity, unit_price,
	base_unit_price, discount_allocated, production_cost_snapshot, tax_rate_snapshot, tax_amount,
	das_amount, cbs_amount, ibs_amount, tax_snapshot_json, created_at, updated_at`

func scanOrder(row rowScanner) (domain.Order, error) {
	var order domain.Order
	var status, addressJSON, channelSnapshotJSON, channelType string
	var subsidyOverride int
	err := row.Scan(
		&order.ID, &order.Code, &status, &order.ClientID, &order.ClientName,
		&order.ClientDocument, &order.ClientPhone, &addressJSON, &channelType,
		&order.MarketplaceID, &order.PaymentMethodID, &order.PaymentMethodName,
		&order.FixedCostsTotal, &order.ItemsSubtotal, &order.DiscountAmount, &order.CustomerShippingPaid,
		&order.ShippingCostPaidBySeller, &subsidyOverride, &order.SellerShippingSubsidy,
		&order.TotalPaidByCustomer, &order.TotalProductionCost, &order.TotalTaxAmount,
		&order.TotalFeesAmount, &order.NetProfit, &order.CommissionRateSnapshot,
		&order.FixedFeeSnapshot, &order.PaymentFixedFeeSnapshot,
		&order.PaymentGatewayRateSnapshot, &order.AnticipationFeeSnapshot,
		&channelSnapshotJSON, &order.Notes, &order.OrderDate, &order.ConfirmedAt,
		&order.CreatedAt, &order.UpdatedAt,
	)
	if err != nil {
		return domain.Order{}, err
	}
	order.Status = domain.OrderStatus(status)
	order.SalesChannelType = domain.SalesChannelType(channelType)
	order.SellerShippingSubsidyOverride = subsidyOverride != 0
	if addressJSON != "" {
		if err := json.Unmarshal([]byte(addressJSON), &order.ClientAddressSnapshot); err != nil {
			return domain.Order{}, fmt.Errorf("snapshot de endereço do pedido: %w", err)
		}
	}
	if channelSnapshotJSON != "" {
		var snapshot domain.SalesChannelSnapshot
		if err := json.Unmarshal([]byte(channelSnapshotJSON), &snapshot); err != nil {
			return domain.Order{}, fmt.Errorf("snapshot do canal do pedido: %w", err)
		}
		if snapshot.Channel.ChannelType != domain.SalesChannelMarketplace {
			snapshot = domain.SalesChannelSnapshot{Channel: domain.SalesChannel{
				Name:        domain.SalesChannelDirectName,
				ChannelType: domain.SalesChannelDirect,
				IsDefault:   true,
			}}
		}
		order.SalesChannelSnapshot = &snapshot
	}
	order.Items = []domain.OrderItem{}
	return order, nil
}

func scanOrderItem(row rowScanner) (domain.OrderItem, error) {
	var item domain.OrderItem
	var taxJSON string
	err := row.Scan(
		&item.ID, &item.OrderID, &item.ProductID, &item.ProductName, &item.Quantity,
		&item.UnitPrice, &item.BaseUnitPrice, &item.DiscountAllocated, &item.ProductionCostSnapshot,
		&item.TaxRateSnapshot, &item.TaxAmount, &item.DasAmount, &item.CbsAmount,
		&item.IbsAmount, &taxJSON, &item.CreatedAt, &item.UpdatedAt,
	)
	if err != nil {
		return domain.OrderItem{}, err
	}
	if taxJSON != "" {
		var snapshot domain.TaxSnapshot
		if err := json.Unmarshal([]byte(taxJSON), &snapshot); err != nil {
			return domain.OrderItem{}, fmt.Errorf("snapshot fiscal do item: %w", err)
		}
		item.TaxSnapshot = &snapshot
	}
	return item, nil
}

func loadOrderHeader(q queryer, id int64) (domain.Order, error) {
	return scanOrder(q.QueryRow(`SELECT `+orderSelectColumns+` FROM orders WHERE id = ?`, id))
}

func loadOrderItemFixedCosts(q queryer, orderID int64) (map[int64][]domain.OrderItemFixedCost, error) {
	rows, err := q.Query(`
		SELECT order_item_id, category_id, category_name, value, kept
		FROM order_item_fixed_costs WHERE order_id = ? ORDER BY id`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make(map[int64][]domain.OrderItemFixedCost)
	for rows.Next() {
		var itemID int64
		var fixedCost domain.OrderItemFixedCost
		var kept int
		if err := rows.Scan(&itemID, &fixedCost.CategoryID, &fixedCost.CategoryName, &fixedCost.Value, &kept); err != nil {
			return nil, err
		}
		fixedCost.Kept = kept != 0
		out[itemID] = append(out[itemID], fixedCost)
	}
	return out, rows.Err()
}

func loadOrderItems(q queryer, orderID int64) ([]domain.OrderItem, error) {
	rows, err := q.Query(`SELECT `+orderItemSelectColumns+` FROM order_items WHERE order_id = ? ORDER BY id`, orderID)
	if err != nil {
		return nil, err
	}
	items := make([]domain.OrderItem, 0)
	for rows.Next() {
		item, err := scanOrderItem(rows)
		if err != nil {
			rows.Close()
			return nil, err
		}
		items = append(items, item)
	}
	if err := rows.Err(); err != nil {
		rows.Close()
		return nil, err
	}
	rows.Close()
	fixedCosts, err := loadOrderItemFixedCosts(q, orderID)
	if err != nil {
		return nil, err
	}
	for i := range items {
		if costs := fixedCosts[items[i].ID]; len(costs) > 0 {
			items[i].FixedCosts = costs
		}
	}
	return items, nil
}

func loadOrderFixedCosts(q queryer, orderID int64) ([]domain.OrderFixedCost, error) {
	rows, err := q.Query(`
		SELECT category_id, category_name, value
		FROM order_fixed_costs WHERE order_id = ? ORDER BY id`, orderID)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.OrderFixedCost, 0)
	for rows.Next() {
		var fixedCost domain.OrderFixedCost
		if err := rows.Scan(&fixedCost.CategoryID, &fixedCost.CategoryName, &fixedCost.Value); err != nil {
			return nil, err
		}
		out = append(out, fixedCost)
	}
	return out, rows.Err()
}

func loadOrderWithItems(q queryer, id int64) (domain.Order, error) {
	order, err := loadOrderHeader(q, id)
	if err != nil {
		return domain.Order{}, err
	}
	items, err := loadOrderItems(q, id)
	if err != nil {
		return domain.Order{}, err
	}
	order.Items = items
	fixedCosts, err := loadOrderFixedCosts(q, id)
	if err != nil {
		return domain.Order{}, err
	}
	order.FixedCosts = fixedCosts
	return order, nil
}

// ListOrders returns order headers, newest first, without items.
func (s *Store) ListOrders() ([]domain.Order, error) {
	rows, err := s.db.Query(`
		SELECT ` + orderSelectColumns + `
		FROM orders
		ORDER BY COALESCE(NULLIF(order_date, ''), created_at) DESC, id DESC`)
	if err != nil {
		return nil, err
	}
	defer rows.Close()
	out := make([]domain.Order, 0)
	for rows.Next() {
		order, err := scanOrder(rows)
		if err != nil {
			return nil, err
		}
		out = append(out, order)
	}
	return out, rows.Err()
}

// GetOrder loads one order. Drafts are recalculated live with current settings.
func (s *Store) GetOrder(id int64) (domain.Order, error) {
	order, err := loadOrderWithItems(s.db, id)
	if err != nil {
		return domain.Order{}, err
	}
	if order.Status == domain.OrderStatusDraft {
		if err := s.calculateOrder(&order); err != nil {
			return domain.Order{}, err
		}
	}
	return order, nil
}

// CalculateOrder calculates an order in memory without saving it.
func (s *Store) CalculateOrder(order *domain.Order) error {
	return s.calculateOrder(order)
}

func (s *Store) calculateOrder(order *domain.Order) error {
	if order.ClientID > 0 {
		client, err := s.GetClient(order.ClientID)
		if err != nil {
			return fmt.Errorf("cliente do pedido: %w", err)
		}
		order.ClientName = client.Name
		order.ClientDocument = client.Document
		order.ClientPhone = client.Phone
		order.ClientAddressSnapshot = client.Address
	} else {
		order.ClientName = strings.TrimSpace(order.ClientName)
		if order.ClientName == "" {
			return errors.New(domain.ClientNameRequiredError)
		}
		order.ClientDocument = domain.NormalizeDigits(order.ClientDocument)
		order.ClientPhone = domain.NormalizeDigits(order.ClientPhone)
	}
	if order.SalesChannelType == "" {
		return errors.New(domain.OrderChannelRequiredError)
	}
	channel := domain.SalesChannel{}
	var marketplace *domain.MarketplaceSnapshot
	switch order.SalesChannelType {
	case domain.SalesChannelDirect:
		order.MarketplaceID = 0
		channel = domain.SalesChannel{
			ID:          0,
			Name:        domain.SalesChannelDirectName,
			ChannelType: domain.SalesChannelDirect,
			IsDefault:   true,
		}
	case domain.SalesChannelMarketplace:
		if order.MarketplaceID <= 0 {
			return errors.New(domain.OrderChannelRequiredError)
		}
		snapshot, err := s.GetActiveMarketplaceSnapshot(order.MarketplaceID)
		if err != nil {
			return errors.New(domain.OrderMarketplaceMissingError)
		}
		marketplace = &snapshot
		channel = domain.SalesChannel{
			ID:            order.MarketplaceID,
			Name:          snapshot.MarketplaceName,
			ChannelType:   domain.SalesChannelMarketplace,
			MarketplaceID: order.MarketplaceID,
		}
	default:
		return errors.New(domain.OrderChannelInvalidError)
	}
	if order.PaymentMethodID <= 0 {
		return errors.New(domain.OrderPaymentMethodRequiredError)
	}
	paymentMethod, err := s.GetPaymentMethod(order.PaymentMethodID)
	if err != nil {
		if errors.Is(err, sql.ErrNoRows) {
			return errors.New(domain.OrderPaymentMethodRequiredError)
		}
		return err
	}
	profile, err := s.GetFiscalProfile()
	if err != nil {
		return err
	}
	orderFixedCosts, err := s.resolveOrderFixedCosts(order.FixedCosts)
	if err != nil {
		return err
	}
	order.FixedCosts = orderFixedCosts
	calcItems := make([]domain.OrderCalculationItem, 0, len(order.Items))
	for i := range order.Items {
		item := &order.Items[i]
		if item.ProductID <= 0 {
			return ErrOrderItemProductRequired
		}
		product, effective, productionCost, weight, err := s.productOrderCalculationData(item.ProductID, profile)
		if err != nil {
			return fmt.Errorf("produto do item %d: %w", i+1, err)
		}
		item.ProductName = product.Name
		baseUnitPrice := item.BaseUnitPrice
		if baseUnitPrice == 0 {
			if item.UnitPrice == 0 && product.FinalPrice > 0 {
				baseUnitPrice = product.FinalPrice
			} else {
				baseUnitPrice = item.UnitPrice
			}
		}
		item.BaseUnitPrice = baseUnitPrice
		itemFixedCosts, err := matchingOrderItemFixedCosts(product, orderFixedCosts, item.FixedCosts)
		if err != nil {
			return fmt.Errorf("produto do item %d: %w", i+1, err)
		}
		item.FixedCosts = itemFixedCosts
		calcItems = append(calcItems, domain.OrderCalculationItem{
			ProductID:      item.ProductID,
			ProductName:    item.ProductName,
			Quantity:       item.Quantity,
			UnitPrice:      baseUnitPrice,
			BaseUnitPrice:  baseUnitPrice,
			FixedCosts:     itemFixedCosts,
			ProductionCost: productionCost,
			WeightG:        weight,
			Pricing:        effective,
		})
	}
	result, err := (domain.OrderFinancialCalculatorService{}).Calculate(domain.OrderCalculationInput{
		Items:                         calcItems,
		FixedCosts:                    orderFixedCosts,
		Channel:                       channel,
		Marketplace:                   marketplace,
		PaymentMethod:                 paymentMethod,
		DiscountAmount:                order.DiscountAmount,
		CustomerShippingPaid:          order.CustomerShippingPaid,
		ShippingCostPaidBySeller:      order.ShippingCostPaidBySeller,
		SellerShippingSubsidyOverride: order.SellerShippingSubsidyOverride,
		SellerShippingSubsidy:         order.SellerShippingSubsidy,
	})
	if err != nil {
		return err
	}
	order.ItemsSubtotal = result.ItemsSubtotal
	order.FixedCostsTotal = result.FixedCostsTotal
	order.SellerShippingSubsidy = result.SellerShippingSubsidy
	order.TotalPaidByCustomer = result.TotalPaidByCustomer
	order.TotalProductionCost = result.TotalProductionCost
	order.TotalTaxAmount = result.TotalTaxAmount
	order.TotalFeesAmount = result.TotalFeesAmount
	order.NetProfit = result.NetProfit
	order.PaymentMethodName = paymentMethod.Name
	order.CommissionRateSnapshot = result.CommissionRateSnapshot
	order.FixedFeeSnapshot = result.FixedFeeSnapshot
	order.PaymentFixedFeeSnapshot = result.PaymentFixedFeeSnapshot
	order.PaymentGatewayRateSnapshot = result.PaymentGatewayRateSnapshot
	order.AnticipationFeeSnapshot = result.AnticipationFeeSnapshot
	order.SalesChannelSnapshot = result.ChannelSnapshot
	items := make([]domain.OrderItem, len(result.Items))
	for i := range result.Items {
		items[i] = result.Items[i]
		if i < len(order.Items) {
			items[i].ID = order.Items[i].ID
			items[i].OrderID = order.Items[i].OrderID
			items[i].ProductID = order.Items[i].ProductID
			items[i].CreatedAt = order.Items[i].CreatedAt
			items[i].UpdatedAt = order.Items[i].UpdatedAt
		}
	}
	order.Items = items
	return nil
}

func (s *Store) resolveOrderFixedCosts(fixedCosts []domain.OrderFixedCost) ([]domain.OrderFixedCost, error) {
	resolved := make([]domain.OrderFixedCost, 0, len(fixedCosts))
	if len(fixedCosts) == 0 {
		return resolved, nil
	}
	ids := make([]any, 0, len(fixedCosts))
	placeholders := make([]string, 0, len(fixedCosts))
	seen := make(map[int64]bool, len(fixedCosts))
	for _, fixedCost := range fixedCosts {
		if fixedCost.Value < 0 {
			return nil, errors.New(domain.OrderFixedCostNegativeError)
		}
		if fixedCost.CategoryID <= 0 || seen[fixedCost.CategoryID] {
			continue
		}
		seen[fixedCost.CategoryID] = true
		ids = append(ids, fixedCost.CategoryID)
		placeholders = append(placeholders, "?")
	}
	names := make(map[int64]string, len(ids))
	if len(ids) > 0 {
		rows, err := s.db.Query(`SELECT id, name FROM cost_categories WHERE id IN (`+strings.Join(placeholders, ",")+`)`, ids...)
		if err != nil {
			return nil, err
		}
		for rows.Next() {
			var id int64
			var name string
			if err := rows.Scan(&id, &name); err != nil {
				rows.Close()
				return nil, err
			}
			names[id] = name
		}
		rows.Close()
		if err := rows.Err(); err != nil {
			return nil, err
		}
	}
	for _, fixedCost := range fixedCosts {
		if fixedCost.CategoryID <= 0 {
			return nil, fmt.Errorf("categoria de custo do pedido: %w", sql.ErrNoRows)
		}
		name, ok := names[fixedCost.CategoryID]
		if !ok {
			return nil, fmt.Errorf("categoria de custo %d do pedido: %w", fixedCost.CategoryID, sql.ErrNoRows)
		}
		resolved = append(resolved, domain.OrderFixedCost{
			CategoryID:   fixedCost.CategoryID,
			CategoryName: name,
			Value:        fixedCost.Value,
		})
	}
	return resolved, nil
}

func matchingOrderItemFixedCosts(
	product domain.Product,
	orderFixedCosts []domain.OrderFixedCost,
	choices []domain.OrderItemFixedCost,
) ([]domain.OrderItemFixedCost, error) {
	orderCategoryNames := make(map[int64]string, len(orderFixedCosts))
	for _, fixedCost := range orderFixedCosts {
		if _, ok := orderCategoryNames[fixedCost.CategoryID]; !ok {
			orderCategoryNames[fixedCost.CategoryID] = fixedCost.CategoryName
		}
	}
	kept := make(map[int64]bool, len(choices))
	for _, choice := range choices {
		if choice.Kept {
			kept[choice.CategoryID] = true
		}
	}
	out := make([]domain.OrderItemFixedCost, 0)
	indexByCategory := make(map[int64]int)
	for _, productFixedCost := range product.FixedCosts {
		name, matches := orderCategoryNames[productFixedCost.CategoryID]
		if !matches {
			continue
		}
		if productFixedCost.Value < 0 {
			return nil, errors.New(domain.OrderFixedCostNegativeError)
		}
		if index, ok := indexByCategory[productFixedCost.CategoryID]; ok {
			out[index].Value += productFixedCost.Value
			continue
		}
		indexByCategory[productFixedCost.CategoryID] = len(out)
		out = append(out, domain.OrderItemFixedCost{
			CategoryID:   productFixedCost.CategoryID,
			CategoryName: name,
			Value:        productFixedCost.Value,
			Kept:         kept[productFixedCost.CategoryID],
		})
	}
	return out, nil
}

func (s *Store) productOrderCalculationData(productID int64, profile domain.FiscalProfile) (domain.Product, domain.PricingSnapshot, domain.Cents, float64, error) {
	product, err := s.GetProduct(productID)
	if err != nil {
		return domain.Product{}, domain.PricingSnapshot{}, 0, 0, err
	}
	effective := product.Pricing
	effective.Regime = profile.Regime
	effective.DasMonthlyMEI = profile.DasMonthlyMEI
	effective.ProductiveHoursMonth = profile.ProductiveHoursMonth
	effective.HybridEnabled = profile.HybridEnabled
	effective.CBSRate = profile.CBSRate
	effective.IBSRate = profile.IBSRate
	effective.ReducedDasRate = profile.ReducedDasRate
	effective.InputCreditPercent = profile.InputCreditPercent
	effective.Marketplace = nil
	if product.Pricing.FiscalRateID > 0 {
		var name string
		var rate domain.BasisPoints
		err := s.db.QueryRow(`SELECT name, rate FROM fiscal_rates WHERE id = ?`, product.Pricing.FiscalRateID).Scan(&name, &rate)
		if err == nil {
			effective.FiscalRateID = product.Pricing.FiscalRateID
			effective.FiscalRateName = name
			effective.FiscalRate = rate
		} else if !errors.Is(err, sql.ErrNoRows) {
			return domain.Product{}, domain.PricingSnapshot{}, 0, 0, err
		}
	}
	calcProduct := product
	calcProduct.Pricing = effective
	if calcProduct.FinalPrice <= 0 {
		calcProduct.FinalPrice = 1
	}
	costs, err := s.CalculateProduct(&calcProduct)
	if err != nil {
		return domain.Product{}, domain.PricingSnapshot{}, 0, 0, err
	}
	if costs.Selected.Error != "" {
		return domain.Product{}, domain.PricingSnapshot{}, 0, 0, errors.New(costs.Selected.Error)
	}
	productionCost := costs.ProductionCost
	if effective.TaxesEnabled && effective.Regime == domain.RegimeSimples && effective.HybridEnabled {
		productionCost = costs.NetProductionCost
	}
	var weight float64
	for _, filament := range product.Filaments {
		weight += filament.WeightG
	}
	return product, effective, productionCost, weight, nil
}

func (s *Store) saveOrderWrite(tx *sql.Tx, order *domain.Order, status domain.OrderStatus, confirmedAt, now string) error {
	addressJSON, err := json.Marshal(order.ClientAddressSnapshot)
	if err != nil {
		return err
	}
	channelSnapshotJSON := ""
	if order.SalesChannelSnapshot != nil {
		raw, err := json.Marshal(order.SalesChannelSnapshot)
		if err != nil {
			return err
		}
		channelSnapshotJSON = string(raw)
	}
	args := []any{
		nullableID(order.ClientID), order.ClientName, order.ClientDocument, order.ClientPhone,
		string(addressJSON), string(order.SalesChannelType), nullableID(order.MarketplaceID),
		order.PaymentMethodID, order.PaymentMethodName, order.FixedCostsTotal, order.ItemsSubtotal, order.DiscountAmount,
		order.CustomerShippingPaid, order.ShippingCostPaidBySeller,
		boolInt(order.SellerShippingSubsidyOverride), order.SellerShippingSubsidy,
		order.TotalPaidByCustomer, order.TotalProductionCost, order.TotalTaxAmount,
		order.TotalFeesAmount, order.NetProfit, order.CommissionRateSnapshot,
		order.FixedFeeSnapshot, order.PaymentFixedFeeSnapshot,
		order.PaymentGatewayRateSnapshot, order.AnticipationFeeSnapshot,
		channelSnapshotJSON, order.Notes, order.OrderDate, confirmedAt, now,
	}
	if order.ID == 0 {
		placeholder := fmt.Sprintf("pending-%d", time.Now().UnixNano())
		args = append(args, placeholder, status, now)
		res, err := tx.Exec(`
			INSERT INTO orders (
				client_id, client_name, client_document, client_phone, client_address_snapshot,
				sales_channel_type, marketplace_id, payment_method_id, payment_method_name_snapshot,
				fixed_costs_total, items_subtotal, discount_amount, customer_shipping_paid,
				shipping_cost_paid_by_seller, seller_shipping_subsidy_override, seller_shipping_subsidy,
				total_paid_by_customer, total_production_cost, total_tax_amount, total_fees_amount,
				net_profit, commission_rate_snapshot, fixed_fee_snapshot, payment_fixed_fee_snapshot,
				payment_gateway_rate_snapshot, anticipation_fee_snapshot, sales_channel_snapshot_json,
				notes, order_date, confirmed_at, updated_at, code, status, created_at
			) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`, args...)
		if err != nil {
			return err
		}
		order.ID, err = res.LastInsertId()
		if err != nil {
			return err
		}
		prefix, err := readOrderCodePrefix(tx)
		if err != nil {
			return err
		}
		order.Code = formatOrderCode(prefix, order.ID)
		if _, err := tx.Exec(`UPDATE orders SET code = ? WHERE id = ?`, order.Code, order.ID); err != nil {
			return err
		}
		order.Status = status
		order.ConfirmedAt = confirmedAt
		order.CreatedAt = now
		order.UpdatedAt = now
		return nil
	}
	args = append(args, status, order.ID)
	res, err := tx.Exec(`
		UPDATE orders SET
			client_id=?, client_name=?, client_document=?, client_phone=?, client_address_snapshot=?,
			sales_channel_type=?, marketplace_id=?, payment_method_id=?, payment_method_name_snapshot=?,
			fixed_costs_total=?, items_subtotal=?, discount_amount=?, customer_shipping_paid=?,
			shipping_cost_paid_by_seller=?, seller_shipping_subsidy_override=?, seller_shipping_subsidy=?,
			total_paid_by_customer=?, total_production_cost=?, total_tax_amount=?, total_fees_amount=?,
			net_profit=?, commission_rate_snapshot=?, fixed_fee_snapshot=?, payment_fixed_fee_snapshot=?,
			payment_gateway_rate_snapshot=?, anticipation_fee_snapshot=?, sales_channel_snapshot_json=?,
			notes=?, order_date=?, confirmed_at=?, updated_at=?, status=?
		WHERE id=?`, args...)
	if err != nil {
		return err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return err
	}
	if affected == 0 {
		return sql.ErrNoRows
	}
	order.Status = status
	order.ConfirmedAt = confirmedAt
	order.UpdatedAt = now
	return nil
}

func (s *Store) replaceOrderFixedCosts(exec execer, order *domain.Order, now string) error {
	if _, err := exec.Exec(`DELETE FROM order_fixed_costs WHERE order_id = ?`, order.ID); err != nil {
		return err
	}
	for _, fixedCost := range order.FixedCosts {
		if _, err := exec.Exec(`
			INSERT INTO order_fixed_costs (
				order_id, category_id, category_name, value, created_at, updated_at
			) VALUES (?,?,?,?,?,?)`,
			order.ID, fixedCost.CategoryID, fixedCost.CategoryName, fixedCost.Value, now, now); err != nil {
			return err
		}
	}
	return nil
}

func (s *Store) replaceOrderItems(exec execer, order *domain.Order, now string) error {
	if _, err := exec.Exec(`DELETE FROM order_item_fixed_costs WHERE order_id = ?`, order.ID); err != nil {
		return err
	}
	if _, err := exec.Exec(`DELETE FROM order_items WHERE order_id = ?`, order.ID); err != nil {
		return err
	}
	for i := range order.Items {
		item := &order.Items[i]
		var taxJSON string
		if item.TaxSnapshot != nil {
			raw, err := json.Marshal(item.TaxSnapshot)
			if err != nil {
				return err
			}
			taxJSON = string(raw)
		}
		var productID any
		if item.ProductID > 0 {
			productID = item.ProductID
		}
		res, err := exec.Exec(`
			INSERT INTO order_items (
				order_id, product_id, product_name, quantity, unit_price, base_unit_price,
				discount_allocated, production_cost_snapshot, tax_rate_snapshot, tax_amount,
				das_amount, cbs_amount, ibs_amount, tax_snapshot_json, created_at, updated_at
			) VALUES (?,?,?,?,?,?,?,?,?,?,?,?,?,?,?,?)`,
			order.ID, productID, item.ProductName, item.Quantity, item.UnitPrice,
			item.BaseUnitPrice, item.DiscountAllocated, item.ProductionCostSnapshot,
			item.TaxRateSnapshot, item.TaxAmount, item.DasAmount, item.CbsAmount,
			item.IbsAmount, taxJSON, now, now)
		if err != nil {
			return err
		}
		item.ID, err = res.LastInsertId()
		if err != nil {
			return err
		}
		item.OrderID = order.ID
		item.CreatedAt = now
		item.UpdatedAt = now
		for _, fixedCost := range item.FixedCosts {
			if _, err := exec.Exec(`
				INSERT INTO order_item_fixed_costs (
					order_id, order_item_id, category_id, category_name, value, kept,
					created_at, updated_at
				) VALUES (?,?,?,?,?,?,?,?)`,
				order.ID, item.ID, fixedCost.CategoryID, fixedCost.CategoryName,
				fixedCost.Value, boolInt(fixedCost.Kept), now, now); err != nil {
				return err
			}
		}
	}
	return nil
}

// SaveOrder creates or updates a draft order, recalculating its totals.
func (s *Store) SaveOrder(order *domain.Order) error {
	if order.Status == "" {
		order.Status = domain.OrderStatusDraft
	}
	if order.Status != domain.OrderStatusDraft {
		return ErrOrderNotDraft
	}
	if order.ID > 0 {
		var status, createdAt string
		if err := s.db.QueryRow(`SELECT status, created_at FROM orders WHERE id = ?`, order.ID).Scan(&status, &createdAt); err != nil {
			return err
		}
		if domain.OrderStatus(status) != domain.OrderStatusDraft {
			return ErrOrderNotDraft
		}
		order.CreatedAt = createdAt
	}
	if err := s.calculateOrder(order); err != nil {
		return err
	}
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	now := orderNow()
	if err := s.saveOrderWrite(tx, order, domain.OrderStatusDraft, "", now); err != nil {
		return err
	}
	if err := s.replaceOrderFixedCosts(tx, order, now); err != nil {
		return err
	}
	if err := s.replaceOrderItems(tx, order, now); err != nil {
		return err
	}
	return tx.Commit()
}

// DeleteOrder removes a draft order and its items.
func (s *Store) DeleteOrder(id int64) error {
	tx, err := s.db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	var status string
	if err := tx.QueryRow(`SELECT status FROM orders WHERE id = ?`, id).Scan(&status); err != nil {
		return err
	}
	if domain.OrderStatus(status) != domain.OrderStatusDraft {
		return ErrOrderOnlyDraftDelete
	}
	if _, err := tx.Exec(`DELETE FROM orders WHERE id = ?`, id); err != nil {
		return err
	}
	return tx.Commit()
}

// ConfirmOrder finalizes the draft, freezes snapshots and creates the linked
// production order with one ticket per item unit.
func (s *Store) ConfirmOrder(id int64) (domain.Order, error) {
	order, err := loadOrderWithItems(s.db, id)
	if err != nil {
		return domain.Order{}, err
	}
	if order.Status != domain.OrderStatusDraft {
		return domain.Order{}, ErrOrderNotDraftConfirm
	}
	if len(order.Items) == 0 {
		return domain.Order{}, errors.New(domain.OrderItemsRequiredError)
	}
	if err := s.calculateOrder(&order); err != nil {
		return domain.Order{}, err
	}
	now := orderNow()
	tx, err := s.db.Begin()
	if err != nil {
		return domain.Order{}, err
	}
	defer tx.Rollback()
	var currentStatus string
	if err := tx.QueryRow(`SELECT status FROM orders WHERE id = ?`, order.ID).Scan(&currentStatus); err != nil {
		return domain.Order{}, err
	}
	if domain.OrderStatus(currentStatus) != domain.OrderStatusDraft {
		return domain.Order{}, ErrOrderNotDraftConfirm
	}
	if err := s.saveOrderWrite(tx, &order, domain.OrderStatusConfirmed, now, now); err != nil {
		return domain.Order{}, err
	}
	if err := s.replaceOrderFixedCosts(tx, &order, now); err != nil {
		return domain.Order{}, err
	}
	if err := s.replaceOrderItems(tx, &order, now); err != nil {
		return domain.Order{}, err
	}
	entryColumnID, err := productionEntryColumnID(tx)
	if err != nil {
		return domain.Order{}, err
	}
	title := fmt.Sprintf("#%s - %s", order.Code, order.ClientName)
	res, err := tx.Exec(`INSERT INTO production_orders (title, sales_order_id, created_at, updated_at) VALUES (?, ?, ?, ?)`,
		title, order.ID, now, now)
	if err != nil {
		return domain.Order{}, err
	}
	productionOrderID, err := res.LastInsertId()
	if err != nil {
		return domain.Order{}, err
	}
	for i := range order.Items {
		item := &order.Items[i]
		if item.ProductID <= 0 {
			return domain.Order{}, ErrOrderItemProductRequired
		}
		if _, _, _, _, err := loadProductionProduct(tx, item.ProductID); err != nil {
			return domain.Order{}, err
		}
		for unit := int64(0); unit < item.Quantity; unit++ {
			ticketRes, err := tx.Exec(`
				INSERT INTO production_tickets (
					order_id, product_id, product_ref_id, agreed_price, column_id,
					created_at, updated_at, sales_order_item_id
				) VALUES (?, ?, ?, ?, ?, ?, ?, ?)`,
				productionOrderID, item.ProductID, item.ProductID, item.UnitPrice,
				entryColumnID, now, now, item.ID)
			if err != nil {
				return domain.Order{}, err
			}
			ticketID, err := ticketRes.LastInsertId()
			if err != nil {
				return domain.Order{}, err
			}
			if _, err := tx.Exec(`INSERT INTO production_ticket_stage_history (ticket_id, column_id, entered_at) VALUES (?, ?, ?)`,
				ticketID, entryColumnID, now); err != nil {
				return domain.Order{}, err
			}
		}
	}
	if err := tx.Commit(); err != nil {
		return domain.Order{}, err
	}
	return s.GetOrder(order.ID)
}

// RevertOrderToDraft reopens a confirmed order if production did not leave the
// entry stage, removing unstarted tickets and soft-deleting the linked lane.
func (s *Store) RevertOrderToDraft(id int64) (domain.Order, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return domain.Order{}, err
	}
	defer tx.Rollback()
	var status string
	if err := tx.QueryRow(`SELECT status FROM orders WHERE id = ?`, id).Scan(&status); err != nil {
		return domain.Order{}, err
	}
	if domain.OrderStatus(status) != domain.OrderStatusConfirmed {
		return domain.Order{}, ErrOrderNotConfirmedRevert
	}
	entryColumnID, err := productionEntryColumnID(tx)
	if err != nil {
		return domain.Order{}, err
	}
	var productionOrderID int64
	var completedAt, archivedAt sql.NullString
	err = tx.QueryRow(`
		SELECT id, completed_at, archived_at FROM production_orders
		WHERE sales_order_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, id).
		Scan(&productionOrderID, &completedAt, &archivedAt)
	if err == nil {
		if completedAt.Valid || archivedAt.Valid {
			return domain.Order{}, ErrOrderProductionStarted
		}
		var left int
		if err := tx.QueryRow(`
			SELECT COUNT(*) FROM production_tickets t
			WHERE t.order_id = ? AND (
				t.column_id <> ? OR EXISTS (
					SELECT 1 FROM production_ticket_stage_history h
					WHERE h.ticket_id = t.id AND h.column_id <> ?
				)
			)`, productionOrderID, entryColumnID, entryColumnID).Scan(&left); err != nil {
			return domain.Order{}, err
		}
		if left > 0 {
			return domain.Order{}, ErrOrderProductionStarted
		}
		now := orderNow()
		if _, err := tx.Exec(`DELETE FROM production_ticket_stage_history WHERE ticket_id IN (SELECT id FROM production_tickets WHERE order_id = ?)`, productionOrderID); err != nil {
			return domain.Order{}, err
		}
		if _, err := tx.Exec(`DELETE FROM production_tickets WHERE order_id = ?`, productionOrderID); err != nil {
			return domain.Order{}, err
		}
		if _, err := tx.Exec(`UPDATE production_orders SET deleted_at = ?, updated_at = ? WHERE id = ?`, now, now, productionOrderID); err != nil {
			return domain.Order{}, err
		}
	} else if !errors.Is(err, sql.ErrNoRows) {
		return domain.Order{}, err
	}
	now := orderNow()
	res, err := tx.Exec(`
		UPDATE orders SET status = 'draft', confirmed_at = '', commission_rate_snapshot = 0,
			fixed_fee_snapshot = 0, payment_fixed_fee_snapshot = 0, payment_gateway_rate_snapshot = 0,
			anticipation_fee_snapshot = 0, payment_method_name_snapshot = '',
			sales_channel_snapshot_json = '', updated_at = ?
		WHERE id = ? AND status = 'confirmed'`, now, id)
	if err != nil {
		return domain.Order{}, err
	}
	affected, err := res.RowsAffected()
	if err != nil {
		return domain.Order{}, err
	}
	if affected == 0 {
		return domain.Order{}, ErrOrderNotConfirmedRevert
	}
	if err := tx.Commit(); err != nil {
		return domain.Order{}, err
	}
	return s.GetOrder(id)
}

// CancelOrder cancels the order and optionally soft-deletes the linked active
// production order according to productionAction ("keep" or "cancel").
func (s *Store) CancelOrder(id int64, productionAction string) (domain.Order, error) {
	if productionAction != "keep" && productionAction != "cancel" {
		return domain.Order{}, ErrOrderProductionAction
	}
	tx, err := s.db.Begin()
	if err != nil {
		return domain.Order{}, err
	}
	defer tx.Rollback()
	var status string
	if err := tx.QueryRow(`SELECT status FROM orders WHERE id = ?`, id).Scan(&status); err != nil {
		return domain.Order{}, err
	}
	if domain.OrderStatus(status) == domain.OrderStatusCanceled {
		return domain.Order{}, ErrOrderAlreadyCanceled
	}
	now := orderNow()
	if productionAction == "cancel" {
		var productionOrderID int64
		err := tx.QueryRow(`SELECT id FROM production_orders WHERE sales_order_id = ? AND deleted_at IS NULL ORDER BY id DESC LIMIT 1`, id).Scan(&productionOrderID)
		if err == nil {
			if _, err := tx.Exec(`UPDATE production_orders SET deleted_at = ?, updated_at = ? WHERE id = ?`, now, now, productionOrderID); err != nil {
				return domain.Order{}, err
			}
			if _, err := tx.Exec(`UPDATE production_tickets SET product_id = NULL WHERE order_id = ?`, productionOrderID); err != nil {
				return domain.Order{}, err
			}
		} else if !errors.Is(err, sql.ErrNoRows) {
			return domain.Order{}, err
		}
	}
	if _, err := tx.Exec(`UPDATE orders SET status = 'canceled', updated_at = ? WHERE id = ?`, now, id); err != nil {
		return domain.Order{}, err
	}
	if err := tx.Commit(); err != nil {
		return domain.Order{}, err
	}
	return s.GetOrder(id)
}

// CompleteOrder manually marks a confirmed order as completed.
func (s *Store) CompleteOrder(id int64) (domain.Order, error) {
	tx, err := s.db.Begin()
	if err != nil {
		return domain.Order{}, err
	}
	defer tx.Rollback()
	var status string
	if err := tx.QueryRow(`SELECT status FROM orders WHERE id = ?`, id).Scan(&status); err != nil {
		return domain.Order{}, err
	}
	switch domain.OrderStatus(status) {
	case domain.OrderStatusCompleted:
		if err := tx.Commit(); err != nil {
			return domain.Order{}, err
		}
		return s.GetOrder(id)
	case domain.OrderStatusConfirmed:
	default:
		return domain.Order{}, ErrOrderCompleteDraft
	}
	now := orderNow()
	if _, err := tx.Exec(`UPDATE orders SET status = 'completed', updated_at = ? WHERE id = ?`, now, id); err != nil {
		return domain.Order{}, err
	}
	if err := tx.Commit(); err != nil {
		return domain.Order{}, err
	}
	return s.GetOrder(id)
}
