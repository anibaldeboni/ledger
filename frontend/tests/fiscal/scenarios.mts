import assert from "node:assert/strict";
import type {
  FiscalProfile,
  FiscalRate,
  NCMReduction,
  PricingSnapshot,
  TaxRegime,
} from "../../bindings/ledger/internal/domain/models";

const MEI = "MEI" as TaxRegime;
const SIMPLES = "SIMPLES" as TaxRegime;
const NO_REGIME = "" as TaxRegime;
const NCM_STANDARD = "STANDARD" as NCMReduction;
import {
  defaultPricing,
  emptyPricing,
  fiscalMissing,
  fiscalReady,
  hasPricingSnapshot,
  hybridActive,
  pricingMissing,
  pricingWithProfile,
  pricingWithRate,
} from "../../src/lib/fiscal.ts";

const rates: FiscalRate[] = [
  { id: 1, name: "Anexo I — Comércio", rate: 400 },
  { id: 2, name: "Anexo II — Indústria", rate: 450 },
  { id: 3, name: "Anexo III — Serviço", rate: 600 },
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

// --- Perfil global -------------------------------------------------------------

assert.deepEqual(fiscalMissing(profile({ regime: NO_REGIME }), rates), ["regime"]);
assert.deepEqual(
  fiscalMissing(profile({ regime: MEI }), rates),
  ["das", "hours"],
  "MEI exige DAS e horas produtivas",
);
assert.deepEqual(
  fiscalMissing(profile({ regime: MEI, dasMonthlyMei: 7600, productiveHoursMonth: 160 }), rates),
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
  fiscalMissing(profile({ hybridEnabled: true, cbsRate: 900, ibsRate: 500 }), []),
  [],
  "híbrido completo não exige alíquota do DAS",
);
assert.equal(fiscalReady(profile({ regime: MEI, dasMonthlyMei: 7600, productiveHoursMonth: 160 }), rates), true);
assert.equal(fiscalReady(profile(), []), false);

// --- Snapshot efetivo ----------------------------------------------------------

const complete = defaultPricing(
  profile({ regime: MEI, dasMonthlyMei: 7600, productiveHoursMonth: 160 }),
  rates,
);
assert.equal(complete.taxesEnabled, true, "perfil completo liga impostos por padrão");
assert.equal(complete.regime, MEI);
assert.equal(complete.ncmReduction, NCM_STANDARD);
assert.equal(complete.failureRate, 0, "taxa de falha padrão 0%");
assert.deepEqual(pricingMissing(complete), []);

const simplesDefault = defaultPricing(profile(), rates);
assert.equal(simplesDefault.taxesEnabled, true);
assert.equal(simplesDefault.fiscalRateId, 2, "usa a alíquota padrão do perfil");
assert.equal(simplesDefault.fiscalRate, 450);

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
  ibsRate: 500,
};
assert.deepEqual(pricingMissing(hybridWithoutCbs), ["cbs"]);

// --- Alíquota ----------------------------------------------------------------

const withRate = pricingWithRate(complete, rates[2]);
assert.equal(withRate.fiscalRateId, 3);
assert.equal(withRate.fiscalRateName, "Anexo III — Serviço");
assert.equal(withRate.fiscalRate, 600);

const empty = emptyPricing();
assert.equal(empty.taxesEnabled, false);
assert.equal(empty.regime, NO_REGIME);
assert.equal(empty.failureRate, 0);
assert.equal(hasPricingSnapshot(empty), false, "snapshot vazio do backend não é um snapshot");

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
};
assert.equal(hasPricingSnapshot(backendLegacy), false, "zero do backend continua vazio");

// Um orçamento taxes-off + venda direta com falha/frete/NCM precisa manter o snapshot.
const taxesOffDirectFailure: PricingSnapshot = {
  ...backendLegacy,
  ncmReduction: NCM_STANDARD,
  failureRate: 500,
};
assert.equal(hasPricingSnapshot(taxesOffDirectFailure), true, "falha/NCM mantêm o snapshot taxes-off");

assert.equal(hasPricingSnapshot(complete), true);
assert.equal(hasPricingSnapshot(null), false);

// --- Orçamento legado herda o perfil atual -------------------------------------

const meiProfile = profile({ regime: MEI, dasMonthlyMei: 7600, productiveHoursMonth: 160 });
const perQuoteLegacy: PricingSnapshot = {
  ...emptyPricing(),
  failureRate: 500,
  ncm: "3926.90.90",
  ncmReduction: NCM_STANDARD,
};
const inherited = pricingWithProfile(perQuoteLegacy, meiProfile, rates);
assert.equal(inherited.regime, MEI, "legado herda o regime do perfil");
assert.equal(inherited.dasMonthlyMei, 7600);
assert.equal(inherited.productiveHoursMonth, 160);
assert.equal(inherited.taxesEnabled, false, "herança não liga impostos sozinha");
assert.equal(inherited.failureRate, 500, "falha do orçamento é preservada");
assert.equal(inherited.ncm, "3926.90.90");
assert.equal(inherited.ncmReduction, NCM_STANDARD);
assert.deepEqual(
  pricingMissing({ ...inherited, taxesEnabled: true }),
  [],
  "legado com perfil completo não pede configuração",
);

// Um orçamento só com marketplace, com todos os campos fiscais zerados, ainda
// é um snapshot: sem isso o formulário cairia no emptyPricing e perderia as
// regras do marketplace.
const marketplaceOnly: PricingSnapshot = {
  ...backendLegacy,
  marketplace: {
    marketplaceId: 7,
    versionId: 9,
    marketplaceName: "Mercado Livre",
    versionLabel: "Padrão",
    effectiveFrom: "2026-01-01",
    inputs: {
      listingType: "",
      category: "",
      exposure: "",
      shippingMode: "",
      reputation: "",
      accountType: "",
      saleStatus: "",
      ordersLast90d: 0,
      campaignActive: false,
      freightEligible: false,
      quantity: 1,
      weightG: 0,
      heightMm: 0,
      widthMm: 0,
      lengthMm: 0,
      freightTableCents: 0,
    },
    fields: [],
    rules: [],
    weightTables: [],
  },
};
assert.equal(hasPricingSnapshot(marketplaceOnly), true, "marketplace sozinho mantém o snapshot");
const marketplaceInherited = pricingWithProfile(marketplaceOnly, meiProfile, rates);
assert.deepEqual(
  marketplaceInherited.marketplace,
  marketplaceOnly.marketplace,
  "herança de perfil preserva o marketplace",
);

// Híbrido só conta quando impostos + Simples + flag estão ativos.
assert.equal(hybridActive({ ...backendLegacy, taxesEnabled: false, regime: SIMPLES, hybridEnabled: true }), false);
assert.equal(hybridActive({ ...backendLegacy, taxesEnabled: true, regime: MEI, hybridEnabled: true }), false);
assert.equal(hybridActive({ ...backendLegacy, taxesEnabled: true, regime: SIMPLES, hybridEnabled: true }), true);

// Garante que o helper não muta o snapshot original.
const original: PricingSnapshot = { ...complete };
pricingWithRate(original, rates[0]);
assert.equal(original.fiscalRateId, complete.fiscalRateId);
