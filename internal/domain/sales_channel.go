package domain

// SalesChannelType identifica o tipo comercial de um canal de venda.
type SalesChannelType string

const (
	SalesChannelMarketplace    SalesChannelType = "MARKETPLACE"
	SalesChannelDirectPixCash  SalesChannelType = "DIRECT_PIX_CASH"
	SalesChannelDirectCardLink SalesChannelType = "DIRECT_CARD_LINK"
)

// SalesChannel é um canal comercial usado pelos pedidos. Para MARKETPLACE o
// cálculo vem do marketplace versionado vinculado; os canais diretos usam os
// campos de taxa próprios.
type SalesChannel struct {
	ID                 int64            `json:"id"`
	Name               string           `json:"name"`
	ChannelType        SalesChannelType `json:"channelType"`
	MarketplaceID      int64            `json:"marketplaceId"`
	FixedFeePerOrder   Cents            `json:"fixedFeePerOrder"`
	PaymentGatewayRate BasisPoints      `json:"paymentGatewayRate"`
	AnticipationFee    Cents            `json:"anticipationFee"`
	IsDefault          bool             `json:"isDefault"`
	CreatedAt          string           `json:"createdAt"`
	UpdatedAt          string           `json:"updatedAt"`
}

// SalesChannelSnapshot congela o canal e, quando aplicável, o marketplace e as
// regras usadas no cálculo de um pedido confirmado.
type SalesChannelSnapshot struct {
	Channel     SalesChannel         `json:"channel"`
	Marketplace *MarketplaceSnapshot `json:"marketplace,omitempty"`
}
