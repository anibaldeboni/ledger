package domain

// OrderStatus identifica o estágio do pedido comercial.
type OrderStatus string

const (
	OrderStatusDraft     OrderStatus = "draft"
	OrderStatusConfirmed OrderStatus = "confirmed"
	OrderStatusCompleted OrderStatus = "completed"
	OrderStatusCanceled  OrderStatus = "canceled"
)

// TaxSnapshot registra os parâmetros fiscais usados no cálculo de um item no
// momento em que o pedido foi confirmado.
type TaxSnapshot struct {
	TaxesEnabled     bool         `json:"taxesEnabled"`
	Regime           TaxRegime    `json:"regime"`
	HybridEnabled    bool         `json:"hybridEnabled"`
	FiscalRateID     int64        `json:"fiscalRateId"`
	FiscalRateName   string       `json:"fiscalRateName"`
	FiscalRate       BasisPoints  `json:"fiscalRate"`
	CBSRate          BasisPoints  `json:"cbsRate"`
	IBSRate          BasisPoints  `json:"ibsRate"`
	ReducedDasRate   BasisPoints  `json:"reducedDasRate"`
	EffectiveCBSRate BasisPoints  `json:"effectiveCbsRate"`
	EffectiveIBSRate BasisPoints  `json:"effectiveIbsRate"`
	NCM              string       `json:"ncm"`
	NCMReduction     NCMReduction `json:"ncmReduction"`
}

// OrderFixedCost é um custo fixo cobrado uma vez no pedido.
type OrderFixedCost struct {
	CategoryID   int64  `json:"categoryId"`
	CategoryName string `json:"categoryName"`
	Value        Cents  `json:"value"`
}

// OrderItemFixedCost é um custo fixo do produto que coincide com um custo fixo
// do pedido. Kept indica se ele permanece no preço unitário do item; quando
// falso, o valor é descontado do item e cobrado apenas no pedido.
type OrderItemFixedCost struct {
	CategoryID   int64  `json:"categoryId"`
	CategoryName string `json:"categoryName"`
	Value        Cents  `json:"value"`
	Kept         bool   `json:"kept"`
}

// OrderItem é um produto vendido dentro de um pedido.
type OrderItem struct {
	ID                     int64                `json:"id"`
	OrderID                int64                `json:"orderId"`
	ProductID              int64                `json:"productId"`
	ProductName            string               `json:"productName"`
	Quantity               int64                `json:"quantity"`
	UnitPrice              Cents                `json:"unitPrice"`
	BaseUnitPrice          Cents                `json:"baseUnitPrice"`
	FixedCosts             []OrderItemFixedCost `json:"fixedCosts"`
	DiscountAllocated      Cents                `json:"discountAllocated"`
	ProductionCostSnapshot Cents                `json:"productionCostSnapshot"`
	TaxRateSnapshot        BasisPoints          `json:"taxRateSnapshot"`
	TaxAmount              Cents                `json:"taxAmount"`
	DasAmount              Cents                `json:"dasAmount"`
	CbsAmount              Cents                `json:"cbsAmount"`
	IbsAmount              Cents                `json:"ibsAmount"`
	TaxSnapshot            *TaxSnapshot         `json:"taxSnapshot,omitempty"`
	CreatedAt              string               `json:"createdAt"`
	UpdatedAt              string               `json:"updatedAt"`
}

// Order é um pedido comercial (venda) com cliente, canal, itens e totais
// financeiros. Pedido de produção é uma entidade separada (ProductionOrder).
type Order struct {
	ID                            int64                 `json:"id"`
	Code                          string                `json:"code"`
	Status                        OrderStatus           `json:"status"`
	ClientID                      int64                 `json:"clientId"`
	ClientName                    string                `json:"clientName"`
	ClientDocument                string                `json:"clientDocument"`
	ClientPhone                   string                `json:"clientPhone"`
	ClientAddressSnapshot         ClientAddress         `json:"clientAddressSnapshot"`
	SalesChannelType              SalesChannelType      `json:"salesChannelType"`
	MarketplaceID                 int64                 `json:"marketplaceId"`
	PaymentMethodID               int64                 `json:"paymentMethodId"`
	PaymentMethodName             string                `json:"paymentMethodName"`
	FixedCosts                    []OrderFixedCost      `json:"fixedCosts"`
	FixedCostsTotal               Cents                 `json:"fixedCostsTotal"`
	ItemsSubtotal                 Cents                 `json:"itemsSubtotal"`
	DiscountAmount                Cents                 `json:"discountAmount"`
	CustomerShippingPaid          Cents                 `json:"customerShippingPaid"`
	ShippingCostPaidBySeller      Cents                 `json:"shippingCostPaidBySeller"`
	SellerShippingSubsidyOverride bool                  `json:"sellerShippingSubsidyOverride"`
	SellerShippingSubsidy         Cents                 `json:"sellerShippingSubsidy"`
	TotalPaidByCustomer           Cents                 `json:"totalPaidByCustomer"`
	TotalProductionCost           Cents                 `json:"totalProductionCost"`
	TotalTaxAmount                Cents                 `json:"totalTaxAmount"`
	TotalFeesAmount               Cents                 `json:"totalFeesAmount"`
	NetProfit                     Cents                 `json:"netProfit"`
	CommissionRateSnapshot        BasisPoints           `json:"commissionRateSnapshot"`
	FixedFeeSnapshot              Cents                 `json:"fixedFeeSnapshot"`
	PaymentFixedFeeSnapshot       Cents                 `json:"paymentFixedFeeSnapshot"`
	PaymentGatewayRateSnapshot    BasisPoints           `json:"paymentGatewayRateSnapshot"`
	AnticipationFeeSnapshot       Cents                 `json:"anticipationFeeSnapshot"`
	SalesChannelSnapshot          *SalesChannelSnapshot `json:"salesChannelSnapshot,omitempty"`
	Notes                         string                `json:"notes"`
	OrderDate                     string                `json:"orderDate"`
	ConfirmedAt                   string                `json:"confirmedAt"`
	CreatedAt                     string                `json:"createdAt"`
	UpdatedAt                     string                `json:"updatedAt"`
	Items                         []OrderItem           `json:"items"`
}
