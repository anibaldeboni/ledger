package domain

import (
	"errors"
	"math"
)

const (
	OrderItemsRequiredError         = "Informe ao menos um item no pedido."
	OrderQuantityInvalidError       = "A quantidade do item deve ser maior que zero."
	OrderUnitPriceNegativeError     = "O preço unitário do item não pode ser negativo."
	OrderFixedCostNegativeError     = "Os custos fixos do pedido não podem ser negativos."
	OrderDiscountNegativeError      = "O desconto do pedido não pode ser negativo."
	OrderDiscountAboveSubtotalError = "O desconto do pedido não pode ser maior que o subtotal dos itens."
	OrderShippingNegativeError      = "Os valores de frete não podem ser negativos."
	OrderSubsidyNegativeError       = "O subsídio de frete não pode ser negativo."
	OrderChannelRequiredError       = "Selecione um canal de venda."
	OrderChannelInvalidError        = "Canal de venda inválido."
	OrderMarketplaceMissingError    = "O canal de marketplace não tem uma versão ativa."
	OrderPaymentMethodRequiredError = "Selecione um meio de pagamento."
)

// OrderCalculationItem são as entradas de cálculo de um item do pedido.
type OrderCalculationItem struct {
	ProductID      int64
	ProductName    string
	Quantity       int64
	UnitPrice      Cents
	BaseUnitPrice  Cents
	FixedCosts     []OrderItemFixedCost
	ProductionCost Cents
	WeightG        float64 // gramas por unidade, para o peso consolidado do marketplace
	Pricing        PricingSnapshot
}

// OrderCalculationInput reúne tudo que o motor puro precisa para calcular um pedido.
type OrderCalculationInput struct {
	Items                         []OrderCalculationItem
	FixedCosts                    []OrderFixedCost
	Channel                       SalesChannel
	Marketplace                   *MarketplaceSnapshot
	PaymentMethod                 PaymentMethod
	DiscountAmount                Cents
	CustomerShippingPaid          Cents
	ShippingCostPaidBySeller      Cents
	SellerShippingSubsidyOverride bool
	SellerShippingSubsidy         Cents
}

// OrderCalculationResult devolve os totais e os snapshots congeláveis do pedido.
type OrderCalculationResult struct {
	ItemsSubtotal                 Cents
	FixedCostsTotal               Cents
	DiscountAmount                Cents
	CustomerShippingPaid          Cents
	ShippingCostPaidBySeller      Cents
	SellerShippingSubsidyOverride bool
	SellerShippingSubsidy         Cents
	TotalPaidByCustomer           Cents
	TotalProductionCost           Cents
	TotalTaxAmount                Cents
	TotalFeesAmount               Cents
	NetProfit                     Cents
	CommissionAmount              Cents
	FixedFeeAmount                Cents
	CommissionRateSnapshot        BasisPoints
	FixedFeeSnapshot              Cents
	PaymentFeesAmount             Cents
	PaymentFixedFeeSnapshot       Cents
	PaymentGatewayRateSnapshot    BasisPoints
	AnticipationFeeSnapshot       Cents
	ChannelSnapshot               *SalesChannelSnapshot
	Items                         []OrderItem
}

type itemTaxResult struct {
	rate     BasisPoints
	amount   Cents
	das      Cents
	cbs      Cents
	ibs      Cents
	snapshot TaxSnapshot
}

// OrderFinancialCalculatorService é o motor puro de precificação do pedido.
// Ele desacopla impostos por item das taxas do canal consolidadas no pedido.
type OrderFinancialCalculatorService struct{}

