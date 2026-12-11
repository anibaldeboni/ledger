# Tax engine: corrected hybrid formula, quote snapshots and named Simples rates

Status: accepted.

## Context

The pricing calculator must cover MEI, Simples Nacional traditional and the
2027 Simples Híbrido with marketplace costs. The original specification's hybrid
formula 3.3 did not subtract the CBS/IBS remittance:

```text
PV = (C3D_liquido + fixed fee + freight) / (1 - [T + (M + D)/(1 + C + I)])
```

With `N = C3D_liquido + fixed fee + freight`, the decomposition
`N + commission + DAS + CBS + IBS + profit` exceeded `PV` by `(C + I) × PV_base`,
so the seller lost the CBS/IBS amount on every sale. The user chose the
corrected formula with the margin applied to `PV_base` (the net revenue after
the taxes charged "por fora"). The fiscal profile changes infrequently, while a
saved quote must reproduce its price later. The app collects effective DAS rates
directly; it does not have RBT12 or payroll data for the full Simples tables or
Fator R.

## Decision

- **Hybrid price:** `PV = N / (1 - [T + (M + D + C + I)/(1 + C + I)])`, where
  `N = C3D_liquido + fixed fee + freight`, `PV_base = PV/(1 + C + I)`,
  `DAS = PV_base × D`, `CBS = PV_base × C`, `IBS = PV_base × I`, and
  `profit = M × PV_base`. `C` and `I` are the effective rates after the NCM
  factor: standard ×1, 60% reduction ×0.40, exempt ×0.
- **Quote snapshot:** each quote stores its fiscal values, selected channel
  (including price tiers), failure rate and NCM as JSON. Reopening reproduces
  the saved price; global changes do not silently alter it. "Atualizar para a
  configuração atual" refreshes the snapshot while preserving the selected
  channel and the per-quote failure/NCM. The selected comparison card uses the
  snapshot; the other cards use the current channel configuration.
- **Fiscal settings:** a free named list of effective Simples rates (no RBT12
  tables or Fator R), one default, and the 2027 block (hybrid flag, CBS/IBS,
  reduced DAS, input credit). The calculator selects a rate; the quote snapshots
  the selected name/rate.
- **Sales channels:** commission, fixed fee, seller freight and price tiers. A
  matching tier replaces the base fee/freight; the engine iterates to a stable
  tier (max 10) and uses the most expensive option (base or tier) if it
  oscillates.
- **Currency:** all money display is BRL.

## Consequences

Legacy quotes (empty snapshot) behave as taxes off, direct channel and 0%
failure. Saved quotes open in margin mode; the stored margin reproduces the
saved price and the comparison shows each channel's forward price. The reverse
simulator derives the saved quote's C3D from its price, margin and snapshot and
is unavailable for the hybrid in this version. The formulas, tier loop, credit,
NCM factors, inverse margin and reverse simulator are covered by Go tests; the
settings/quote/reverse flows are covered by frontend scenario tests and the
Wails MCP verification.
