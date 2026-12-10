# UI preferences live in localStorage; domain data lives in SQLite

Status: accepted.

## Context

Several screens persist UI preferences: theme, language, the quote page size,
and the quote and production order sorting. These are per-machine, cheap to
recreate, and the theme must be applied before React renders to avoid a flash of
the wrong palette. Domain data (prices, tariffs, stages, tickets) has different
requirements: it is durable, transactional, and shared with the Go backend.

Using the database for the theme would force an asynchronous read before the
first paint. Using localStorage for domain data would hide it from the backend
and risk losing it with the WebView profile.

## Decision

UI preferences are stored in `window.localStorage` through
`frontend/src/lib/prefs.ts`:

| Preference | Key | Values | Default |
| --- | --- | --- | --- |
| Theme | `ledger-theme` | `light`, `dark`, `system` | `system` |
| Language | `ledger-language` | `pt-BR`, `en`, `es` | `pt-BR` |
| Quote page size | `ledger-quotes-page-size` | `10`, `25`, `50`, `100` | `25` |
| Quote sort | `ledger-quotes-sort` | `<key>:<dir>` | `updated:desc` |
| Production order sort | `ledger-production-order-sort` | `<key>:<dir>` | `updatedAt:desc` |

Rules:

- Keys are namespaced with `ledger-` and live in `prefKeys` only.
- Every read is validated by a `parse*` function that returns a typed default
  for missing, malformed, or legacy values; a format change must stay parseable.
- Every read and write tolerates unavailable storage and resolves it through
  `prefStorage()`; losing a preference must never break the session, and pages
  never touch `window.localStorage` directly.
- `system` follows `prefers-color-scheme` until the first explicit choice. The
  inline script in `index.html` applies the same rule before the bundle loads.
- Anything that must survive a WebView profile reset, be shared across machines,
  or be read by the backend belongs in SQLite instead.

## Consequences

Preferences can be lost when the webview profile is cleared; this is accepted
because they cost one click to restore. Adding a preference means one entry in
`prefKeys`, one parse function, and one test, not a new storage mechanism.
Domain data continues to use migrations and transactions.
