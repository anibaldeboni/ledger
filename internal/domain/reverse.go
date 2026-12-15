package domain

import "errors"

// ReverseInput reúne os dados do simulador reverso.
type ReverseInput struct {
	ProductName          string
	ProductFinalPrice    Cents
	ProductMarginPercent BasisPoints
	Pricing            PricingSnapshot
	CompetitorPrice    Cents
}

// ReverseResult é o resultado do simulador reverso. Taxes é sempre a soma de
// Das + CBS + IBS; os componentes ficam expostos para que o detalhamento
// reconcilie com o total.
type ReverseResult struct {
	ProductName         string      `json:"productName"`
	Regime            TaxRegime   `json:"regime"`
	TaxesEnabled      bool        `json:"taxesEnabled"`
	ProductionCost    Cents       `json:"productionCost"`
	Commission        Cents       `json:"commission"`
	FixedFee          Cents       `json:"fixedFee"`
	Freight           Cents       `json:"freight"`
	Das               Cents       `json:"das"`
	CBS               Cents       `json:"cbs"`
	IBS               Cents       `json:"ibs"`
	Taxes             Cents       `json:"taxes"`
	Profit            Cents       `json:"profit"`
	RealMarginPercent BasisPoints `json:"realMarginPercent"`
	FinalPrice        Cents       `json:"finalPrice"`
	FixedFeePercent   BasisPoints `json:"fixedFeePercent"`
	FixedFeeWarning   bool        `json:"fixedFeeWarning"`
	Loss              bool        `json:"loss"`
}

// Reverse reconstrói o C3D a partir do preço/margem salvos e calcula o lucro
// com o preço do concorrente usando o snapshot do marketplace (ou venda direta).
func Reverse(in ReverseInput) (ReverseResult, error) {
	if in.ProductFinalPrice <= 0 {
		return ReverseResult{}, errors.New(ReverseNoProductPriceError)
	}
	if in.CompetitorPrice <= 0 {
		return ReverseResult{}, errors.New(ReverseInvalidPriceError)
	}
	snapshot := MarketplaceSnapshot{
		MarketplaceName: "Venda direta",
		Inputs:          MarketplaceInputs{Quantity: 1},
	}
	if in.Pricing.Marketplace != nil {
		snapshot = *in.Pricing.Marketplace
	}
	return reverseMarketplace(in, snapshot)
}

func reverseMarketplace(in ReverseInput, snapshot MarketplaceSnapshot) (ReverseResult, error) {
	inputs := snapshot.Inputs
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	productResult := EvaluateMarketplace(snapshot, inputs, in.ProductFinalPrice)
	productDas, productCBS, productIBS := marketplaceTaxParts(productResult.GrossCents, in.Pricing)
	productTaxes := Cents(satAdd(satAdd(int64(productDas), int64(productCBS)), int64(productIBS)))
	productProfit := ApplyBP(marketplaceBase(productResult.GrossCents, in.Pricing), in.ProductMarginPercent)
	cost := Cents(satSub(satSub(satSub(int64(productResult.GrossCents), int64(productResult.FeesCents)), int64(productTaxes)), int64(productProfit)))
	if cost < 0 {
		return ReverseResult{}, errors.New(ReverseNegativeCostError)
	}

	result := EvaluateMarketplace(snapshot, inputs, in.CompetitorPrice)
	das, cbs, ibs := marketplaceTaxParts(result.GrossCents, in.Pricing)
	taxes := Cents(satAdd(satAdd(int64(das), int64(cbs)), int64(ibs)))
	profit := Cents(satSub(satSub(satSub(int64(result.GrossCents), int64(cost)), int64(result.FeesCents)), int64(taxes)))
	commission, fixedFee, freight := marketplaceFeeParts(result.Items)
	realMargin := BasisPoints(0)
	if result.GrossCents > 0 {
		realMargin = BasisPoints(MulDiv(int64(profit), BasisPointsScale, int64(result.GrossCents)))
	}
	fixedFeePercent := BasisPoints(0)
	if result.GrossCents > 0 {
		fixedFeePercent = BasisPoints(MulDiv(int64(fixedFee), BasisPointsScale, int64(result.GrossCents)))
	}
	return ReverseResult{
		ProductName:         in.ProductName,
		Regime:            in.Pricing.Regime,
		TaxesEnabled:      in.Pricing.TaxesEnabled,
		ProductionCost:    cost / Cents(quantity),
		Commission:        commission / Cents(quantity),
		FixedFee:          fixedFee / Cents(quantity),
		Freight:           freight / Cents(quantity),
		Das:               das / Cents(quantity),
		CBS:               cbs / Cents(quantity),
		IBS:               ibs / Cents(quantity),
		Taxes:             taxes / Cents(quantity),
		Profit:            profit / Cents(quantity),
		RealMarginPercent: realMargin,
		FinalPrice:        in.CompetitorPrice,
		FixedFeePercent:   fixedFeePercent,
		FixedFeeWarning:   fixedFeePercent > 3000,
		Loss:              profit <= 0,
	}, nil
}
