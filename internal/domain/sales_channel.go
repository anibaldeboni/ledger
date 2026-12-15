package domain

// SalesChannelType identifica a origem comercial de um pedido: venda direta ou
// um marketplace configurado. Meios de pagamento são uma entidade separada.
type SalesChannelType string

const (
	SalesChannelDirect      SalesChannelType = "DIRECT"
	SalesChannelMarketplace SalesChannelType = "MARKETPLACE"
)

const SalesChannelDirectName = "Venda direta"

// SalesChannel é a visão de um canal de venda derivada da configuração:
// "Venda direta" (id 0, padrão) ou um marketplace cadastrado (id = marketplace).
type SalesChannel struct {
	ID            int64            `json:"id"`
	Name          string           `json:"name"`
	ChannelType   SalesChannelType `json:"channelType"`
	MarketplaceID int64            `json:"marketplaceId"`
	IsDefault     bool             `json:"isDefault"`
}

// SalesChannelSnapshot congela o canal e, quando aplicável, o marketplace e as
// regras usadas no cálculo de um pedido confirmado.
type SalesChannelSnapshot struct {
	Channel     SalesChannel         `json:"channel"`
	Marketplace *MarketplaceSnapshot `json:"marketplace,omitempty"`
}
