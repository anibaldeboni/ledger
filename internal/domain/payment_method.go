package domain

// PaymentMethod é uma forma de pagamento configurável pelo usuário (Pix,
// Dinheiro, Cartão…). Suas taxas entram no total do pedido além das taxas do
// canal/marketplace.
type PaymentMethod struct {
	ID                 int64       `json:"id"`
	Name               string      `json:"name"`
	FixedFeePerOrder   Cents       `json:"fixedFeePerOrder"`
	PaymentGatewayRate BasisPoints `json:"paymentGatewayRate"`
	AnticipationFee    Cents       `json:"anticipationFee"`
	IsDefault          bool        `json:"isDefault"`
	CreatedAt          string      `json:"createdAt"`
	UpdatedAt          string      `json:"updatedAt"`
}
