package domain

import (
	"cmp"
	"fmt"
	"slices"
	"strings"
)

const MarketplaceNoPriceError = "Não foi possível encontrar um preço que atenda à margem desejada com as regras deste marketplace."

// ChargeableWeightG returns max(real, cubed) in grams. Cubed weight uses
// height × width × length (mm³) / 6000, the documented 6000 cm³/kg rule.
func ChargeableWeightG(in MarketplaceInputs) int64 {
	real := max(in.WeightG, 0)
	var cubed int64
	if in.HeightMM > 0 && in.WidthMM > 0 && in.LengthMM > 0 {
		cubed = satMul(satMul(in.HeightMM, in.WidthMM), in.LengthMM) / 6000
	}
	if cubed > real {
		return cubed
	}
	return real
}

type selectedRule struct {
	rule MarketplaceRule
}

// EvaluateMarketplace applies the snapshot rules to one unit price and order
// quantity. It never inspects a marketplace name.
func EvaluateMarketplace(snapshot MarketplaceSnapshot, inputs MarketplaceInputs, unitPrice Cents) MarketplaceResult {
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	gross := Cents(satMul(int64(unitPrice), int64(quantity)))
	if inputs.SaleStatus == "cancelled" || inputs.SaleStatus == "returned" {
		return MarketplaceResult{GrossCents: gross, NetCents: gross, Items: []ItemTarifa{}}
	}

	selected := selectMarketplaceRules(snapshot, inputs, unitPrice, gross)
	type groupState struct {
		rule   MarketplaceRule
		amount Cents
		base   Cents
	}
	groups := make(map[string]*groupState, len(selected))
	for _, item := range selected {
		rule := item.rule
		if rule.Calc == "fee_cap" || rule.Calc == "fee_percent" {
			continue
		}
		amount := marketplaceRuleAmount(rule, snapshot, inputs, unitPrice, gross)
		groups[rule.GroupKey] = &groupState{rule: rule, amount: amount, base: amount}
	}

	var items []ItemTarifa
	for _, item := range selected {
		rule := item.rule
		if rule.Calc != "fee_cap" && rule.Calc != "fee_percent" {
			continue
		}
		target := groups[rule.TargetGroup]
		if target == nil {
			continue
		}
		switch rule.Calc {
		case "fee_cap":
			capAmount := marketplaceCapAmount(rule, unitPrice, gross, quantity)
			if capAmount < target.amount {
				delta := satSub(int64(capAmount), int64(target.amount))
				target.amount = capAmount
				items = append(items, ItemTarifa{
					RuleID:      rule.ID,
					Group:       rule.GroupKey,
					Label:       rule.Label,
					Kind:        "fee_cap",
					BaseCents:   target.base,
					RateBP:      rule.CapBP,
					AmountCents: Cents(delta),
					Detail:      fmt.Sprintf("teto de %s%%", percentLabel(rule.CapBP)),
				})
			}
		case "fee_percent":
			adjustment := ApplyBP(target.amount, rule.RateBP)
			if adjustment != 0 {
				target.amount = Cents(satAdd(int64(target.amount), int64(adjustment)))
				items = append(items, ItemTarifa{
					RuleID:      rule.ID,
					Group:       rule.GroupKey,
					Label:       rule.Label,
					Kind:        "fee_percent",
					BaseCents:   target.base,
					RateBP:      rule.RateBP,
					AmountCents: adjustment,
					Detail:      fmt.Sprintf("%s%% sobre %s", percentLabel(rule.RateBP), target.base),
				})
			}
		}
	}

	for _, item := range selected {
		rule := item.rule
		if rule.Calc == "fee_cap" || rule.Calc == "fee_percent" {
			continue
		}
		state := groups[rule.GroupKey]
		if state == nil {
			continue
		}
		items = append(items, ItemTarifa{
			RuleID:      rule.ID,
			Group:       rule.GroupKey,
			Label:       rule.Label,
			Kind:        rule.Kind,
			BaseCents:   state.base,
			RateBP:      rule.RateBP,
			AmountCents: state.base,
			Detail:      marketplaceRuleDetail(rule, snapshot, inputs, unitPrice, gross),
		})
	}

	slices.SortStableFunc(items, func(a, b ItemTarifa) int {
		return cmp.Or(cmp.Compare(a.Group, b.Group), cmp.Compare(a.RuleID, b.RuleID))
	})

	var fees Cents
	for _, item := range items {
		fees = Cents(satAdd(int64(fees), int64(item.AmountCents)))
	}
	return MarketplaceResult{
		GrossCents: gross,
		FeesCents:  fees,
		NetCents:   Cents(satSub(int64(gross), int64(fees))),
		Items:      items,
	}
}

