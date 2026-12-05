# Feature: production-reports-dashboard

Turn the production Reports tab into a management dashboard: KPI summary table, item-distribution and filament-usage charts with day/week toggle, extra management indicators, PDF export via native print, detailed listing in a modal, and the preserved raw CSV export.

Branch: `feat/production-reports-dashboard` · Delivery: work-unit commits on the local feature branch (no remote configured; push/PR remain the user's decision).
Test runner: `make test`; focused: `go test ./...`, `cd frontend && npm run test:production-report`, `npm run test:i18n`, `npm run build`.

## Specs

- **S1 — Dashboard shell**: keep the existing period form and validation; after generating, replace the card list with a dashboard (period line, action bar, summary table, charts, per-stage and top-quote tables). Keep the selected-period line visible.
- **S2 — Item distribution**: "Distribuição de itens ao longo do mês" — bar chart of produced items over the period. The user chose "Com alternância dia/semana": daily buckets by default with a day/week toggle. Assumption: items are tickets of completed orders excluding tickets whose current stage is `cancelled`; all tickets share the order's `completedAt` date.
- **S3 — Filament quantities**: "Quantidade sumarizada de cada filamento utilizado" — horizontal bars of summarized grams per filament (produced tickets only), tooltip showing grams and estimated hours.
- **S4 — Summary table**: "Ticket médio" (revenue ÷ completed orders), "Número de itens produzidos" (produced tickets), "Horas estimadas de impressão" (sum over produced tickets).
- **S5 — Extra management indicators** (user selected all options): "Receita total + receita por hora"; "Custo de material e margem bruta"; "Tempo médio por etapa (gargalos)"; "Lead time médio dos pedidos"; "Taxa de cancelamento"; "Top orçamentos mais produzidos".
- **S6 — CSV**: "Os dados brutos ainda devem poder ser baixados via csv." Keep the existing CSV and add the new raw commercial fields (ticket agreed price, cancelled flag).
- **S7 — Detailed listing**: "A listagem atual ainda deve poder ser consultada mas deve ser exibida em um modal ou uma janela a parte." Open the current order-card listing in a modal.
- **S8 — PDF**: the user chose "Impressão nativa + CSS de impressão (Recomendado)": `Window.Print()` from the Wails runtime with a print stylesheet that prints only the period, summary, charts and tables.
- **S9 — Report payload**: expose per-ticket `columnId`, `agreedPrice`, `cancelled`, and per-filament `pricePerKg` so the dashboard can compute revenue, produced items and material cost. Material cost uses the current filament price (assumption: snapshots do not store price; deleted filaments contribute zero).
- **S10 — Localization and stack**: keep pt-BR/en/es parity; use shadcn/ui + Recharts (user's choice) + lucide-react; keep the existing shadcn tokens. `Window.Print()` must fall back to `window.print()` when the Wails runtime is unavailable (vite dev).

## Tasks

- [x] T1 — S9: backend report fields (`columnId`, `agreedPrice`, `cancelled`, `pricePerKg`) with Go tests. Route: inline. Status: complete (RED: compile error on missing fields; GREEN: 64 Go tests). Risk: none (additive JSON fields; no migration). Commit: `2ca0c2a`.
- [x] T2 — S2,S3,S4,S5,S6,S10: pure summary/distribution lib, CSV columns, and node scenario tests (RED→GREEN). Route: inline. Status: complete (RED: module not found; GREEN: `npm run test:production-report`; `tsc --noEmit`). Risk: none (pure functions; CSV additive). Commit: pending.
- [x] T3 — S1,S2,S3,S4,S5,S7,S8,S10: UI — shadcn chart + dialog components, dashboard, modal, print CSS and PDF button, translations. Route: inline. Status: complete; functional verification via the running app (Wails MCP): summary values match the backend payload (ticket médio, material cost, margin, revenue/hour, stage averages, top quote), both charts render SVG bars, day/week toggle rebuckets correctly, modal opens with the full ordering card and closes with Escape, empty period shows the zero/`—` states, form/actions/nav/tabs carry `print:hidden`, no horizontal overflow. RED→GREEN for the React 18 ref warning on the dialog (forwardRef). Checks: `tsc --noEmit`, `npm run build`, `make test` (exit 0). Risk: item 5 (adds the `recharts` dependency). Commit: `a43596a`.
- [ ] T4 — verification: `make test`, `npm run build`, independent verifier for T3 (Risk item 5), RDD assessment of the work-unit commits.

## Log

- **L1** (2026-12-05, usuário) — pedido original verbatim:

  > # Aprimoramento da aba de relatórios de produção
  > ## Contexto
  > Atualmente a aba de relatórios apenas lista os pedidos realizados no período. Idealmente essa aba deve apresentar os dados mais sintetizados como um dash board dessa produção. Assim sendo, ela precisa conter gráficos sumarizando as informações. Além de uma tabela com informações.
  > # Gráficos
  > Distribuição de itens ao longo do mês
  > Quantidade sumarizada de cada filamento utilizado
  > # Tabela de sumário
  > Ticket médio
  > Número de itens produzidos
  > Horas estimadas de impressão
  > # Em aberto
  > Avalie outras informações gerenciais relevantes que possam ser exibidas. Me mostre opções para que eu possa escolher
  > # Requisitos
  > Os dados brutos ainda devem poder ser baixados via csv.
  > A listagem atual ainda deve poder ser consultada mas deve ser exibida em um modal ou uma janela a parte.
  > Avaliar se é possível exportar o novo dashboard (gráficos, tabelas, etc) como pdf
  > Em caso de dúvida me apresente as soluções possíveis para que eu possa escolher.

- Decisões do usuário (2026-12-05): ticket médio **por pedido concluído**; gráficos com **Recharts via shadcn chart**; todos os indicadores extras (**receita total + receita por hora, custo de material e margem bruta, tempo médio por etapa, lead time médio, taxa de cancelamento, top orçamentos**); PDF via **impressão nativa + CSS de impressão**; distribuição **com alternância dia/semana**. Modal escolhido para a listagem (sem nova rota/janela).
- 2026-12-05: análise — o payload atual já cobre horas, filamentos agregados e etapas; faltam preço/coluna atual do ticket e preço do filamento para receita, itens produzidos e custo. `ProductionTicketReport`/`ProductionFilamentUsage` são o ponto de extensão aditivo. Recharts não está instalado; shadcn chart do registry fixa `recharts@3.8.0`.
- 2026-12-05: T1/T2 evidence — T1 RED was a compile error on the new ticket fields; GREEN `go test ./...` (64 tests). T2 RED was `ERR_MODULE_NOT_FOUND`; GREEN `npm run test:production-report`; `tsc --noEmit` clean. Commits `2ca0c2a` (T1), `b87a6e4` (T2); bindings were initially generated in class style and corrected to the project's interface style in `b88a3c7`.
- 2026-12-05: dashboard decisions implemented — produced items exclude tickets flagged `cancelled` (current stage `cancelled` system key); item distribution groups by order `completedAt`; material cost = grams × current price/kg; lead time = order duration mean/median; cancellation rate = cancelled/(completed+cancelled); top quotes limited to 5; CSV gained `ticketAgreedPrice`/`ticketCancelled` at the end (additive).
- 2026-12-05: T3 verification with the Wails MCP on the running app (user DB, read-only navigation): the seeded completed order produced ticket médio $16,08, material cost $2,86 (35 g × 81,7/kg), margin $13,22 (82,2%), revenue/hour $8,25, stage averages 46 s/2 s and the top quote row, all matching the service payload; both charts rendered SVG bars; the week toggle rebucketed to Monday starts; the modal listed the full order card and closed with Escape; an empty period rendered zero/`—` states; no horizontal overflow. Print media itself was not exercised because the native dialog blocks automation — manual PDF check pending.
- 2026-12-05: dev console showed the React 18 ref warning from the React-19-style registry dialog; fixed with `forwardRef` on overlay/content before committing T3 (`a43596a`).
- 2026-12-05: `npm audit` reports dev-only findings in the pre-existing `shadcn` → `ts-morph`/`cross-spawn` chain; recharts added no advisory.