// Calculate valida as entradas, rateia descontos, calcula impostos por item e
// taxas do canal, e devolve os totais financeiros do pedido.
func (OrderFinancialCalculatorService) Calculate(in OrderCalculationInput) (OrderCalculationResult, error) {
	if len(in.Items) == 0 {
		return OrderCalculationResult{}, errors.New(OrderItemsRequiredError)
	}
	if in.DiscountAmount < 0 {
		return OrderCalculationResult{}, errors.New(OrderDiscountNegativeError)
	}
	var orderFixedCostsTotal Cents
	for _, fixedCost := range in.FixedCosts {
		if fixedCost.Value < 0 {
			return OrderCalculationResult{}, errors.New(OrderFixedCostNegativeError)
		}
		orderFixedCostsTotal = Cents(satAdd(int64(orderFixedCostsTotal), int64(fixedCost.Value)))
	}
	if in.CustomerShippingPaid < 0 || in.ShippingCostPaidBySeller < 0 {
		return OrderCalculationResult{}, errors.New(OrderShippingNegativeError)
	}
	if in.SellerShippingSubsidy < 0 {
		return OrderCalculationResult{}, errors.New(OrderSubsidyNegativeError)
	}
	if in.Channel.ChannelType == "" {
		return OrderCalculationResult{}, errors.New(OrderChannelRequiredError)
	}
	switch in.Channel.ChannelType {
	case SalesChannelMarketplace:
		if in.Marketplace == nil {
			return OrderCalculationResult{}, errors.New(OrderMarketplaceMissingError)
		}
	case SalesChannelDirect:
	default:
		return OrderCalculationResult{}, errors.New(OrderChannelInvalidError)
	}
	if in.PaymentMethod.ID <= 0 {
		return OrderCalculationResult{}, errors.New(OrderPaymentMethodRequiredError)
	}

	type preparedItem struct {
		item           OrderCalculationItem
		baseUnitPrice  Cents
		unitPrice      Cents
		fixedCosts     []OrderItemFixedCost
		productionCost Cents
	}
	prepared := make([]preparedItem, len(in.Items))
	itemSubtotals := make([]Cents, len(in.Items))
	var itemsSubtotal Cents
	for i, item := range in.Items {
		if item.Quantity <= 0 {
			return OrderCalculationResult{}, errors.New(OrderQuantityInvalidError)
		}
		if item.ProductionCost < 0 {
			return OrderCalculationResult{}, errors.New(OrderUnitPriceNegativeError)
		}
		baseUnitPrice := item.BaseUnitPrice
		if baseUnitPrice == 0 && len(item.FixedCosts) == 0 {
			baseUnitPrice = item.UnitPrice
		}
		if item.UnitPrice < 0 || baseUnitPrice < 0 {
			return OrderCalculationResult{}, errors.New(OrderUnitPriceNegativeError)
		}
		var deduction Cents
		fixedCosts := make([]OrderItemFixedCost, len(item.FixedCosts))
		for j, fixedCost := range item.FixedCosts {
			if fixedCost.Value < 0 {
				return OrderCalculationResult{}, errors.New(OrderFixedCostNegativeError)
			}
			fixedCosts[j] = fixedCost
			if !fixedCost.Kept {
				deduction = Cents(satAdd(int64(deduction), int64(fixedCost.Value)))
			}
		}
		unitPrice := Cents(satSub(int64(baseUnitPrice), int64(deduction)))
		if unitPrice < 0 {
			unitPrice = 0
		}
		productionCost := Cents(satSub(int64(item.ProductionCost), int64(deduction)))
		if productionCost < 0 {
			productionCost = 0
		}
		subtotal := Cents(satMul(int64(unitPrice), item.Quantity))
		itemSubtotals[i] = subtotal
		itemsSubtotal = Cents(satAdd(int64(itemsSubtotal), int64(subtotal)))
		prepared[i] = preparedItem{
			item:           item,
			baseUnitPrice:  baseUnitPrice,
			unitPrice:      unitPrice,
			fixedCosts:     fixedCosts,
			productionCost: productionCost,
		}
	}
	if in.DiscountAmount > itemsSubtotal {
		return OrderCalculationResult{}, errors.New(OrderDiscountAboveSubtotalError)
	}

	discounts := allocateOrderDiscount(itemSubtotals, itemsSubtotal, in.DiscountAmount)
	result := OrderCalculationResult{
		ItemsSubtotal:                 itemsSubtotal,
		FixedCostsTotal:               orderFixedCostsTotal,
		DiscountAmount:                in.DiscountAmount,
		CustomerShippingPaid:          in.CustomerShippingPaid,
		ShippingCostPaidBySeller:      in.ShippingCostPaidBySeller,
		SellerShippingSubsidyOverride: in.SellerShippingSubsidyOverride,
		TotalProductionCost:           orderFixedCostsTotal,
		Items:                         make([]OrderItem, 0, len(in.Items)),
	}
	result.TotalPaidByCustomer = Cents(satSub(
		satAdd(satAdd(int64(itemsSubtotal), int64(in.CustomerShippingPaid)), int64(orderFixedCostsTotal)),
		int64(in.DiscountAmount),
	))

	for i, current := range prepared {
		item := current.item
		netBase := Cents(satSub(int64(itemSubtotals[i]), int64(discounts[i])))
		tax, err := calculateOrderItemTax(netBase, item.Pricing)
		if err != nil {
			return OrderCalculationResult{}, err
		}
		productionTotal := Cents(satMul(int64(current.productionCost), item.Quantity))
		result.TotalProductionCost = Cents(satAdd(int64(result.TotalProductionCost), int64(productionTotal)))
		result.TotalTaxAmount = Cents(satAdd(int64(result.TotalTaxAmount), int64(tax.amount)))
		snapshot := tax.snapshot
		result.Items = append(result.Items, OrderItem{
			ProductID:              item.ProductID,
			ProductName:            item.ProductName,
			Quantity:               item.Quantity,
			UnitPrice:              current.unitPrice,
			BaseUnitPrice:          current.baseUnitPrice,
			FixedCosts:             current.fixedCosts,
			DiscountAllocated:      discounts[i],
			ProductionCostSnapshot: current.productionCost,
			TaxRateSnapshot:        tax.rate,
			TaxAmount:              tax.amount,
			DasAmount:              tax.das,
			CbsAmount:              tax.cbs,
			IbsAmount:              tax.ibs,
			TaxSnapshot:            &snapshot,
		})
	}

	feeBase := result.TotalPaidByCustomer
	var channelCommission, channelFixed Cents
	result.SellerShippingSubsidy = 0
	channel := in.Channel
	switch channel.ChannelType {
	case SalesChannelDirect:
		channel.ID = 0
		channel.MarketplaceID = 0
		channel.IsDefault = true
		if channel.Name == "" {
			channel.Name = SalesChannelDirectName
		}
		if in.SellerShippingSubsidyOverride {
			result.SellerShippingSubsidy = in.SellerShippingSubsidy
		}
		result.ChannelSnapshot = &SalesChannelSnapshot{Channel: channel}
	case SalesChannelMarketplace:
		snapshot := *in.Marketplace
		inputs := snapshot.Inputs
		inputs.Quantity = 1
		inputs.WeightG = consolidatedWeightG(in.Items)
		marketplaceResult := EvaluateMarketplace(snapshot, inputs, feeBase)
		commission, marketplaceFixedFee, autoSubsidy := marketplaceFeeParts(marketplaceResult.Items)
		channelCommission = commission
		channelFixed = marketplaceFixedFee
		result.CommissionAmount = commission
		result.FixedFeeAmount = channelFixed
		result.FixedFeeSnapshot = channelFixed
		if feeBase > 0 {
			result.CommissionRateSnapshot = BasisPoints(MulDiv(int64(commission), BasisPointsScale, int64(feeBase)))
		}
		if in.SellerShippingSubsidyOverride {
			result.SellerShippingSubsidy = in.SellerShippingSubsidy
		} else {
			result.SellerShippingSubsidy = autoSubsidy
		}
		if channel.MarketplaceID == 0 {
			channel.MarketplaceID = snapshot.MarketplaceID
		}
		if channel.Name == "" {
			channel.Name = snapshot.MarketplaceName
		}
		snapshot.Inputs = inputs
		result.ChannelSnapshot = &SalesChannelSnapshot{Channel: channel, Marketplace: &snapshot}
	}

	paymentFixed := in.PaymentMethod.FixedFeePerOrder
	paymentGateway := ApplyBP(feeBase, in.PaymentMethod.PaymentGatewayRate)
	paymentAnticipation := in.PaymentMethod.AnticipationFee
	paymentFees := Cents(satAdd(
		satAdd(int64(paymentFixed), int64(paymentGateway)),
		int64(paymentAnticipation),
	))
	result.PaymentFixedFeeSnapshot = paymentFixed
	result.PaymentGatewayRateSnapshot = in.PaymentMethod.PaymentGatewayRate
	result.AnticipationFeeSnapshot = paymentAnticipation
	result.PaymentFeesAmount = paymentFees

	channelFees := Cents(satAdd(int64(channelCommission), int64(channelFixed)))
	result.TotalFeesAmount = Cents(satAdd(
		satAdd(int64(channelFees), int64(paymentFees)),
		int64(result.SellerShippingSubsidy),
	))

	result.NetProfit = Cents(satSub(
		satSub(satSub(satSub(int64(result.TotalPaidByCustomer), int64(result.TotalProductionCost)), int64(result.TotalTaxAmount)), int64(result.TotalFeesAmount)),
		int64(result.ShippingCostPaidBySeller),
	))
	return result, nil
}