func selectMarketplaceRules(snapshot MarketplaceSnapshot, inputs MarketplaceInputs, unitPrice, gross Cents) []selectedRule {
	chargeable := ChargeableWeightG(inputs)
	best := make(map[string]MarketplaceRule)
	for _, rule := range snapshot.Rules {
		if !rule.Enabled || !marketplaceRuleMatches(rule, inputs, unitPrice, gross, chargeable) {
			continue
		}
		current, ok := best[rule.GroupKey]
		if !ok || rule.Priority > current.Priority || (rule.Priority == current.Priority && rule.ID < current.ID) {
			best[rule.GroupKey] = rule
		}
	}
	out := make([]selectedRule, 0, len(best))
	for _, rule := range best {
		out = append(out, selectedRule{rule: rule})
	}
	slices.SortStableFunc(out, func(a, b selectedRule) int {
		return cmp.Or(
			cmp.Compare(b.rule.Priority, a.rule.Priority),
			cmp.Compare(a.rule.GroupKey, b.rule.GroupKey),
			cmp.Compare(a.rule.ID, b.rule.ID),
		)
	})
	return out
}

func marketplaceRuleMatches(rule MarketplaceRule, inputs MarketplaceInputs, unitPrice, gross Cents, chargeableG int64) bool {
	if !matchString(rule.ListingType, inputs.ListingType) ||
		!matchString(rule.Category, inputs.Category) ||
		!matchString(rule.Exposure, inputs.Exposure) ||
		!matchString(rule.ShippingMode, inputs.ShippingMode) ||
		!matchString(rule.Reputation, inputs.Reputation) ||
		!matchString(rule.AccountType, inputs.AccountType) ||
		!matchString(rule.SaleStatus, inputs.SaleStatus) {
		return false
	}
	if rule.MinOrders90d > 0 && inputs.OrdersLast90d < rule.MinOrders90d {
		return false
	}
	if rule.CampaignOnly && !inputs.CampaignActive {
		return false
	}
	if rule.FreightOnly && !inputs.FreightEligible {
		return false
	}
	if rule.PriceMinCents > 0 && unitPrice < rule.PriceMinCents {
		return false
	}
	if rule.PriceMaxCents > 0 && unitPrice > rule.PriceMaxCents {
		return false
	}
	if rule.OrderMinCents > 0 && gross < rule.OrderMinCents {
		return false
	}
	if rule.OrderMaxCents > 0 && gross > rule.OrderMaxCents {
		return false
	}
	if rule.WeightMinG > 0 && chargeableG < rule.WeightMinG {
		return false
	}
	if rule.WeightMaxG > 0 && chargeableG > rule.WeightMaxG {
		return false
	}
	return true
}

func matchString(want, got string) bool {
	if want == "" || want == "*" {
		return true
	}
	return strings.EqualFold(want, got)
}

func marketplaceRuleAmount(rule MarketplaceRule, snapshot MarketplaceSnapshot, inputs MarketplaceInputs, unitPrice, gross Cents) Cents {
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	switch rule.Calc {
	case "percent", "percent_of_price":
		return ApplyBP(gross, rule.RateBP)
	case "fixed_per_unit":
		return Cents(satMul(int64(rule.AmountCents), int64(quantity)))
	case "fixed_per_order":
		return rule.AmountCents
	case "weight_table":
		row := selectWeightRow(snapshot, rule, inputs, ChargeableWeightG(inputs), unitPrice)
		if row == nil {
			return 0
		}
		if rule.PerUnit {
			return Cents(satMul(int64(row.AmountCents), int64(quantity)))
		}
		return row.AmountCents
	case "input_amount":
		if rule.PerUnit {
			return Cents(satMul(int64(inputs.FreightTableCents), int64(quantity)))
		}
		return inputs.FreightTableCents
	default:
		return 0
	}
}

