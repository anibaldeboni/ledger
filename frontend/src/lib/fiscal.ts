import type {
  ChannelSnapshot,
  FiscalProfile,
  FiscalRate,
  NCMReduction,
  PricingSnapshot,
  SalesChannel,
  TaxRegime,
} from "../../bindings/ledger/internal/domain/models";

// Strings geradas pelo bindings; mantidas como constantes locais para que os
// testes de cenário rodem no Node sem carregar o runtime do Wails.
const REGIME_MEI = "MEI" as TaxRegime;
const REGIME_SIMPLES = "SIMPLES" as TaxRegime;
const REGIME_NONE = "" as TaxRegime;
const NCM_STANDARD = "STANDARD" as NCMReduction;

export type FiscalMissing = "regime" | "das" | "hours" | "cbs" | "ibs" | "rate";

/** Campos que faltam no perfil global para ligar impostos com segurança. */
export function fiscalMissing(profile: FiscalProfile, rates: FiscalRate[]): FiscalMissing[] {
  const missing: FiscalMissing[] = [];
  if (!profile.regime) return ["regime"];

  if (profile.regime === REGIME_MEI) {
    if (profile.dasMonthlyMei <= 0) missing.push("das");
    if (profile.productiveHoursMonth <= 0) missing.push("hours");
    return missing;
  }

  if (profile.regime === REGIME_SIMPLES) {
    if (profile.hybridEnabled) {
      if (profile.cbsRate <= 0) missing.push("cbs");
      if (profile.ibsRate <= 0) missing.push("ibs");
      return missing;
    }
    if (!rates.some((rate) => rate.rate > 0)) missing.push("rate");
  }
  return missing;
}

export function fiscalReady(profile: FiscalProfile, rates: FiscalRate[]): boolean {
  return fiscalMissing(profile, rates).length === 0;
}

/** Campos que faltam no snapshot efetivo do orçamento. */
export function pricingMissing(pricing: PricingSnapshot): FiscalMissing[] {
  if (!pricing.taxesEnabled) return [];
  if (!pricing.regime) return ["regime"];

  if (pricing.regime === REGIME_MEI) {
    const missing: FiscalMissing[] = [];
    if (pricing.dasMonthlyMei <= 0) missing.push("das");
    if (pricing.productiveHoursMonth <= 0) missing.push("hours");
    return missing;
  }

  if (pricing.regime === REGIME_SIMPLES) {
    if (pricing.hybridEnabled) {
      const missing: FiscalMissing[] = [];
      if (pricing.cbsRate <= 0) missing.push("cbs");
      if (pricing.ibsRate <= 0) missing.push("ibs");
      return missing;
    }
    if (pricing.fiscalRate <= 0) return ["rate"];
  }
  return [];
}

export function directChannel(): ChannelSnapshot {
  return {
    id: 0,
    name: "Venda direta",
    commissionPercent: 0,
    fixedFee: 0,
    sellerFreight: 0,
    tiers: [],
  };
}

export function channelSnapshot(channel: SalesChannel | null): ChannelSnapshot {
  if (!channel) return directChannel();
  return {
    id: channel.id,
    name: channel.name,
    commissionPercent: channel.commissionPercent,
    fixedFee: channel.fixedFee,
    sellerFreight: channel.sellerFreight,
    tiers: (channel.tiers ?? []).map((tier) => ({ ...tier })),
  };
}

export function pricingWithChannel(
  pricing: PricingSnapshot,
  channel: SalesChannel | null,
): PricingSnapshot {
  return { ...pricing, channel: channelSnapshot(channel) };
}

export function pricingWithRate(
  pricing: PricingSnapshot,
  rate: FiscalRate | null,
): PricingSnapshot {
  return {
    ...pricing,
    fiscalRateId: rate?.id ?? 0,
    fiscalRateName: rate?.name ?? "",
    fiscalRate: rate?.rate ?? 0,
  };
}

