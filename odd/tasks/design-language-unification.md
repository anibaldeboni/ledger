# Feature: design-language-unification

Unify the Ledger UI on the Settings-screen design language: one control scale, one surface recipe, one page rhythm, one action hierarchy, and one feedback model, without changing domain behavior.

Branch: `refactor/design-language-unification` · Delivery: `ask-on-risk` (forecast ~1,300 authored lines, 4 work-unit commits; push/PR remain the user's decision) · Test runner: `make test`; focused: `cd frontend && npm run test:theme && npm run test:quotes && npm run test:production-board && npm run test:production-report && npm run test:hooks && npm run test:i18n && npm run build`.

## Specs

- **S1 — Settings is the visual baseline.** Surfaces use `rounded-xl bg-card ring-1 ring-foreground/10`; page headers use the shared `PageHeader`; section headers carry a `size-6` muted icon; tables live in a flush bordered surface with a `bg-muted/50` header; numeric cells are right-aligned with `tabular-nums`.
- **S2 — One control scale.** Form controls and primary actions are 44px; `Button size="lg"` is 44px and `size="icon-lg"` is 44px; `Input` and `NativeSelect` share one height and `rounded-lg` radius; page-level `h-11`/`min-h-11`/`size-11` workarounds are removed. Dense inline controls (steppers, row icon buttons at ≤36px) are named exceptions.
- **S3 — One page shell.** Every page root uses the shared `Page` rhythm (`flex flex-col gap-5`), sections use `PageSection` (`gap-4`), and `PageHeader` no longer owns a bottom margin. Search/sort/date filters sit in a shared `ListToolbar`; the header keeps only the page's create CTA.
- **S4 — One feedback model.** Page-level failures use `ErrorBanner` (Alert + icon); field failures use `FieldError` under the field. Empty lists use `EmptyState` (icon, title, description); `StatePanel` is reserved for loading and selection placeholders. Success feedback uses `StatusText` with the success token; informational feedback uses muted text.
- **S5 — One action hierarchy.** Orange CTA is reserved for commercial commitment (create/save quote, create production order, prices). Configuration actions use the blue primary. A row exposes at most one inline primary action plus an overflow menu for secondary/destructive actions. Every irreversible action (delete, complete-and-archive, archive) confirms through `ConfirmDialog`.
- **S6 — Screen migration preserves behavior.** Quotes pagination/search/sort, QuoteForm calculations/validation, Board drag-and-drop/sticky geometry, stage reordering/capabilities, archive/report data, and Settings CRUD persistence remain unchanged. Production tab labeled "Configurações" is renamed "Etapas" to stop colliding with the global Settings screen.
- **S7 — Accessibility and copy.** Icon-only buttons keep accessible labels/tooltips; focus uses one visible ring language; Dialog close copy is localized; icon sizes and `data-icon` usage follow the shared button contract.
- **S8 — Proof.** `make test` passes; scenario tests that pin the changed structure are updated intentionally; visual check via `make dev` covers light/dark, pt/en/es, 700px, keyboard focus, Board DnD/sticky, and QuoteForm with many plates.

## Tasks

- [x] T1 — S1-S4 — inline — foundation: primitives (Button/Input/NativeSelect/Table/Dialog/transition/focus), shared `Page`/`ListToolbar`/`TableSurface`/`EmptyState`/`ErrorBanner`/`ConfirmDialog`/`StatusText`/`RowActions`, remove legacy base input/select CSS. Commit `2fe4dba`.
- [x] T2 — S3-S6 — inline — migrate Quotes and QuoteForm (toolbar, table surface, row menu, delete confirmation, empty/error states, editable-grid tables, CTA rule). Commits `8a5f26f` (Quotes) and `805426e` (QuoteForm).
- [x] T3 — S3-S6 — inline — migrate ProductionBoard, ProductionLane, ProductionStageManager, ProductionWorkspace (surface, header tint, archive confirmation, row actions, tab rename, status). Commit `84d677f`.
- [x] T4 — S4-S6 — inline — migrate ProductionArchive, ProductionReports, ProductionReportSummary/Charts/OrderCard (empty states, card anatomy, table header, section headings). Commit `84d677f`.
- [x] T5 — S2-S6 — inline — migrate Settings sections, Spoolman, App nav (error banners, dialog widths, Spoolman card/action hierarchy, nav item component). Commit `2fe4dba`.
- [ ] T6 — S8 — inline — update pinned scenario tests, run `make test`, visual check via `make dev`, record evidence and commits.

## Log

### L1 — 2026-12-11 — User request (verbatim)

```text
pode implementar o plano
```

The approved plan is the design-language audit delivered in the preceding turn: Settings as baseline, findings P0/P1/P2, and the four-phase correction plan.

### L2 — 2026-12-11 — Accepted decisions

- Orange CTA = commercial commitment; blue primary = configuration/management. Spoolman "Salvar" becomes primary; "Importar" becomes outline.
- Row actions: inline only for one primary action; secondary/destructive actions go to the overflow menu.
- All irreversible actions confirm, including archiving an order.
- Empty state = icon + title + description; no duplicate CTA when the header already offers it.
- Controls and primary actions 44px; icon row actions 44px; dense inline controls 32px as named exceptions.
- Production "Configurações" tab becomes "Etapas".

### L3 — 2026-12-11 — Baseline evidence

- Settings hub: `Settings.tsx:43,76,156`; shared CRUD: `settings-shared.tsx:40-130`; section header/table/dialog: `SettingsPrinters.tsx:125-300`.
- Divergences: input 32px vs select 44px (`input.tsx:10`, `native-select.tsx:9`), 58 `h-11`/`min-h-11` workarounds, `border` vs `ring` surfaces (`Quotes.tsx:236`, `ProductionBoard.tsx:465`), three destructive patterns, three empty-state levels, orange CTA without a rule.
- Predecessor features: `tailwind-styling-standardization` and `shadcn-primitives-refactor`; this feature finishes their contract instead of replacing it.

### L4 — 2026-12-11 — Foundation and Settings work unit

Commit `2fe4dba` (`refactor(ui): establish shared design foundations`), 461 insertions / 230 deletions. Added `Page`/`PageSection`/`ListToolbar`, `TableSurface`, `EmptyState`, `ErrorBanner`, `ConfirmDialog`, `StatusText`, `RowActions`; moved the control scale into the primitives (44px inputs/selects/primary actions/icon-lg, one radius, table header tint, localized dialog close, explicit transitions); migrated the five Settings sections, Spoolman and the app navigation. Removed the legacy base `input, select` styling and updated `test:theme` to pin the primitive contract.

### L5 — 2026-12-11 — Quote screens work units

- `8a5f26f` (`refactor(ui): migrate quote list to shared surfaces`): search moved into the toolbar, `TableSurface`/`EmptyState`/`ErrorBanner`, Send kept as the single inline row action, edit/delete moved to `RowActions`, delete routed through `ConfirmDialog`. `test:quotes` and `test:hooks` updated to pin the new structure.
- `805426e` (`refactor(ui): migrate quote form to shared tables and controls`): filament and fixed-cost editors use the `Table` primitives inside `TableSurface`, all controls use the 44px scale, page errors use `ErrorBanner`, calculating/status use `StatusText`, sticky bar hidden on print.

### L6 — 2026-12-11 — Production work unit

Commit `84d677f` (`refactor(ui): migrate production workspace to shared surfaces`), 184 insertions / 224 deletions. Board surface uses `TableSurface`; empty/error states unified; lane action buttons and row icon actions use the 44px scale; the stage row uses the shared ring surface and focus ring; archive now opens `ConfirmDialog`; the workspace tab is "Etapas"; reports and archive use `EmptyState`/`ErrorBanner`. `test:production-board` updated, including the archive-confirmation assertions.

### L7 — 2026-12-11 — Verification

- `make test`: all 8 frontend scenario suites, `tsc && vite build`, and `go test ./...` (76 tests, 7 packages) passed.
- `make dev` + Wails MCP, light and dark, 1400px and 700px:
  - Quotes: search/controls 44px, table surface 14px, row Send + menu, menu items Editar/Excluir, confirmation buttons 44px.
  - Settings: hub cards 14px; printer dialog inputs 44px, footer buttons 44px, close target 36px; Spoolman card title and primary Save / outline Test+Import.
  - Production: workspace tabs 44px, board surface 14px with ring, lane actions 44px, tab "Etapas".
  - QuoteForm: all inputs/selects 44px, nested editor tables, sticky summary bar visible at 700px; no horizontal page overflow.
- No domain data was mutated during visual checks (no delete/complete/archive executed); the archive confirmation path is covered by the source assertions in `test:production-board`.
- **Risk: none** — presentation-only changes; no data, security, public contract, concurrency or delivery changes.

### L8 — 2026-12-11 — Native assessment

`gentle-ai review mode status` reports RDD on (global). `gentle-ai review assess --cwd . --agent opencode --base-ref 81859fc --committed-only --json` reports `risk: medium`, `review_due: false`, `review_due_reason: under_budget` (45 changed paths, 1,891 changed lines). No review lifecycle was started; the candidate remains pending against `81859fc`. No push or PR was performed.
