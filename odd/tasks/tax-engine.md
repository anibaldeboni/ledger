# Brazilian tax engine and marketplace pricing

Objective: add a Brazilian tax engine (MEI, Simples Nacional traditional, Simples Híbrido 2027) and marketplace selling costs to the 3D-print quote price, keeping the existing calculator, production board and reports working.
Branch: `feat/tax-engine`. Delivery: local work-unit commits; push/PR stay a user decision (`ask-on-risk`). Test runner: `make test` (frontend scenario scripts + TypeScript/Vite build + `go test ./...`).

## Specs

- S1. **Global fiscal profile.** Settings gets a "Perfil Fiscal" section storing: regime (`MEI` | `SIMPLES`), MEI monthly DAS (R$), productive hours per month (single farm-level field), a free named list of effective Simples DAS rates (name + decimal rate; UI in %; one default), and the 2027 reform block: `hybrid_enabled` (Simples only), CBS %, IBS %, reduced DAS %, input credit %. The profile starts unconfigured; the calculator selects one saved rate. No RBT12/Simples table engine and no Fator R in this version.
- S2. **Sales channels.** Settings gets a "Canais de venda" CRUD: name, commission %, fixed fee (R$), seller freight (R$), and price tiers `{threshold, fixed fee, seller freight}`. Seed editable examples: Shopee 14% + R$4.00, Mercado Livre 16%, Elo7 12%; the UI warns they are examples. A built-in direct channel (id 0, zero fees) is always available. A matching tier (highest threshold ≤ PV) replaces the channel base fixed fee and freight; the commission % stays. Forward calculation iterates to a stable tier (max 10; if it oscillates, use the most expensive option (base or tier) by fixed fee + freight). Tiers are not seeded. Deleting a channel does not alter saved quotes (they keep the snapshot).
- S3. **Production cost (C3D).** `material = Σ (price_per_kg/1000) × weight_g`; `energy = total_hours × watts/1000 × kwh_price`; `amortization = max(0, (purchase_price − resale_price)/lifespan_hours) × total_hours` (existing rule); `maintenance = maintenance_per_hour × total_hours` (new printer field, default 0); `failure = (material + energy + amortization + maintenance) × failure_rate`; `extras = Σ existing fixed-cost rows` (acabamento + embalagem, renamed in the UI); `mei_das = (das_monthly / productive_hours_month) × total_hours` only when regime is MEI and taxes are on; `C3D = material + energy + amortization + maintenance + failure + extras + mei_das`. Failure rate is per quote, default 0%.
- S4. **MEI price.** With taxes on, the fixed DAS is already in C3D. `PV = (C3D + fixed_fee + seller_freight) / (1 − (margin + commission))`; no percentage tax, no CBS/IBS. With taxes off, `mei_das = 0` and the same formula applies.
- S5. **Simples Nacional traditional price.** `PV = (C3D + fixed_fee + seller_freight) / (1 − (margin + commission + effective_das))`; `DAS = PV × effective_das`; `marketplace commission = PV × commission + fixed_fee`; `profit = PV × margin`.
- S6. **Simples Híbrido 2027 price.** Active only for `SIMPLES` + `hybrid_enabled`. `credit = input_credit_percent × (material + energy)` using the pre-failure material+energy (user decision), clamped to the pre-failure base; `C3D_liquid = max(0, C3D − credit)`. NCM reduction applies to CBS/IBS only: standard ×1.00, `REDUCED_60` ×0.40 (a 60% reduction, user decision), `EXEMPT` ×0.00. `C = cbs_rate × factor`, `I = ibs_rate × factor`, `N = C3D_liquid + fixed_fee + seller_freight`. **Corrected formula (user decision, replaces the document's literal 3.3):** `PV_final = N / (1 − [commission + (margin + reduced_das + C + I)/(1 + C + I)])`; `PV_base = PV_final/(1 + C + I)`; `DAS = PV_base × reduced_das`; `CBS = PV_base × C`; `IBS = PV_base × I`; `profit = margin × PV_base`; commission is charged on the full `PV_final`. The literal document formula omitted the `C + I` remittance and under-priced by `(C+I) × PV_base`; the corrected formula makes `cost + commission + DAS + CBS + IBS + profit = PV_final`. Margin is on `PV_base`; the inverse at a given price derives `margin = (1 − commission − N/PV_final) × (1 + C + I) − reduced_das − C − I` and reports the real margin on `PV_final` separately. The contract flag is always true and not exposed in v1.
- S7. **Denominator guard.** If the effective denominator is ≤ 0, block the calculation and show verbatim: `A soma da margem de lucro, taxas do marketplace e impostos atingiu ou ultrapassou 100%. Reduza a margem desejada ou altere o canal de venda.`
- S8. **Low-ticket fixed-fee warning.** When the resolved marketplace fixed fee is more than 30% of the final price, show verbatim: `A taxa fixa do marketplace está encarecendo muito esta peça. Considere vender em kits (ex.: kit com 3 ou 5 unidades) para diluir a taxa fixa.`
- S9. **Reverse simulator.** Separate page in the global navigation (not inside the calculator). The user selects a saved quote, a sales channel and a competitor price. C3D is derived from the saved quote's final price, stored margin and pricing snapshot (using the snapshot's channel/taxes); then `profit = PV_competitor − C3D − fixed_fee − seller_freight − PV_competitor × (commission + effective_das)`, `real_margin = profit/PV_competitor × 100`. MEI has `effective_das = 0` (DAS is in C3D); Simples traditional uses the saved rate; taxes off uses 0. If `profit ≤ 0`, the result card is red with the warning "Prejuízo líquido por unidade vendida." Híbrido is out of the reverse simulator in v1 and shows a clear notice.
- S10. **Quote snapshot.** Each quote stores a pricing snapshot: taxes switch, regime, selected named rate (id/name/rate), MEI DAS/hours, hybrid flag, CBS/IBS/reduced DAS/credit, NCM/reduction, failure rate, and the effective selected channel config (id/name/commission/fixed fee/freight/tiers). Reopening a saved quote uses the snapshot and reproduces its price; changes to global settings or channels do not silently change saved quotes. New quotes use the current settings. A "Atualizar para a configuração atual" action refreshes the snapshot while preserving the selected channel and the per-quote failure rate/NCM. Legacy quotes (empty snapshot) behave as taxes off + direct channel + 0% failure.
- S11. **Tax switch.** Per quote. Default ON for a new quote when the profile is complete, OFF otherwise. It controls DAS/CBS/IBS, including the prorated MEI DAS inside C3D. Marketplace commission/fixed fee/freight always apply when a channel is selected. If taxes are ON and required fiscal fields are missing, the UI lists the missing fields and the calculation is blocked. MEI requires DAS > 0 and productive hours > 0; Simples requires a selected rate > 0; hybrid requires CBS > 0 and IBS > 0.
- S12. **NCM / 2027 reduction.** Per quote, in advanced fiscal options: optional NCM text (no lookup/validation) and an indicator `Padrão 100%`, `Redução 60%`, `Isento`. Only the indicator drives the math and only for CBS/IBS in the hybrid regime.
- S13. **Multi-channel comparison.** The quote result shows compact cards for the direct channel and every saved channel, computed from the same production/fiscal inputs in one backend call. Each card shows final price and net profit; a channel-specific denominator error is shown on its card. Clicking a card selects that channel in the calculator and recalculates. The selected channel card uses the quote snapshot; the other cards use the current channel configuration. The selected channel also has the full breakdown.
- S14. **UX and i18n.** Progressive disclosure: price and net profit first; full cost/fee/tax breakdown and fiscal details in accordions. Use shadcn/ui primitives, the existing cards/tables/dialogs and Tailwind tokens. New strings exist in `pt-BR`, `en` and `es`; the exact pt-BR strings in S7/S8/S9 are preserved. All money display switches from USD to BRL globally (`brl` helper), presentation only. Responsive at 1400×900 and 900×600 with no horizontal overflow. Printer form gains "Manutenção R$/h". Settings hub gains "Perfil Fiscal" and "Canais de venda" cards with live summaries.
- S15. **Backward compatibility.** With taxes off and the direct channel, prices match the previous formula (same filament/energy/amortization/fixed-cost semantics; maintenance defaults 0). Existing quotes, production tickets, archived quote snapshots and reports keep working. Existing quote `margin_percent`/`final_price` semantics are preserved; the new input margin and real margin are distinct in the hybrid case. The old client-side margin shortcuts are replaced by the engine's inverse calculation.
- S16. **Tests and evidence.** Go tests cover C3D, MEI/Simples/hybrid formulas, credit/NCM factors, denominator messages, fixed-fee warning threshold, tier loop (crossing/oscillation/multiple tiers), inverse margin, channel comparison, reverse simulator and missing-config validation. Store tests cover migrations, fiscal profile/rates, channels/tiers JSON, quote snapshot round-trip and blocked saves. Frontend scenario tests cover the pure fiscal/pricing helpers and i18n key parity. `make test` passes. Wails MCP verification with `make dev` and an isolated `XDG_DATA_HOME` covers the profile, channels, MEI/Simples/hybrid calculations, warnings, comparison, reverse page and responsive layouts.
- S17. **Settings hub.** Existing five cards remain; the two new cards navigate to their own focused sections. The fiscal profile form saves the singleton; named rates are a table CRUD with a default selector; channels are a table CRUD with a tier editor; printer maintenance is added to the existing printer form/table.
- S18. **Currency.** `frontend/src/lib/format.ts` formats BRL (`currency: "BRL"`), so every money screen shows R$ under pt-BR/en/es. No data migration.

