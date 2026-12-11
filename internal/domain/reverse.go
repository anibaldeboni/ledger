package domain

import "errors"

// ReverseInput reúne os dados do simulador reverso.
type ReverseInput struct {
	QuoteName          string
	QuoteFinalPrice    float64
	QuoteMarginPercent float64
	Pricing            PricingSnapshot
	Channel            ChannelSnapshot
	CompetitorPrice    float64
}

// ReverseResult é o resultado do simulador reverso.
type ReverseResult struct {
	QuoteName         string    `json:"quoteName"`
	Regime            TaxRegime `json:"regime"`
	TaxesEnabled      bool      `json:"taxesEnabled"`
	ProductionCost    float64   `json:"productionCost"`
	Commission        float64   `json:"commission"`
	FixedFee          float64   `json:"fixedFee"`
	Freight           float64   `json:"freight"`
	Das               float64   `json:"das"`
	Taxes             float64   `json:"taxes"`
	Profit            float64   `json:"profit"`
	RealMarginPercent float64   `json:"realMarginPercent"`
	FinalPrice        float64   `json:"finalPrice"`
	FixedFeePercent   float64   `json:"fixedFeePercent"`
	FixedFeeWarning   bool      `json:"fixedFeeWarning"`
	Loss              bool      `json:"loss"`
}

// Reverse reconstrói o C3D a partir do preço/margem salvos e calcula o lucro
// com o preço do concorrente. O Simples Híbrido fica fora desta versão.
func Reverse(in ReverseInput) (ReverseResult, error) {
	if in.QuoteFinalPrice <= 0 {
		return ReverseResult{}, errors.New(ReverseNoQuotePriceError)
	}
	if in.CompetitorPrice <= 0 {
		return ReverseResult{}, errors.New(ReverseInvalidPriceError)
	}

	p := in.Pricing
	if p.TaxesEnabled && p.Regime == RegimeSimples && p.HybridEnabled {
		return ReverseResult{}, errors.New(ReverseHybridError)
	}

	margin := in.QuoteMarginPercent / 100
	quotePrice := in.QuoteFinalPrice
	quoteFee, quoteFreight, _ := resolveChannel(p.Channel, quotePrice)
	quoteCommission := quotePrice * p.Channel.CommissionPercent

	var quoteDas float64
	if p.TaxesEnabled && p.Regime == RegimeSimples {
		quoteDas = quotePrice * p.FiscalRate
	}

	// C3D = PV − comissão − DAS − taxa fixa − frete − lucro.
	cost := quotePrice - quoteCommission - quoteDas - quoteFee - quoteFreight - quotePrice*margin
	if cost < 0 {
		return ReverseResult{}, errors.New(ReverseNegativeCostError)
	}

	fee, freight, _ := resolveChannel(in.Channel, in.CompetitorPrice)
	commission := in.CompetitorPrice * in.Channel.CommissionPercent

	var das float64
	if p.TaxesEnabled && p.Regime == RegimeSimples {
		das = in.CompetitorPrice * p.FiscalRate
	}
	taxes := das

	profit := in.CompetitorPrice - cost - fee - freight - commission - taxes
	realMargin := 0.0
	if in.CompetitorPrice > 0 {
		realMargin = profit / in.CompetitorPrice * 100
	}
	fixedFeePercent := 0.0
	if in.CompetitorPrice > 0 {
		fixedFeePercent = fee / in.CompetitorPrice * 100
	}

	return ReverseResult{
		QuoteName:         in.QuoteName,
		Regime:            p.Regime,
		TaxesEnabled:      p.TaxesEnabled,
		ProductionCost:    cost,
		Commission:        commission,
		FixedFee:          fee,
		Freight:           freight,
		Das:               das,
		Taxes:             taxes,
		Profit:            profit,
		RealMarginPercent: realMargin,
		FinalPrice:        in.CompetitorPrice,
		FixedFeePercent:   fixedFeePercent,
		FixedFeeWarning:   fixedFeePercent > 30,
		Loss:              profit <= 0,
	}, nil
}
