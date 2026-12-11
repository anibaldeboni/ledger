# Settings hub redesign

Objective: replace the single long Settings page with the approved overview hub plus focused drill-in sections (Proposal 3, lucide iconography, CRUD in dialogs).
Branch: `feat/settings-hub`. Delivery: local work-unit commits; push/PR pending user decision. Test runner: `make test` (frontend scenario scripts + build + `go test ./...`).

## Specs

- S1. `Settings` renders an overview hub with five cards: Printers, Energy tariffs, Filaments, Spoolman, Fixed-cost categories. Grid is one column, two at `sm`, three at `xl`. Each card is a single native `<button>`; its accessible name includes the section title.
- S2. Each card shows a live summary: printer count, tariff count, filament count (plus "{{count}} via Spoolman" when greater than zero), Spoolman status `Configured` / `Not configured` from the saved URL, category count. Zero shows the singular "None" copy; loading shows "Loading…"; a failed list shows "—".
- S3. Selecting a card opens the focused section page: a ghost "Back to settings" button with `ArrowLeft`, a `PageHeader` with the section icon, title and description, and the primary add action. Only the selected section is rendered.
- S4. Table sections use one bordered table surface. Add/edit happen in a `Dialog` titled "New {entity}" / "Edit {entity}"; delete happens in an `AlertDialog` titled "Delete {{name}}?" with the copy "This action cannot be undone." Row actions live in a `DropdownMenu` with Edit and Delete. An empty name on submit shows the inline error "Enter a name." and keeps the dialog open. The submit button is disabled only while saving.
- S5. Empty lists render the `Empty` component with the section icon, the existing empty copy as title, and a section-specific hint.
- S6. Spoolman section: URL field, labelled Save / Test connection / Import spools buttons, saved/connection/import status text, and the hint as `FieldDescription`. Import reloads the filaments list and the hub count.
- S7. Every new string exists in `pt-BR`, `en` and `es`; the i18n scenario test passes and pins the new hub keys.
- S8. Iconography: `lucide-react` only — `Printer`, `Zap`, `Spool`, `Plug`, `Tags`, with `CircleCheck`/`CircleAlert` for status. Card tile is `size-10` with a `size-5` icon; decorative icons are `aria-hidden`; status is icon + text, never color alone.
- S9. Existing CRUD semantics preserved: same fields, `parseNum(...) ?? 0`, trimmed names, list reload after every mutation, action errors shown next to the surface.
- S10. `make test` passes: frontend scenarios, `tsc` + Vite build, and `go test ./...`.
- S11. Wails MCP verification with `make dev` and an isolated `XDG_DATA_HOME`: hub renders without vertical overflow at 1400×900; all five cards navigate and return; create/edit/delete round-trip in Printers on the empty database; the Spoolman card changes to `Configured` after saving a URL.

## Tasks

- T1 — i18n keys and i18n test pin. Route: inline. Status: done. Commit: `a598271`.
- T2 — shared settings primitives, hub shell and five section modules. Route: inline. Status: done. Commit: `8f758ec`.
- T3 — `make test`, Wails MCP verification, evidence. Route: inline. Status: done.

## Log

- L1 (verbatim): "A tela de configuração da app (Settings) está com uma design inadequado para quantidade de informações apresentada, com o deslocamento vertical muito longo. Utilizando as skills `ui-ux-pro-max` `shadcn` e `webdesign-guidelines`. Apresente 3 propostas de redesenho de UI a fim de torna-la mais moderna e intuitiva ao usuário"
- L2 (verbatim): "Proposta 3 parece a mais aderente ao esperado pelos usuários. Qual iconografia vc prentende usar?"
- L3 (verbatim): "Perfeito, pode elaborar o plano e seguir para implementação, não esqueça de incluir teste direto na app via MCP rodando o `make dev`"
- Decisions: Proposal 3 approved (hub + drill-in) with lucide icons (`Printer`, `Zap`, `Spool`, `Plug`, `Tags`), whole-card buttons, forms moved to dialogs, row actions in dropdown menus, delete confirmation in an alert dialog. Production-column settings stay in the Production workspace (out of scope).
- Evidence: branch `feat/settings-hub` created from `master`.
- L4 evidence: `npm run test:i18n` RED observed before the keys (`pt-BR must translate the settings back label`), GREEN after; then plural pins added and GREEN. `npx tsc --noEmit` and `npm run build` pass. `make test` passes after adapting the hooks regression assertions to the section files (`SettingsPrinters/Tariffs/Filaments/Spoolman/CostCategories`) and the new `onImported={filaments.reload}` chain.
- L5 evidence (Wails MCP, `make dev`, `XDG_DATA_HOME=/tmp/opencode/ledger-mcp-data`): hub renders five cards at 1400×861 with `main.scrollHeight === clientHeight === 861`; at 900×561 the grid is two columns with no horizontal overflow; “Impressoras” drill-in and back work; empty-name submit keeps the dialog open, sets `aria-invalid="true"` and shows “Informe um nome.” while the save button stays enabled; create/edit/delete of “Impressora MCP” round-trips and the hub count follows (`Nenhuma` → `1 impressora cadastrada` → `Nenhuma`); “PLA MCP” filament create/delete shows the Manual badge and empty state; Spoolman save shows “URL salva.” and the hub flips to “Configurado” (then back to “Não configurado” after clearing); dark mode applies `dark` with card `rgb(19, 23, 38)`.
- L6 review assess: `gentle-ai review assess --base-ref master --committed-only` → `risk: medium`, `review_due: false`, `review_due_reason: under_budget` (the first run was `unassessable` only because of the untracked task document). No RDD transaction opened.