## Tasks

- T1 — Domain engine: production cost, tax regimes, tier loop, NCM/credit, comparison, inverse margin, reverse; Go tests. Route: inline. Status: done. Commit: `65aebec`. Specs: S3-S9, S12, S16.
- T2 — Persistence: migration 000009 (printer maintenance, fiscal profile, fiscal rates, sales channels, quote pricing snapshot), store CRUD and quote save/load; store tests. Route: inline. Status: done. Commit: `65aebec`. Specs: S1, S2, S10, S15.
- T3 — Wails services and bindings: fiscal/channel CRUD, reverse quote, DTO changes; regenerate bindings; frontend typecheck. Route: inline. Status: done. Commit: `65aebec`. Specs: S1-S12.
- T4 — Settings UI: fiscal profile + named rates + channels + printer maintenance + hub cards; i18n; tests. Route: inline. Status: done. Commit: `65aebec`. Specs: S1, S2, S11, S14, S17.
- T5 — Quote form: pricing snapshot state, tax switch, rate/channel/failure/NCM, cost breakdown, warnings, channel comparison, inverse margin; i18n; tests. Route: inline. Status: done. Commit: `65aebec`. Specs: S3-S8, S10-S14, S18.
- T6 — Reverse simulator page + navigation; i18n; tests. Route: inline. Status: done. Commit: `65aebec`. Specs: S9, S14.
- T7 — Verification: `make test`, Wails MCP end-to-end, BRL currency check, docs/glossary, RDD assess. Route: inline. Status: done. Commit: `65aebec`. Specs: S14-S18.