func marketplaceCapAmount(rule MarketplaceRule, unitPrice, gross Cents, quantity int) Cents {
	if quantity <= 0 {
		quantity = 1
	}
	if rule.CapBase == "order" {
		return ApplyBP(gross, rule.CapBP)
	}
	return Cents(satMul(int64(ApplyBP(unitPrice, rule.CapBP)), int64(quantity)))
}

func selectWeightRow(snapshot MarketplaceSnapshot, rule MarketplaceRule, inputs MarketplaceInputs, chargeableG int64, unitPrice Cents) *MarketplaceWeightRow {
	for i := range snapshot.WeightTables {
		table := &snapshot.WeightTables[i]
		if table.ID != rule.WeightTableID {
			continue
		}
		var best *MarketplaceWeightRow
		for j := range table.Rows {
			row := &table.Rows[j]
			if row.WeightMinG > 0 && chargeableG < row.WeightMinG {
				continue
			}
			if row.WeightMaxG > 0 && chargeableG > row.WeightMaxG {
				continue
			}
			if row.PriceMinCents > 0 && unitPrice < row.PriceMinCents {
				continue
			}
			if row.PriceMaxCents > 0 && unitPrice > row.PriceMaxCents {
				continue
			}
			if row.Reputation != "" && !strings.EqualFold(row.Reputation, inputs.Reputation) {
				continue
			}
			if best == nil || row.Priority > best.Priority || (row.Priority == best.Priority && row.ID < best.ID) {
				best = row
			}
		}
		return best
	}
	return nil
}

func marketplaceRuleDetail(rule MarketplaceRule, snapshot MarketplaceSnapshot, inputs MarketplaceInputs, unitPrice, gross Cents) string {
	switch rule.Calc {
	case "percent", "percent_of_price":
		return fmt.Sprintf("%s%% de %s", percentLabel(rule.RateBP), gross)
	case "fixed_per_unit":
		return fmt.Sprintf("%s por unidade", rule.AmountCents)
	case "fixed_per_order":
		return fmt.Sprintf("%s por pedido", rule.AmountCents)
	case "weight_table":
		row := selectWeightRow(snapshot, rule, inputs, ChargeableWeightG(inputs), unitPrice)
		if row == nil {
			return "tabela de peso"
		}
		return fmt.Sprintf("tabela de peso (%s tarifável)", Cents(row.AmountCents))
	case "input_amount":
		return fmt.Sprintf("frete informado: %s", inputs.FreightTableCents)
	default:
		return ""
	}
}

func percentLabel(bp BasisPoints) string {
	return fmt.Sprintf("%.2f", float64(bp)/float64(BasisPointsPerPercent))
}

// marketplaceAffine returns the total fee as A×unitPrice + B in cents for the
// selected rules at a sample price. Caps and percent adjustments are folded
// into the target group so the reverse solver can use a closed form.
func marketplaceAffine(snapshot MarketplaceSnapshot, inputs MarketplaceInputs, unitPrice Cents) (aBP int64, bCents Cents) {
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	gross := Cents(satMul(int64(unitPrice), int64(quantity)))
	selected := selectMarketplaceRules(snapshot, inputs, unitPrice, gross)
	type state struct {
		a int64
		b Cents
	}
	groups := make(map[string]*state, len(selected))
	for _, item := range selected {
		rule := item.rule
		if rule.Calc == "fee_cap" || rule.Calc == "fee_percent" {
			continue
		}
		state := &state{}
		switch rule.Calc {
		case "percent", "percent_of_price":
			state.a = int64(rule.RateBP)
		case "fixed_per_unit":
			state.b = Cents(satMul(int64(rule.AmountCents), int64(quantity)))
		case "fixed_per_order":
			state.b = rule.AmountCents
		case "weight_table":
			row := selectWeightRow(snapshot, rule, inputs, ChargeableWeightG(inputs), unitPrice)
			if row != nil {
				if rule.PerUnit {
					state.b = Cents(satMul(int64(row.AmountCents), int64(quantity)))
				} else {
					state.b = row.AmountCents
				}
			}
		case "input_amount":
			if rule.PerUnit {
				state.b = Cents(satMul(int64(inputs.FreightTableCents), int64(quantity)))
			} else {
				state.b = inputs.FreightTableCents
			}
		}
		groups[rule.GroupKey] = state
	}

	for _, item := range selected {
		rule := item.rule
		target := groups[rule.TargetGroup]
		if target == nil {
			continue
		}
		switch rule.Calc {
		case "fee_cap":
			targetAmount := Cents(satAdd(mulDivAll(BasisPointsScale, int64(unitPrice), int64(quantity), target.a), int64(target.b)))
			capAmount := marketplaceCapAmount(rule, unitPrice, gross, quantity)
			if capAmount < targetAmount {
				target.a = satMul(int64(rule.CapBP), int64(quantity))
				target.b = 0
			}
		case "fee_percent":
			factor := satAdd(BasisPointsScale, int64(rule.RateBP))
			target.a = MulDiv(target.a, factor, BasisPointsScale)
			target.b = ApplyBP(target.b, BasisPoints(satAdd(int64(rule.RateBP), BasisPointsScale)))
		}
	}

	for _, state := range groups {
		aBP = satAdd(aBP, state.a)
		bCents = Cents(satAdd(int64(bCents), int64(state.b)))
	}
	return aBP, bCents
}