/** O híbrido só está ativo quando impostos, Simples e a flag estão ligados. */
export function hybridActive(pricing: PricingSnapshot): boolean {
  return pricing.taxesEnabled && pricing.regime === REGIME_SIMPLES && pricing.hybridEnabled;
}

/** Snapshot inicial de um orçamento novo a partir do perfil global. */
export function defaultPricing(profile: FiscalProfile, rates: FiscalRate[]): PricingSnapshot {
  const usable = rates.filter((rate) => rate.rate > 0);
  const selected =
    usable.find((rate) => rate.id === profile.defaultFiscalRateId) ??
    usable[0] ??
    rates[0] ??
    null;

  return {
    taxesEnabled: fiscalReady(profile, rates),
    regime: profile.regime,
    fiscalRateId: selected?.id ?? 0,
    fiscalRateName: selected?.name ?? "",
    fiscalRate: selected?.rate ?? 0,
    dasMonthlyMei: profile.dasMonthlyMei,
    productiveHoursMonth: profile.productiveHoursMonth,
    hybridEnabled: profile.hybridEnabled,
    cbsRate: profile.cbsRate,
    ibsRate: profile.ibsRate,
    reducedDasRate: profile.reducedDasRate,
    inputCreditPercent: profile.inputCreditPercent,
    ncm: "",
    ncmReduction: NCM_STANDARD,
    failureRate: 0,
    channel: directChannel(),
  };
}

/** Herda os dados fiscais do perfil atual num snapshot sem regime (legado). */
export function pricingWithProfile(
  pricing: PricingSnapshot,
  profile: FiscalProfile,
  rates: FiscalRate[],
): PricingSnapshot {
  const base = defaultPricing(profile, rates);
  return {
    ...base,
    taxesEnabled: pricing.taxesEnabled,
    failureRate: pricing.failureRate,
    ncm: pricing.ncm,
    ncmReduction: pricing.ncmReduction,
    channel: pricing.channel,
    marketplace: pricing.marketplace,
  };
}

/** Snapshot de orçamentos antigos, sem impostos e sem canal. */
export function legacyPricing(): PricingSnapshot {
  return {
    taxesEnabled: false,
    regime: REGIME_NONE,
    fiscalRateId: 0,
    fiscalRateName: "",
    fiscalRate: 0,
    dasMonthlyMei: 0,
    productiveHoursMonth: 0,
    hybridEnabled: false,
    cbsRate: 0,
    ibsRate: 0,
    reducedDasRate: 0,
    inputCreditPercent: 0,
    ncm: "",
    ncmReduction: NCM_STANDARD,
    failureRate: 0,
    channel: directChannel(),
  };
}

/** Indica se o snapshot veio do perfil/orçamento e não é o zero do backend. */
export function hasPricingSnapshot(pricing: PricingSnapshot | null | undefined): boolean {
  if (!pricing) return false;
  if (pricing.marketplace) return true;
  const backendEmpty =
    !pricing.taxesEnabled &&
    !pricing.regime &&
    pricing.fiscalRateId === 0 &&
    !pricing.fiscalRateName &&
    pricing.fiscalRate === 0 &&
    pricing.dasMonthlyMei === 0 &&
    pricing.productiveHoursMonth === 0 &&
    !pricing.hybridEnabled &&
    pricing.cbsRate === 0 &&
    pricing.ibsRate === 0 &&
    pricing.reducedDasRate === 0 &&
    pricing.inputCreditPercent === 0 &&
    !pricing.ncm &&
    !pricing.ncmReduction &&
    pricing.failureRate === 0 &&
    pricing.channel.id === 0 &&
    !pricing.channel.name &&
    pricing.channel.commissionPercent === 0 &&
    pricing.channel.fixedFee === 0 &&
    pricing.channel.sellerFreight === 0 &&
    (pricing.channel.tiers?.length ?? 0) === 0;
  return !backendEmpty;
}