## Log

- L1 (verbatim):
```text
# Nova feature motor de impostos
O objetivo dessa tarefa é implementar um motor de impostos brasileiros no cálculo de preço das impressões 3d. Incluíndo custos de venda em marketplaces

# Arquitetura Matemática e Motor Fiscal

Este documento consolida a estrutura matemática, os modelos tributários (cenário atual e transição da Reforma Tributária 2027), o contrato de dados (JSON) e as regras de negócio críticas para o desenvolvimento de um sistema de precificação voltado a **makers iniciantes (MEI)** e **pequenas fazendas de impressão 3D (Simples Nacional)** com venda em **marketplaces**.

---

## 1. Variáveis Base do Sistema

### 1.1. Parâmetros de Produção 3D
* $Peso_{g}$: Peso líquido da peça (em gramas), incluindo suportes e *brim/raft*.
* $Custo_{kg}$: Preço pago pelo rolo de filamento (1 kg) ou litro de resina.
* $Horas$: Tempo total de impressão (em horas decimais, ex.: `3.5` para 3h30min).
* $Watts$: Consumo médio da impressora (em Watts).
* $Tarifa_{kWh}$: Valor da tarifa de energia elétrica (em R$/kWh).
* $Deprec_{hora}$: Custo de depreciação da máquina e manutenção preventiva por hora (bicos, tubos PTFE, mesas, telas LCD, correias).
* $C_{extras}$: Custos de acabamento (lixa, primer, tinta, cola, ímãs, parafusos) e embalagem.
* $Taxa_{falha}$: Percentual histórico de perda/falha de impressão (em decimal, ex.: `0.05` para 5%).

### 1.2. Parâmetros Comerciais e Fiscais
* $M_{lucro}$: Margem de lucro líquida desejada sobre o preço de venda (em decimal, ex.: `0.25` para 25%).
* $T_{mkt}$: Comissão percentual do marketplace ou gateway de pagamento (em decimal, ex.: `0.14` para 14%).
* $F_{fixa\_mkt}$: Taxa fixa por unidade vendida cobrada pelo marketplace (em R$, ex.: `4.00` ou `6.00`).
* $C_{frete\_vendedor}$: Custo de frete subsidiado/pago pelo vendedor (em R$).
* $Aliq_{SN}$: Alíquota efetiva do Simples Nacional (em decimal, ex.: `0.045` para 4,5%).
* $Aliq_{CBS}$ e $Aliq_{IBS}$: Alíquotas externas de CBS e IBS (aplicáveis a partir de 2027 para optantes pelo Simples Híbrido ou Regime Normal).

---

## 2. Cálculo do Custo Total de Produção ($C_{3D}$)

Antes de aplicar impostos e taxas de venda, o motor deve apurar o custo unitário real de fabricação da peça:

1. **Custo de Material:**
   $$C_{material} = Peso_{g} \times \left(\frac{Custo_{kg}}{1000}\right)$$

2. **Custo de Energia Elétrica:**
   $$C_{energia} = Horas \times \left(\frac{Watts}{1000}\right) \times Tarifa_{kWh}$$

3. **Custo de Depreciação e Manutenção:**
   $$C_{maquina} = Horas \times Deprec_{hora}$$

4. **Rateio do DAS-MEI (exclusivo se `regime == MEI`):**
   $$C_{MEI\_rateado} = \left(\frac{Valor_{DAS\_Mensal}}{Horas_{produtivas\_mes}}\right) \times Horas$$
   *(Para empresas no Simples Nacional ME/EPP, $C_{MEI\_rateado} = 0$, pois o imposto incide sobre o faturamento).*

5. **Custo Total de Produção com Margem de Segurança para Falhas ($C_{3D}$):**
   O índice de falha incide sobre os insumos consumidos na tentativa de impressão (material, energia e desgaste de máquina):
   $$C_{3D} = \left[(C_{material} + C_{energia} + C_{maquina}) \times (1 + Taxa_{falha})\right] + C_{extras} + C_{MEI\_rateado}$$

---

## 3. Fórmulas de Formação do Preço de Venda ($PV$)

### 3.1. Cenário A: MEI (Microempreendedor Individual)
O MEI paga valor fixo mensal (incorporado em $C_{3D}$ via $C_{MEI\_rateado}$) e não recolhe imposto percentual por nota emitida ($Aliq_{SN} = 0$):

$$PV = \frac{C_{3D} + F_{fixa\_mkt} + C_{frete\_vendedor}}{1 - \left(M_{lucro} + T_{mkt}\right)}$$

### 3.2. Cenário B: Simples Nacional Tradicional ("Por Dentro")
É o modelo padrão vigente e que permanece disponível a partir de 2027 para quem vende majoritariamente ao consumidor final (B2C). O imposto incide sobre o faturamento bruto (preço final do anúncio).

1. **Apuração da Alíquota Efetiva do DAS ($Aliq_{SN}$):**
   $$Aliq_{SN} = \frac{(RBT12 \times Aliq_{nom}) - PD}{RBT12}$$
   * *Nota de Enquadramento:*
     * **Anexo II (Indústria):** Regra geral para fabricação e venda de peças 3D em catálogo/série (inicia em **4,5%**).
     * **Anexo I (Comércio):** Revenda de peças prontas adquiridas de terceiros (inicia em **4,0%**).
     * **Anexo III / V (Serviços):** Exceção aplicável apenas a modelagem 3D ou impressão exclusiva sob encomenda com preponderância de trabalho intelectual/artístico (inicia em **6,0%** no Anexo III ou **15,5%** no Anexo V, conforme o Fator R).

2. **Fórmula Unificada do Preço de Anúncio ($PV$):**
   $$PV = \frac{C_{3D} + F_{fixa\_mkt} + C_{frete\_vendedor}}{1 - \left(M_{lucro} + T_{mkt} + Aliq_{SN}\right)}$$

3. **Decomposição dos Valores na Venda:**
   * **Imposto (DAS):** $Valor_{DAS} = PV \times Aliq_{SN}$
   * **Comissão Marketplace:** $Valor_{Mkt} = (PV \times T_{mkt}) + F_{fixa\_mkt}$
   * **Lucro Líquido Real:** $Lucro_{R\$} = PV \times M_{lucro}$

### 3.3. Cenário C: Simples Híbrido ("Por Fora" — Reforma Tributária a partir de Jan/2027)
Modelo opcional semestral para empresas do Simples Nacional que vendem para outras empresas (B2B) e precisam transferir crédito integral de **CBS e IBS**.

1. **Abatimento de Créditos sobre Insumos ($C_{3D\_liquido}$):**
   Deduz-se o valor de CBS e IBS destacado nas notas fiscais de compra de filamento, resina e energia elétrica:
   $$C_{3D\_liquido} = C_{3D} - Credito_{CBS/IBS\_unitario}$$

2. **Fórmula do Preço Final com Comissão Incidindo sobre o Valor Cheio ($PV_{final}$):**
   Como os marketplaces cobram comissão percentual ($T_{mkt}$) sobre o valor total pago pelo comprador (incluindo os impostos "por fora"), a fórmula ajustada é:
   $$PV_{final} = \frac{C_{3D\_liquido} + F_{fixa\_mkt} + C_{frete\_vendedor}}{1 - \left[T_{mkt} + \frac{M_{lucro} + Aliq_{DAS\_reduzida}}{1 + Aliq_{CBS} + Aliq_{IBS}}\right]}$$

3. **Decomposição Fiscal na Nota ($PV_{base}$ vs. Impostos por Fora):**
   * **Preço Líquido dos Impostos por Fora:** $PV_{base} = \frac{PV_{final}}{1 + Aliq_{CBS} + Aliq_{IBS}}$
   * **Valor da CBS:** $Valor_{CBS} = PV_{base} \times Aliq_{CBS}$
   * **Valor do IBS:** $Valor_{IBS} = PV_{base} \times Aliq_{IBS}$

---

## 4. Simulador Reverso ("Quanto sobra no bolso?")

Funcionalidade essencial para quando o usuário precisa acompanhar o preço praticado por um concorrente ($PV_{concorrente}$) no marketplace e deseja saber sua margem real. Deve ficar separado da calculadora de preços:

$$Lucro_{R\$} = PV_{concorrente} - C_{3D} - F_{fixa\_mkt} - C_{frete\_vendedor} - \left[PV_{concorrente} \times (T_{mkt} + Aliq_{SN})\right]$$

$$Margem_{real\_\%} = \left(\frac{Lucro_{R\$}}{PV_{concorrente}}\right) \times 100$$

---

## 5. Contrato de Dados (Payload JSON)

Estrutura recomendada para comunicação entre o frontend e o motor de cálculo no backend:

```json
{
  "perfil_empresa": {
    "regime": "SIMPLES_TRADICIONAL",
    "anexo_simples": "ANEXO_II_INDUSTRIA",
    "aliquota_efetiva_das": 0.045,
    "das_mensal_mei": 0.00,
    "horas_produtivas_mes": 200,
    "reforma_2027": {
      "usar_simples_hibrido": false,
      "aliquota_das_reduzida": 0.0,
      "aliquota_cbs": 0.0,
      "aliquota_ibs": 0.0,
      "credito_insumos_unitario_rs": 0.0
    }
  },
  "custos_impressao": {
    "peso_peca_gramas": 85.0,
    "custo_filamento_kg": 110.00,
    "tempo_impressao_horas": 3.5,
    "consumo_impressora_watts": 150,
    "tarifa_energia_kwh": 0.85,
    "depreciacao_manutencao_hora": 1.20,
    "insumos_extras_embalagem": 2.50,
    "taxa_falha_percentual": 0.05
  },
  "canal_venda": {
    "plataforma": "SHOPEE",
    "comissao_percentual": 0.14,
    "taxa_fixa_unidade": 4.00,
    "custo_frete_vendedor": 0.00,
    "comissao_incide_sobre_imposto_fora": true
  },
  "precificacao": {
    "margem_lucro_desejada": 0.25
  }
}
```

---

## 6. Regras de Negócio Críticas e Validações do Software

Para garantir precisão financeira e evitar prejuízos operacionais aos usuários, o sistema deve implementar as seguintes regras:

1. **Loop de Validação de Gatilho de Faixa (Marketplaces):**
   * Plataformas como Mercado Livre e Shopee alteram a taxa fixa ou exigem frete grátis obrigatório ao cruzar determinados patamares de preço (ex.: R$ 79,00 no Mercado Livre).
   * **Regra:** O motor calcula o $PV$ inicial usando a taxa fixa padrão. Em seguida, verifica se o $PV$ resultante ultrapassou o gatilho da plataforma. Caso positivo, o sistema substitui automaticamente $F_{fixa\_mkt}$ pelo custo de frete da faixa correspondente (ou nova taxa fixa) e executa o recálculo antes de exibir o resultado na tela.

2. **Trava de Denominador Inválido (Divisão por Zero ou Negativa):**
   * Se a soma das deduções percentuais $(M_{lucro} + T_{mkt} + Aliq_{SN}) \ge 1.0$ (100%), a equação se torna matematicamente impossível.
   * **Regra:** Bloquear o cálculo e disparar alerta na interface: *"A soma da margem de lucro, taxas do marketplace e impostos atingiu ou ultrapassou 100%. Reduza a margem desejada ou altere o canal de venda."*

3. **Alerta de Efeito Taxa Fixa em Peças de Baixo Ticket:**
   * Peças pequenas (chaveiros, suportes simples) sofrem forte distorção quando somadas à taxa fixa do marketplace (ex.: R$ 4,00 ou R$ 6,00 por unidade).
   * **Regra:** Quando $F_{fixa\_mkt}$ representar mais de 30% do $PV$ final, exibir sugestão automática: *"A taxa fixa do marketplace está encarecendo muito esta peça. Considere vender em kits (ex.: kit com 3 ou 5 unidades) para diluir a taxa fixa."*

4. **Proteção contra Subprecificação no Simulador Reverso:**
   * Ao utilizar o cálculo reverso com preço de concorrente, se $Lucro_{R\$} \le 0$, destacar o card de resultado em vermelho com o aviso de prejuízo líquido por unidade vendida.

---

# Organização de Variáveis Fiscais e UX

Este documento define a arquitetura de separação de variáveis tributárias entre as **Configurações Globais do Aplicativo** e a **Tela de Cálculo de Produto**, visando reduzir a fricção para **makers iniciantes (MEI)** e **pequenas fazendas de impressão 3D (Simples Nacional)** com integração a marketplaces.

---

## Princípio de Design (UX Fiscal)

> **Regra de Ouro:** Tudo o que depende da **empresa** fica guardado nas **Configurações Globais**; tudo o que depende da **peça ou do canal de venda** fica na **Tela de Cálculo**.

Essa divisão impede que o usuário precise preencher dados contábeis repetitivos toda vez que for calcular o preço de um novo arquivo `.stl` ou criar um anúncio.

---

## 1. Configurações Globais do App (Perfil Fiscal da Empresa)

Estas variáveis mudam poucas vezes ao ano (na virada do mês, semestre ou ano-calendário) e devem ficar centralizadas na seção **"Minha Empresa / Perfil Fiscal"**:

| Variável | Descrição / Opções | Por que fica nas Configurações? | Frequência de Atualização |
| :--- | :--- | :--- | :--- |
| **Regime Tributário** | `MEI`, `Simples Tradicional`, `Simples Híbrido` | É uma característica jurídica da empresa, independente do produto fabricado. | Anual ou semestral (no caso da opção pelo Simples Híbrido). |
| **Faturamento 12 meses (`RBT12`)** ou **Alíquota Efetiva do DAS (%)** | Valor acumulado em R$ ou percentual direto (ex.: `4.5%`) | Permite ao app identificar automaticamente a faixa atual nas tabelas do Simples Nacional. | Mensal (ou automática, se o app registrar o histórico de vendas). |
| **Valor do DAS-MEI e Horas Produtivas/Mês** | Guia mensal fixa (R$) e capacidade produtiva da fazenda (horas/mês) | Usado apenas se o regime for `MEI` para diluir o imposto fixo no custo/hora de impressão. | Anual (reajuste do salário mínimo) ou ao adicionar novas impressoras. |
| **Modo Reforma Tributária 2027 (CBS/IBS)** | Flag booleana (`ativo/inativo`) e alíquotas padrão de CBS e IBS | Define se a empresa recolhe CBS e IBS "por fora" (a partir de jan/2027). | Semestral (janelas de opção do Simples Híbrido). |
| **Crédito Médio de CBS/IBS sobre Insumos (%)** | Percentual médio recuperado nas notas de compra de filamento, resina e energia | Aplicável apenas ao `Simples Híbrido` para abater créditos antes da formação do preço. | Trimestral ou conforme mudança de fornecedores. |

---

## 2. Tela de Cálculo do Produto (Por Peça / Por Anúncio)

O usuário pode escolher incluir impostos ou não no cálculo (devendo ativar um switch) caso esteja ativo e faltem informações de configuração de impostos, deve exibir um alerta de quais informações devem ser preenchidas). Estas variáveis dependem da natureza específica do item impresso ou da plataforma onde será anunciado. Devem estar na calculadora, porém **pré-preenchidas com valores padrão** para agilizar o uso:

| Variável | Descrição / Opções | Por que fica na Tela de Cálculo? | Simplificação na Interface (UX) |
| :--- | :--- | :--- | :--- |
| **Natureza da Operação** | `Fabricação Própria` (Anexo II - Indústria)<br>`Revenda` (Anexo I - Comércio)<br>`Serviço sob Encomenda` (Anexo III/V - Serviço) | Uma mesma operação pode vender peças próprias de catálogo, revender acessórios prontos e realizar modelagem 3D sob encomenda. | Seletor rápido pré-marcado como **"Peça Impressa (Catálogo)"**, permitindo troca com 1 clique. |
| **NCM / Redução de Alíquota (2027)** | Código NCM ou indicador de benefício fiscal (`Padrão 100%`, `Redução 60%`, `Isento`) | Peças específicas (ex.: órteses/próteses médicas ou itens educacionais) possuem redução de CBS/IBS, enquanto decoração e brinquedos pagam alíquota cheia. | Oculto dentro de **"Opções Fiscais Avançadas"**, com padrão *"Alíquota Padrão (100%)"*. |
| **Canal de Venda / Marketplace** | `Shopee`, `Mercado Livre`, `Elo7`, `Venda Direta` | Define as taxas de comissão, gatilhos de frete e se a comissão incide sobre o valor bruto com impostos "por fora". | Seletor principal (abas ou cards comparativos para precificar em vários canais simultaneamente). |

---

## 3. Fluxo Recomendado de Experiência do Usuário (UX)
Para não intimidar o maker iniciante (que muitas vezes ainda é pessoa física ou MEI e tem receio de siglas contábeis como _Anexo II, RBT12, CBS/IBS_), ==a interface deve adotar o conceito de **Revelação Progressiva (_Progressive Disclosure_)**: mostrar **primeiro o que importa (Preço de Venda e Lucro Líquido no Bolso)** em linguagem simples, e deixar o detalhamento técnico/contábil recolhido em uma sanfona (_accordion_) para quem quiser conferir ou enviar ao contador==.

### Etapa 1: Onboarding Inicial (novo item no hub de configurações da app)
1. Ao criar a conta, o app pergunta: *"Qual o enquadramento do seu negócio?"* (`MEI` ou `Simples Nacional ME/EPP`).
2. Se **MEI**: solicita apenas a quantidade de impressoras e horas médias de uso mensal (já pré-preenchendo o valor vigente do DAS-MEI).
3. Se **Simples Nacional**: solicita a faixa de faturamento mensal média ou permite que o contador/usuário digite diretamente a alíquota efetiva do DAS (sugerindo `4,5%` do Anexo II como padrão para iniciantes).

### Etapa 2: Rotina Diária (Tela de Precificação)
1. O usuário insere apenas os dados técnicos da impressão: **material/filamento, peso (g), tempo de impressão e marketplace**.
2. O motor puxa silenciosamente os parâmetros fiscais das **Configurações Globais**.
3. O sistema aplica por padrão a tributação de **Fabricação Própria (Anexo II)**, mantendo um botão discreto caso o usuário precise alternar aquela peça específica para *Serviço sob Encomenda* ou *Revenda*.
4. Na tela de resultado, exibe o imposto de forma transparente no detalhamento (*"Impostos estimados: R$ X,XX"*), sem exigir conhecimento contábil prévio para chegar ao preço final de venda.

# TODAS AS DUVIDAS, INCOSISTÊNCIAS E INFORMAÇÕES FALTANTES DEVEM SER PERGUNTADAS A MIM ANTES DE CONCLUIR O PLANEJAMENTO
```