// SolveMarketplacePrice finds the smallest unit price whose marketplace fees
// and taxes meet the desired margin. The caller supplies the exact production
// cost in the same micro-cent scale used by Calculate.
func SolveMarketplacePrice(snapshot MarketplaceSnapshot, inputs MarketplaceInputs, netMicro int64, margin BasisPoints, pricing PricingSnapshot) (Cents, MarketplaceResult, error) {
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	breakpoints := marketplaceBreakpoints(snapshot, inputs)
	totalCostMicro := satMul(netMicro, int64(quantity))
	var best Cents
	var bestResult MarketplaceResult
	for i := 0; i+1 < len(breakpoints); i++ {
		lo, hi := breakpoints[i], breakpoints[i+1]
		if hi <= lo {
			continue
		}
		sample := lo + (hi-lo)/2
		if sample <= 0 {
			sample = 1
		}
		a, b := marketplaceAffine(snapshot, inputs, sample)
		price, ok := solveAffinePrice(totalCostMicro, a, b, pricing, margin)
		if !ok || price <= 0 {
			continue
		}
		if price < lo {
			price = lo
		}
		if price <= 0 {
			continue
		}
		for _, candidate := range []Cents{price, Cents(satAdd(int64(price), 1))} {
			if candidate < lo || candidate >= hi {
				continue
			}
			result := EvaluateMarketplace(snapshot, inputs, candidate)
			if marketplaceMargin(result, candidate, totalCostMicro, pricing) >= int64(margin)-1 {
				if best == 0 || candidate < best {
					best = candidate
					bestResult = result
				}
				break
			}
		}
	}
	if best == 0 {
		return 0, MarketplaceResult{}, fmt.Errorf(MarketplaceNoPriceError)
	}
	bestResult.Warnings = MarketplaceDeadZones(snapshot, inputs)
	return best, bestResult, nil
}

func solveAffinePrice(netMicro int64, aBP int64, bCents Cents, pricing PricingSnapshot, margin BasisPoints) (Cents, bool) {
	nMicro := satAdd(netMicro, satMul(int64(bCents), moneyScale))
	marginBP := int64(margin)
	denominator := satSub(satSub(BasisPointsScale, marginBP), aBP)
	if pricing.TaxesEnabled {
		switch pricing.Regime {
		case RegimeSimples:
			if pricing.HybridEnabled {
				cRate, iRate := pricing.EffectiveCBIRates()
				rateSum := satAdd(satAdd(satAdd(marginBP, int64(pricing.ReducedDasRate)), int64(cRate)), int64(iRate))
				fraction := mulDivAll(satAdd(satAdd(BasisPointsScale, int64(cRate)), int64(iRate)), rateSum, BasisPointsScale)
				denominator = satSub(satSub(BasisPointsScale, aBP), fraction)
			} else {
				denominator = satSub(satSub(satSub(BasisPointsScale, marginBP), aBP), int64(pricing.FiscalRate))
			}
		}
	}
	if denominator <= 0 || nMicro <= 0 {
		return 0, false
	}
	price := Cents(mulDivAll(satMul(denominator, moneyScale), nMicro, BasisPointsScale))
	return price, price > 0
}

