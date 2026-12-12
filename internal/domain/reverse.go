package domain

import "errors"

// ReverseInput reúne os dados do simulador reverso.
type ReverseInput struct {
	QuoteName          string
	QuoteFinalPrice    Cents
	QuoteMarginPercent BasisPoints
	Pricing            PricingSnapshot
	Channel            ChannelSnapshot
	CompetitorPrice    Cents
}

// ReverseResult é o resultado do simulador reverso.
type ReverseResult struct {
	QuoteName         string      `json:"quoteName"`
	Regime            TaxRegime   `json:"regime"`
	TaxesEnabled      bool        `json:"taxesEnabled"`
	ProductionCost    Cents       `json:"productionCost"`
	Commission        Cents       `json:"commission"`
	FixedFee          Cents       `json:"fixedFee"`
	Freight           Cents       `json:"freight"`
	Das               Cents       `json:"das"`
	Taxes             Cents       `json:"taxes"`
	Profit            Cents       `json:"profit"`
	RealMarginPercent BasisPoints `json:"realMarginPercent"`
	FinalPrice        Cents       `json:"finalPrice"`
	FixedFeePercent   BasisPoints `json:"fixedFeePercent"`
	FixedFeeWarning   bool        `json:"fixedFeeWarning"`
	Loss              bool        `json:"loss"`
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
	if p.Marketplace != nil {
		return reverseMarketplace(in, *p.Marketplace)
	}
	if p.TaxesEnabled && p.Regime == RegimeSimples && p.HybridEnabled {
		return ReverseResult{}, errors.New(ReverseHybridError)
	}

	quotePrice := in.QuoteFinalPrice
	quoteFee, quoteFreight, _ := resolveChannel(p.Channel, quotePrice)
	quoteCommission := ApplyBP(quotePrice, p.Channel.CommissionPercent)

	var quoteDas Cents
	if p.TaxesEnabled && p.Regime == RegimeSimples {
		quoteDas = ApplyBP(quotePrice, p.FiscalRate)
	}
	quoteProfit := ApplyBP(quotePrice, in.QuoteMarginPercent)

	// C3D = PV − comissão − DAS − taxa fixa − frete − lucro.
	cost := quotePrice - quoteCommission - quoteDas - quoteFee - quoteFreight - quoteProfit
	if cost < 0 {
		return ReverseResult{}, errors.New(ReverseNegativeCostError)
	}

	fee, freight, _ := resolveChannel(in.Channel, in.CompetitorPrice)
	commission := ApplyBP(in.CompetitorPrice, in.Channel.CommissionPercent)

	var das Cents
	if p.TaxesEnabled && p.Regime == RegimeSimples {
		das = ApplyBP(in.CompetitorPrice, p.FiscalRate)
	}
	taxes := das

	profit := in.CompetitorPrice - cost - fee - freight - commission - taxes
	realMargin := BasisPoints(0)
	if in.CompetitorPrice > 0 {
		realMargin = BasisPoints(RoundDiv(int64(profit)*BasisPointsScale, int64(in.CompetitorPrice)))
	}
	fixedFeePercent := BasisPoints(0)
	if in.CompetitorPrice > 0 {
		fixedFeePercent = BasisPoints(RoundDiv(int64(fee)*BasisPointsScale, int64(in.CompetitorPrice)))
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
		FixedFeeWarning:   fixedFeePercent > 3000,
		Loss:              profit <= 0,
	}, nil
}

func reverseMarketplace(in ReverseInput, snapshot MarketplaceSnapshot) (ReverseResult, error) {
	inputs := snapshot.Inputs
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	quoteResult := EvaluateMarketplace(snapshot, inputs, in.QuoteFinalPrice)
	quoteTaxes := marketplaceTaxes(quoteResult.GrossCents, in.Pricing)
	quoteProfit := ApplyBP(marketplaceBase(quoteResult.GrossCents, in.Pricing), in.QuoteMarginPercent)
	cost := quoteResult.GrossCents - quoteResult.FeesCents - quoteTaxes - quoteProfit
	if cost < 0 {
		return ReverseResult{}, errors.New(ReverseNegativeCostError)
	}

	result := EvaluateMarketplace(snapshot, inputs, in.CompetitorPrice)
	taxes := marketplaceTaxes(result.GrossCents, in.Pricing)
	profit := result.GrossCents - cost - result.FeesCents - taxes
	commission, fixedFee, freight := marketplaceFeeParts(result.Items)
	base := marketplaceBase(result.GrossCents, in.Pricing)
	realMargin := BasisPoints(0)
	if base > 0 {
		realMargin = BasisPoints(RoundDiv(int64(profit)*BasisPointsScale, int64(base)))
	}
	fixedFeePercent := BasisPoints(0)
	if result.GrossCents > 0 {
		fixedFeePercent = BasisPoints(RoundDiv(int64(fixedFee)*BasisPointsScale, int64(result.GrossCents)))
	}
	return ReverseResult{
		QuoteName:         in.QuoteName,
		Regime:            in.Pricing.Regime,
		TaxesEnabled:      in.Pricing.TaxesEnabled,
		ProductionCost:    cost / Cents(quantity),
		Commission:        commission / Cents(quantity),
		FixedFee:          fixedFee / Cents(quantity),
		Freight:           freight / Cents(quantity),
		Das:               taxes / Cents(quantity),
		Taxes:             taxes / Cents(quantity),
		Profit:            profit / Cents(quantity),
		RealMarginPercent: realMargin,
		FinalPrice:        in.CompetitorPrice,
		FixedFeePercent:   fixedFeePercent,
		FixedFeeWarning:   fixedFeePercent > 3000,
		Loss:              profit <= 0,
	}, nil
}