- L2 (decisions, from the user's answers): machine cost = existing amortization + optional maintenance R$/h per printer; extras = existing fixed-cost rows (renamed); Simples rates = free named list in Settings, user selects in the calculator (no RBT12 tables/Fator R); credit = % of material+energy before failure; channels = global CRUD; tiers = replace base fee/freight, iterate up to 10, most expensive tier if oscillating; hybrid = Simples regime + 2027 flag (MEI ignores CBS/IBS); commission-over-tax flag not exposed (always true); quote saves a fiscal/channel/failure/NCM snapshot; tax switch ON when the profile is complete, taxes only (marketplace fees always apply); reverse = separate page, saved quote, hybrid out of v1; optional scope includes NCM/reduction and multi-channel comparison, excludes onboarding wizard/Fator R; channel presets are editable examples; productive hours is a single field; failure default 0%; NCM "Redução 60%" pays 40%; currency switches to BRL globally.
- L3 (plan): branch `feat/tax-engine` created. Tasks T1-T7 recorded. No source writes yet.
- L4 (hybrid formula correction, user decision): the document's literal 3.3 denominator `1 − [T + (M+D)/(1+C+I)]` omitted the CBS/IBS remittance and under-priced by `(C+I) × PV_base`. The user chose the corrected Option 1 (margin on `PV_base`): `PV_final = N / (1 − [T + (M + D + C + I)/(1 + C + I)])`, `N = C3D_liquid + fixed fee + freight`, `profit = M × PV_base`, `PV_base = PV_final/(1+C+I)`. S6 updated. Example with N=5.971, T=14%, M=25%, D=1%, C+I=14%: PV=11.729, profit=2.572, decomposition closes at 11.729.

- L5 (implementation and verification evidence; feature commit `65aebec`): backend `go test ./...` and frontend `make test` pass (domain: C3D, MEI/Simples/Híbrido, credit/NCM/tiers/inverse/comparison/reverse; store: migration 000009, fiscal profile/rates, channels/tiers, quote snapshot, blocked saves; frontend: i18n pt-BR/en/es, fiscal helper, quotes, hooks, print-time, TypeScript/Vite build). Wails MCP with `make dev` and `XDG_DATA_HOME=/tmp/opencode/ledger-tax-mcp-data`:
  - Hub at 1400×861 and 900×561: "Perfil fiscal — Simples Nacional · Configurado", "Canais de venda — 3 canais cadastrados", 2 columns at 900, no horizontal overflow.
  - Fiscal section: named rate "Anexo II — Indústria 4,50%" with default, "Perfil completo."; hybrid toggled and saved with CBS 9%/IBS 5% → "Perfil completo." / "Perfil salvo."; hub stays "Configurado".
  - Channels: Shopee 14% + R$4, Mercado Livre 16%, Elo7 12%; edit dialog with tier 40/0/20; table shows "1 faixa".
  - Printer: maintenance R$1,20 in the table and in the edit dialog label/value.
  - Quote "MCP Peça fiscal": C3D R$20,40; PV R$43,19; DAS R$1,94; lucro R$10,80; margem real 25,00%; comparison Shopee R$43,19 / Mercado Livre R$37,44 / Elo7 R$34,88 / direto R$28,94. Breakdown rows match. Margin 90% shows the exact denominator message and disables Save; restoring 25% recovers R$43,19. The R$9,32 small quote shows the exact fixed-fee warning.
  - Hybrid quote: PV R$45,96; lucro R$10,08; margem real 21,93%; crédito -R$1,01; CBS R$3,63; IBS R$2,02; NCM Redução 60% → R$41,72 / R$9,88 / 23,67%.
  - Tier update on the current Shopee (40/0/20) + "Atualizar para a configuração atual" → PV R$71,51, taxa fixa R$0,00, frete R$20,00, failure 5% preserved.
  - New quote: taxes ON by default, default rate 1, direct channel; clearing the rate shows "Complete as configurações fiscais: alíquota efetiva do Simples." and the Settings hint; restoring clears it.
  - EN switch: new labels ("Taxes and channel", "Sale price", "Estimated taxes", "Compare channels", "Advanced fiscal options", "Net profit", "Real margin", "Finishing and packaging") and R$ (US$ absent); pt-BR restored.
  - Reverse simulator: "MCP Peça fiscal" at R$43,19 → lucro R$10,80 / margem 25,00%; at R$20,00 → -R$8,10 / -40,51%, red card (`bg-destructive/5 ring-2 ring-destructive`) with the exact loss text; stacked at 900×561, no horizontal overflow.
  - Quote form at 900×561: aside hidden, sticky 69px summary bar, popover breakdown/comparison, no horizontal overflow.
  - Verification found and fixed: saved quotes now open in margin mode (forward comparison per channel); the selected comparison card uses the quote channel snapshot; "Atualizar" preserves the selected channel and the per-quote failure/NCM.
- L6 (RDD): `gentle-ai review mode status` → on (global). `gentle-ai review assess --base-ref master --committed-only --json` on `65aebec` → `risk: medium`, `review_due: false`, `review_due_reason: under_budget` (`configuration_change`: `Makefile`). No review transaction opened; delivery remains under ordinary repository policy.

- L7 (independent verification and correction batch): `gentle-ai-verify` reported S1-S6, S8, S11-S15, S17 and S18 met. Blockers: **B1** the reverse page blocked valid taxes-off/MEI-stale-hybrid quotes because it gated on `hybridEnabled` alone (backend requires taxes + Simples + hybrid); **B2** a saved taxes-off + direct quote with a per-quote failure/freight/NCM was mistaken for the backend-empty legacy snapshot and lost the failure on reopen (4.606000 → 4.386667). Advisories: A1 hybrid flag persisted under MEI and the quote label; A2 the S7 denominator message was raw pt-BR in en/es; A3 committed tests lacked multiple matching tiers and the strict 30% boundary. Correction batch: `hybridActive` helper used by the reverse gate and quote label; `hasPricingSnapshot` now distinguishes the backend-empty shape from a valid taxes-off snapshot; `SettingsFiscal` clears the hybrid when the regime is not Simples; the denominator message is localized in en/es; added domain/store/frontend regression probes for the reverse taxes-off hybrid, highest-threshold tier, strict 30% boundary, saved taxes-off failure snapshot and frontend snapshot/hybrid helpers. `make test` passes. Focused recheck requested on B1/B2 only.

- L8 (focused recheck + final RDD): `gentle-ai-verify` on `8fab241` confirmed **B1 fixed** (hybridActive gate; taxes-off Simples with stale flag allowed, MEI stale flag not labeled/blocked, taxes-on Simples hybrid still refused) and **B2 fixed** (backend-zero vs valid taxes-off snapshot; saved failure 5%/freight/NCM retained and the price 17.939333 reproduced; legacy zero still uses the fallback). No new blockers. `make test`, `go test ./...`, `npm run test:fiscal` and `npm run test:i18n` all exit 0; committed regression probes pass. RDD assess on `8fab241`: `risk: medium`, `review_due: false`, `review_due_reason: under_budget`. Scratch paths `/tmp/opencode/taxrecheck.Yh6Me2` and `/tmp/opencode/taxverify.cV9eOG` removed. Push/PR remain a user decision.