// allocateOrderDiscount distribui o desconto proporcionalmente ao subtotal de
// cada item. O resto de arredondamento vai para o último item, respeitando o
// subtotal de cada um (capacidade máxima).
func allocateOrderDiscount(subtotals []Cents, itemsSubtotal, discount Cents) []Cents {
	allocated := make([]Cents, len(subtotals))
	if discount == 0 || itemsSubtotal <= 0 {
		return allocated
	}
	var sum Cents
	for i, subtotal := range subtotals {
		part := Cents(mulDivTruncAll(int64(itemsSubtotal), int64(discount), int64(subtotal)))
		if part > subtotal {
			part = subtotal
		}
		allocated[i] = part
		sum = Cents(satAdd(int64(sum), int64(part)))
	}
	remaining := Cents(satSub(int64(discount), int64(sum)))
	for i := len(subtotals) - 1; i >= 0 && remaining > 0; i-- {
		capacity := Cents(satSub(int64(subtotals[i]), int64(allocated[i])))
		if capacity <= 0 {
			continue
		}
		add := remaining
		if add > capacity {
			add = capacity
		}
		allocated[i] = Cents(satAdd(int64(allocated[i]), int64(add)))
		remaining = Cents(satSub(int64(remaining), int64(add)))
	}
	return allocated
}

