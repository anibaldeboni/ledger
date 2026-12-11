import assert from "node:assert/strict";
import type {
  FiscalProfile,
  FiscalRate,
  NCMReduction,
  PricingSnapshot,
  SalesChannel,
  TaxRegime,
} from "../../bindings/ledger/internal/domain/models";

const MEI = "MEI" as TaxRegime;
const SIMPLES = "SIMPLES" as TaxRegime;
const NO_REGIME = "" as TaxRegime;
const NCM_STANDARD = "STANDARD" as NCMReduction;
import {
  channelSnapshot,
  defaultPricing,
  fiscalMissing,
  fiscalReady,
  hasPricingSnapshot,
  hybridActive,
  legacyPricing,
  pricingMissing,
  pricingWithChannel,
  pricingWithProfile,
  pricingWithRate,
} from "../../src/lib/fiscal.ts";

const rates: FiscalRate[] = [
  { id: 1, name: "Anexo I — Comércio", rate: 0.04 },
  { id: 2, name: "Anexo II — Indústria", rate: 0.045 },
  { id: 3, name: "Anexo III — Serviço", rate: 0.06 },
];

function profile(overrides: Partial<FiscalProfile> = {}): FiscalProfile {
  return {
    regime: SIMPLES,
    dasMonthlyMei: 0,
    productiveHoursMonth: 0,
    hybridEnabled: false,
    cbsRate: 0,
    ibsRate: 0,
    reducedDasRate: 0,
    inputCreditPercent: 0,
    defaultFiscalRateId: 2,
    ...overrides,
  };
}

const shopee: SalesChannel = {
  id: 10,
  name: "Shopee",
  commissionPercent: 0.14,
  fixedFee: 4,
  sellerFreight: 0,
  tiers: [{ threshold: 79, fixedFee: 0, sellerFreight: 20 }],
};

// --- Perfil global -------------------------------------------------------------

assert.deepEqual(fiscalMissing(profile({ regime: NO_REGIME }), rates), ["regime"]);
assert.deepEqual(
  fiscalMissing(profile({ regime: MEI }), rates),
  ["das", "hours"],
  "MEI exige DAS e horas produtivas",
);
assert.deepEqual(
  fiscalMissing(profile({ regime: MEI, dasMonthlyMei: 76, productiveHoursMonth: 160 }), rates),
  [],
  "MEI completo",
);
assert.deepEqual(
  fiscalMissing(profile(), []),
  ["rate"],
  "Simples tradicional exige ao menos uma alíquota",
);
assert.deepEqual(
  fiscalMissing(profile({ hybridEnabled: true }), rates),
  ["cbs", "ibs"],
  "híbrido exige CBS e IBS",
);
assert.deepEqual(
  fiscalMissing(profile({ hybridEnabled: true, cbsRate: 0.09, ibsRate: 0.05 }), []),
  [],
  "híbrido completo não exige alíquota do DAS",
);
assert.equal(fiscalReady(profile({ regime: MEI, dasMonthlyMei: 76, productiveHoursMonth: 160 }), rates), true);
assert.equal(fiscalReady(profile(), []), false);

// --- Snapshot efetivo ----------------------------------------------------------

const complete = defaultPricing(
  profile({ regime: MEI, dasMonthlyMei: 76, productiveHoursMonth: 160 }),
  rates,
);
assert.equal(complete.taxesEnabled, true, "perfil completo liga impostos por padrão");
assert.equal(complete.regime, MEI);
assert.equal(complete.channel.id, 0, "orçamento novo começa na venda direta");
assert.equal(complete.channel.name, "Venda direta");
assert.equal(complete.ncmReduction, NCM_STANDARD);
assert.equal(complete.failureRate, 0, "taxa de falha padrão 0%");
assert.deepEqual(pricingMissing(complete), []);

const simplesDefault = defaultPricing(profile(), rates);
assert.equal(simplesDefault.taxesEnabled, true);
assert.equal(simplesDefault.fiscalRateId, 2, "usa a alíquota padrão do perfil");
assert.equal(simplesDefault.fiscalRate, 0.045);

const noDefault = defaultPricing(profile({ defaultFiscalRateId: 999 }), rates);
assert.equal(noDefault.fiscalRateId, 1, "sem padrão válido, usa a primeira alíquota utilizável");

const emptyProfile = defaultPricing(profile({ regime: NO_REGIME }), rates);
assert.equal(emptyProfile.taxesEnabled, false, "perfil incompleto não liga impostos");
assert.deepEqual(pricingMissing(emptyProfile), [], "impostos desligados não exigem configuração");

const meiWithoutDas = { ...complete, taxesEnabled: true, dasMonthlyMei: 0 };
assert.deepEqual(pricingMissing(meiWithoutDas), ["das"]);

