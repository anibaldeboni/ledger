# Money and rates as exact integers (int64 cents / basis points)

Status: accepted.

## Context

The app stored money and percentages as SQLite `REAL` and Go/TypeScript
`float64`. Binary floating point cannot represent decimal money exactly, and the
marketplace work needs exact price steps, caps and reverse-price boundaries
(e.g. R$ 79,99 → R$ 80,00). The user asked for one representation everywhere:
integer cents in the database, Go domain, Wails DTOs and React state, with input
masks that format the integer for display.

## Decision

- **Money** is `int64` cents (`1 BRL = 100`), stored in SQLite `INTEGER`.
- **Rates** are `int64` basis points (`1% = 100 bp`, `100% = 10000 bp`).
- Go exposes `domain.Cents` and `domain.BasisPoints`; Wails bindings generate
  TypeScript `number` aliases. JavaScript stores exact integers up to 2^53,
  which is far above any BRL cent value in this app. No `BigInt` or JSON string.
- Production-cost math keeps a finer integer intermediate (`1/10000` cent) and
  rounds to cents once, so legacy float results stay within one or two cents.
- Rounding is half-up; forward prices round to the nearest cent; reverse-price
  steps use integer comparisons.
- `CurrencyInput` and `PercentInput` hold integer state. `CurrencyInput`
  applies a live editable mask (`27,99`) while focused and formats as BRL
  (`R$ 27,99`) on blur; `PercentInput` keeps the typed text while focused and
  normalizes on blur. Parsing uses string manipulation, never `parseFloat` for
  money.
- Migration `000010_money_int64` rebuilds every affected table:
  - money `REAL * 100`, rounded;
  - decimal rates `REAL * 10000`, rounded;
  - `quotes.margin_percent` is already a percentage number, so `* 100`.
- JSON snapshots (`quotes.pricing_snapshot_json`, `sales_channels.tiers_json`)
  are converted in Go after the schema migration. Migration is idempotent via
  `schema_meta`.
- Physical quantities keep their natural representation: print time in hours
  (`float64`), weight in grams, dimensions in mm, power in watts. They are
  converted to integer intermediates inside cost math.

## Consequences

- Existing databases are migrated in place. Malformed pricing snapshots are
  preserved in `legacySnapshot` with a `migrationError`; those quotes open with a
  safe direct-channel snapshot and can be reconfigured.
- Old quotes can produce a suggested price one or two cents different from the
  previous float engine. The fee calculation at a fixed price remains within
  one cent; the differential tests pin representative cases.
- `sales_channels` remains part of phase 0 (converted to cents/bp) and is
  removed in phase 2 together with the marketplace engine migration.
- All money/percent screens use the shared mask components and display helpers.
  Any new money field must use `Cents`/`BasisPoints`, never `float64`.