func marketplaceMargin(result MarketplaceResult, unitPrice Cents, totalCostMicro int64, pricing PricingSnapshot) int64 {
	if unitPrice <= 0 {
		return 0
	}
	gross := result.GrossCents
	if gross <= 0 {
		gross = unitPrice
	}
	taxes := marketplaceTaxes(gross, pricing)
	profitMicro := satSub(satSub(satSub(satMul(int64(gross), moneyScale), totalCostMicro), satMul(int64(result.FeesCents), moneyScale)), satMul(int64(taxes), moneyScale))
	base := int64(gross)
	if pricing.TaxesEnabled && pricing.Regime == RegimeSimples && pricing.HybridEnabled {
		cRate, iRate := pricing.EffectiveCBIRates()
		base = MulDiv(int64(gross), BasisPointsScale, satAdd(satAdd(BasisPointsScale, int64(cRate)), int64(iRate)))
	}
	if base <= 0 {
		return 0
	}
	return mulDivAll(satMul(base, moneyScale), profitMicro, BasisPointsScale)
}

// MarketplaceDeadZones compares the net repasse immediately before and after
// each tariff breakpoint and reports steps where a higher price pays less.
func MarketplaceDeadZones(snapshot MarketplaceSnapshot, inputs MarketplaceInputs) []MarketplaceWarning {
	breakpoints := marketplaceBreakpoints(snapshot, inputs)
	var warnings []MarketplaceWarning
	for i := 1; i < len(breakpoints); i++ {
		at := breakpoints[i]
		if at <= 1 {
			continue
		}
		before := EvaluateMarketplace(snapshot, inputs, at-1).NetCents
		after := EvaluateMarketplace(snapshot, inputs, at).NetCents
		if after >= before {
			continue
		}
		recover := firstRecoveryPrice(snapshot, inputs, at, before, breakpoints)
		warnings = append(warnings, MarketplaceWarning{
			Code:           "dead_zone",
			AtCents:        at,
			BeforeCents:    before,
			AfterCents:     after,
			RecoverAtCents: recover,
			Message:        fmt.Sprintf("Degrau tarifário em %s: o repasse cai de %s para %s.", at, before, after),
		})
	}
	return warnings
}

func firstRecoveryPrice(snapshot MarketplaceSnapshot, inputs MarketplaceInputs, from, before Cents, breakpoints []Cents) Cents {
	for i := 0; i+1 < len(breakpoints); i++ {
		lo, hi := breakpoints[i], breakpoints[i+1]
		if hi <= from {
			continue
		}
		if lo < from {
			lo = from
		}
		if lo >= hi {
			continue
		}
		if EvaluateMarketplace(snapshot, inputs, hi-1).NetCents < before {
			continue
		}
		left, right := lo, hi-1
		for left < right {
			mid := left + (right-left)/2
			if EvaluateMarketplace(snapshot, inputs, mid).NetCents >= before {
				right = mid
			} else {
				left = mid + 1
			}
		}
		return left
	}
	return 0
}

func marketplaceBreakpoints(snapshot MarketplaceSnapshot, inputs MarketplaceInputs) []Cents {
	quantity := inputs.Quantity
	if quantity <= 0 {
		quantity = 1
	}
	seen := map[Cents]bool{0: true}
	add := func(price Cents) {
		if price < 0 {
			price = 0
		}
		seen[price] = true
	}
	for _, rule := range snapshot.Rules {
		if !rule.Enabled {
			continue
		}
		add(rule.PriceMinCents)
		if rule.PriceMaxCents > 0 {
			add(rule.PriceMaxCents)
			add(Cents(satAdd(int64(rule.PriceMaxCents), 1)))
		}
		if rule.OrderMinCents > 0 {
			add(Cents(CeilDiv(int64(rule.OrderMinCents), int64(quantity))))
		}
		if rule.OrderMaxCents > 0 {
			add(Cents(satAdd(int64(rule.OrderMaxCents)/int64(quantity), 1)))
		}
	}
	for _, table := range snapshot.WeightTables {
		for _, row := range table.Rows {
			add(row.PriceMinCents)
			if row.PriceMaxCents > 0 {
				add(row.PriceMaxCents)
				add(Cents(satAdd(int64(row.PriceMaxCents), 1)))
			}
		}
	}
	add(1_000_000_00)
	prices := make([]Cents, 0, len(seen))
	for price := range seen {
		prices = append(prices, price)
	}
	slices.Sort(prices)
	return prices
}