const simplesWithoutRate = { ...complete, regime: SIMPLES, fiscalRate: 0 };
assert.deepEqual(pricingMissing(simplesWithoutRate), ["rate"]);

const hybridWithoutCbs = {
  ...complete,
  regime: SIMPLES,
  hybridEnabled: true,
  cbsRate: 0,
  ibsRate: 0.05,
};
assert.deepEqual(pricingMissing(hybridWithoutCbs), ["cbs"]);

// --- Canal e alíquota ----------------------------------------------------------

const withShopee = pricingWithChannel(complete, shopee);
assert.equal(withShopee.channel.id, 10);
assert.equal(withShopee.channel.name, "Shopee");
assert.equal(withShopee.channel.tiers?.[0].threshold, 79);
shopee.tiers![0].threshold = 100;
assert.equal(withShopee.channel.tiers?.[0].threshold, 79, "snapshot não compartilha a faixa mutável");

const withRate = pricingWithRate(withShopee, rates[2]);
assert.equal(withRate.fiscalRateId, 3);
assert.equal(withRate.fiscalRateName, "Anexo III — Serviço");
assert.equal(withRate.fiscalRate, 0.06);

const direct = channelSnapshot(null);
assert.equal(direct.id, 0);
assert.deepEqual(direct.tiers, []);
assert.equal(channelSnapshot(shopee).id, 10);

const legacy = legacyPricing();
assert.equal(legacy.taxesEnabled, false);
assert.equal(legacy.regime, NO_REGIME);
assert.equal(legacy.channel.id, 0);
assert.equal(legacy.failureRate, 0);
assert.equal(hasPricingSnapshot(legacy), true, "snapshot sintetizado é válido");

// O zero devolvido pelo backend para orçamentos antigos não é um snapshot.
const backendLegacy: PricingSnapshot = {
  taxesEnabled: false,
  regime: NO_REGIME,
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
  ncmReduction: "" as NCMReduction,
  failureRate: 0,
  channel: {
    id: 0,
    name: "",
    commissionPercent: 0,
    fixedFee: 0,
    sellerFreight: 0,
    tiers: null,
  },
};
assert.equal(hasPricingSnapshot(backendLegacy), false, "zero do backend continua vazio");

// Um orçamento taxes-off + venda direta com falha/frete/NCM precisa manter o snapshot.
const taxesOffDirectFailure: PricingSnapshot = {
  ...backendLegacy,
  ncmReduction: NCM_STANDARD,
  failureRate: 0.05,
  channel: {
    id: 0,
    name: "Venda direta",
    commissionPercent: 0,
    fixedFee: 0,
    sellerFreight: 0,
    tiers: [],
  },
};
assert.equal(hasPricingSnapshot(taxesOffDirectFailure), true, "falha/frete/NCM mantêm o snapshot taxes-off");

assert.equal(hasPricingSnapshot(complete), true);
assert.equal(hasPricingSnapshot(null), false);

// --- Orçamento legado herda o perfil atual -------------------------------------

const meiProfile = profile({ regime: MEI, dasMonthlyMei: 76, productiveHoursMonth: 160 });
const perQuoteLegacy: PricingSnapshot = {
  ...legacyPricing(),
  failureRate: 0.05,
  ncm: "3926.90.90",
  ncmReduction: NCM_STANDARD,
};
const inherited = pricingWithProfile(perQuoteLegacy, meiProfile, rates);
assert.equal(inherited.regime, MEI, "legado herda o regime do perfil");
assert.equal(inherited.dasMonthlyMei, 76);
assert.equal(inherited.productiveHoursMonth, 160);
assert.equal(inherited.taxesEnabled, false, "herança não liga impostos sozinha");
assert.equal(inherited.failureRate, 0.05, "falha do orçamento é preservada");
assert.equal(inherited.ncm, "3926.90.90");
assert.equal(inherited.ncmReduction, NCM_STANDARD);
assert.equal(inherited.channel.id, 0);
assert.deepEqual(
  pricingMissing({ ...inherited, taxesEnabled: true }),
  [],
  "legado com perfil completo não pede configuração",
);

// Híbrido só conta quando impostos + Simples + flag estão ativos.
assert.equal(hybridActive({ ...backendLegacy, taxesEnabled: false, regime: SIMPLES, hybridEnabled: true }), false);
assert.equal(hybridActive({ ...backendLegacy, taxesEnabled: true, regime: MEI, hybridEnabled: true }), false);
assert.equal(hybridActive({ ...backendLegacy, taxesEnabled: true, regime: SIMPLES, hybridEnabled: true }), true);

// Garante que o helper não muta o snapshot original.
const original: PricingSnapshot = { ...complete };
pricingWithChannel(original, shopee);
pricingWithRate(original, rates[0]);
assert.equal(original.fiscalRateId, complete.fiscalRateId);
assert.equal(original.channel.id, 0);