func calculateOrderItemTax(netBase Cents, pricing PricingSnapshot) (itemTaxResult, error) {
	snapshot := TaxSnapshot{
		TaxesEnabled:   pricing.TaxesEnabled,
		Regime:         pricing.Regime,
		HybridEnabled:  pricing.HybridEnabled,
		FiscalRateID:   pricing.FiscalRateID,
		FiscalRateName: pricing.FiscalRateName,
		FiscalRate:     pricing.FiscalRate,
		CBSRate:        pricing.CBSRate,
		IBSRate:        pricing.IBSRate,
		ReducedDasRate: pricing.ReducedDasRate,
		NCM:            pricing.NCM,
		NCMReduction:   pricing.NCMReduction,
	}
	cbsRate, ibsRate := pricing.EffectiveCBIRates()
	snapshot.EffectiveCBSRate = cbsRate
	snapshot.EffectiveIBSRate = ibsRate
	out := itemTaxResult{snapshot: snapshot}
	if !pricing.TaxesEnabled || netBase <= 0 {
		return out, nil
	}
	switch pricing.Regime {
	case RegimeMEI:
		return out, nil
	case RegimeSimples:
		if pricing.HybridEnabled {
			if pricing.CBSRate <= 0 || pricing.IBSRate <= 0 {
				return itemTaxResult{}, errors.New(MissingHybridRatesError)
			}
			das, cbs, ibs := marketplaceTaxParts(netBase, pricing)
			out.das, out.cbs, out.ibs = das, cbs, ibs
			out.amount = Cents(satAdd(satAdd(int64(das), int64(cbs)), int64(ibs)))
			out.rate = BasisPoints(satAdd(satAdd(int64(pricing.ReducedDasRate), int64(cbsRate)), int64(ibsRate)))
			return out, nil
		}
		if pricing.FiscalRate <= 0 {
			return itemTaxResult{}, errors.New(MissingSimplesRateError)
		}
		out.rate = pricing.FiscalRate
		out.das = ApplyBP(netBase, pricing.FiscalRate)
		out.amount = out.das
		return out, nil
	default:
		return itemTaxResult{}, errors.New(MissingRegimeError)
	}
}

func consolidatedWeightG(items []OrderCalculationItem) int64 {
	var total float64
	for _, item := range items {
		if item.WeightG <= 0 || item.Quantity <= 0 {
			continue
		}
		total += item.WeightG * float64(item.Quantity)
	}
	if total <= 0 || math.IsNaN(total) || math.IsInf(total, 0) {
		return 0
	}
	return int64(math.Round(total))
}
