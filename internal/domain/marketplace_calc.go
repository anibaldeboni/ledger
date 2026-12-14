package domain

import "strings"

func calculateDirect(prod productionResult, in CalcInput) ChannelCosts {
	result := calculateMarketplace(prod, in, MarketplaceSnapshot{
		MarketplaceName: "Venda direta",
		Inputs:          MarketplaceInputs{Quantity: 1},
	})
	result.ID = 0
	result.MarketplaceID = 0
	result.Name = "Venda direta"
	return result
}

func calculateMarketplace(prod productionResult, in CalcInput, snapshot MarketplaceSnapshot) ChannelCosts {
	inputs := snapshot.Inputs
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	var price Cents
	var result MarketplaceResult
	if in.FinalPrice > 0 {
		price = in.FinalPrice
		result = EvaluateMarketplace(snapshot, inputs, price)
		result.Warnings = MarketplaceDeadZones(snapshot, inputs)
	} else {
		var err error
		price, result, err = SolveMarketplacePrice(snapshot, inputs, prod.netMicro, in.MarginPercent, in.Pricing)
		if err != nil {
			return ChannelCosts{ID: marketplaceChannelID(snapshot), Name: marketplaceChannelName(snapshot), Error: err.Error()}
		}
	}

	commission, fixedFee, freight := marketplaceFeeParts(result.Items)
	das, cbs, ibs := marketplaceTaxParts(result.GrossCents, in.Pricing)
	taxes := Cents(satAdd(satAdd(int64(das), int64(cbs)), int64(ibs)))
	totalCost := Cents(satMul(int64(prod.netProductionCost), int64(quantity)))
	profit := Cents(satSub(satSub(satSub(int64(result.GrossCents), int64(totalCost)), int64(result.FeesCents)), int64(taxes)))

	margin := in.MarginPercent
	base := marketplaceBase(result.GrossCents, in.Pricing)
	if in.FinalPrice > 0 && base > 0 {
		margin = BasisPoints(MulDiv(int64(profit), BasisPointsScale, int64(base)))
	}
	realMargin := BasisPoints(0)
	if result.GrossCents > 0 {
		realMargin = BasisPoints(MulDiv(int64(profit), BasisPointsScale, int64(result.GrossCents)))
	}
	fixedFeePercent := BasisPoints(0)
	if result.GrossCents > 0 {
		fixedFeePercent = BasisPoints(MulDiv(int64(fixedFee), BasisPointsScale, int64(result.GrossCents)))
	}

	return ChannelCosts{
		ID:                marketplaceChannelID(snapshot),
		MarketplaceID:     snapshot.MarketplaceID,
		Name:              marketplaceChannelName(snapshot),
		Commission:        commission,
		FixedFee:          fixedFee,
		Freight:           freight,
		Das:               das,
		CBS:               cbs,
		IBS:               ibs,
		Taxes:             taxes,
		Profit:            profit,
		FinalPrice:        price,
		MarginPercent:     margin,
		RealMarginPercent: realMargin,
		FixedFeePercent:   fixedFeePercent,
		FixedFeeWarning:   fixedFeePercent > 3000,
		FeeItems:          result.Items,
		Warnings:          result.Warnings,
	}
}

func marketplaceChannelID(snapshot MarketplaceSnapshot) int64 {
	if snapshot.MarketplaceID != 0 {
		return snapshot.MarketplaceID
	}
	return -1
}

func marketplaceChannelName(snapshot MarketplaceSnapshot) string {
	if strings.TrimSpace(snapshot.MarketplaceName) != "" {
		return snapshot.MarketplaceName
	}
	return "Marketplace"
}

func marketplaceFeeParts(items []ItemTarifa) (commission, fixedFee, freight Cents) {
	for _, item := range items {
		switch {
		case strings.Contains(item.Group, "commission"):
			commission += item.AmountCents
		case strings.Contains(item.Group, "shipping") || item.Kind == "shipping":
			freight += item.AmountCents
		default:
			fixedFee += item.AmountCents
		}
	}
	return commission, fixedFee, freight
}

func marketplaceTaxParts(gross Cents, pricing PricingSnapshot) (das, cbs, ibs Cents) {
	if !pricing.TaxesEnabled {
		return 0, 0, 0
	}
	switch pricing.Regime {
	case RegimeSimples:
		if pricing.HybridEnabled {
			cRate, iRate := pricing.EffectiveCBIRates()
			base := Cents(MulDiv(int64(gross), BasisPointsScale, satAdd(satAdd(BasisPointsScale, int64(cRate)), int64(iRate))))
			return ApplyBP(base, pricing.ReducedDasRate), ApplyBP(base, cRate), ApplyBP(base, iRate)
		}
		return ApplyBP(gross, pricing.FiscalRate), 0, 0
	default:
		return 0, 0, 0
	}
}

func marketplaceTaxes(gross Cents, pricing PricingSnapshot) Cents {
	das, cbs, ibs := marketplaceTaxParts(gross, pricing)
	return das + cbs + ibs
}

func marketplaceBase(gross Cents, pricing PricingSnapshot) Cents {
	if gross <= 0 {
		return 0
	}
	if pricing.TaxesEnabled && pricing.Regime == RegimeSimples && pricing.HybridEnabled {
		cRate, iRate := pricing.EffectiveCBIRates()
		return Cents(MulDiv(int64(gross), BasisPointsScale, satAdd(satAdd(BasisPointsScale, int64(cRate)), int64(iRate))))
	}
	return gross
}
