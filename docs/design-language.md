# Design language

The Settings screen is the visual baseline. Shared components enforce the rules; pages should not re-implement them.

## Page shell

- Page root: `Page` (`flex flex-col gap-5`).
- Section inside a page: `PageSection` (`flex flex-col gap-4`).
- `PageHeader` owns the title, description and the page's create action; it has no outer margin.
- Search, sort and date filters sit in `ListToolbar`, below the header. The header keeps only the create CTA.

## Surfaces

- Content surface (card, table, hub tile): `rounded-xl bg-card ring-1 ring-foreground/10`.
- Standalone data table: `TableSurface` + `Table`; the surface clips the corners and the table owns horizontal scroll.
- Embedded table inside a card: `Table` inside `CardContent`.
- Loading/status placeholder: `StatePanel` (dashed). Empty list: `EmptyState` (solid border, icon, title, description). Do not use one for the other.
- Nested content inside a card uses `rounded-lg bg-muted/30`, without a second border or ring.

## Controls

- Form controls and primary actions: 44px. `Button size="lg"`, `Input`, `NativeSelect`, `Textarea` already provide it; do not add `h-11`/`min-h-11` in pages.
- Icon-only actions: `IconButton` with `size="icon-lg"` (44px). Dense inline controls (steppers) may use `icon-sm`/`icon` and an explicit compact height.
- Radius: controls and floating overlays use `rounded-lg`; content surfaces use `rounded-xl`; inner tiles/menu rows use `rounded-md`.
- Focus: one visible ring (`focus-visible:ring-3 ring-ring/50`). Do not use `outline` for controls.
- Icons: `size-4` inline, `size-5` for hub tiles, `size-6` for page/section titles. Use `data-icon` on icons inside buttons so the button padding applies.

## Actions

- Orange `cta`: commercial commitment only (create/save product, create production order, prices).
- Blue `default`: configuration and management actions (add printer/tariff/filament/category, save Spoolman URL).
- Each row exposes at most one inline primary action; secondary and destructive actions live in `RowActions`.
- Every irreversible action (delete, archive, complete-and-archive) confirms through `ConfirmDialog`. Field errors use `FieldError` under the field; page failures use `ErrorBanner`.

## Feedback

- Success: `StatusText` (success token + check).
- Informational: `StatusText` with `code="info"` or muted text.
- Errors: `ErrorBanner` for a page/action failure; `FieldError` only under the field that failed.
- Loading: `StatePanel busy` for the page; button labels use the `…` form (`Saving…`).

## Typography

- Page title: `PageHeader` h1, `text-2xl font-semibold tracking-tight`.
- Card title: `CardTitle` `text-base font-medium`; empty title: `text-sm font-medium`.
- Sub-section heading inside a card (ticket list, capability group): `h3`/`h4` `text-sm font-semibold`. These are not card titles.
- Form dialog title: `text-lg font-semibold`; confirmation dialog title: `text-base font-medium` (compact by design).
- `font-heading` is an alias of the sans family; hierarchy comes from size and weight, not a second family.

## Tables

- Header: `bg-muted/50` from the `TableHeader` primitive; do not override per page.
- Numeric columns: right-aligned with `tabular-nums`.
- Row height: 44px actions; table cells keep the primitive `p-2`.
- Actions column: `w-14` with `RowActions` right-aligned.

## Exceptions

- Production board: `text-base` and `bg-muted` on sticky header cells; the opaque background is required for sticky geometry. The board's scroll region keeps an outline focus ring because it is a landmark, not a control.
- Product-form stepper: compact `h-10!` input between `icon-sm` buttons.
- Print-only tables inside report cards keep the primitive header tint.
