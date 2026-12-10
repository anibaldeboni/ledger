# Production stages declare capabilities instead of fixed system keys

Status: accepted. Supersedes the fixed completion role described in ADR 0001.

## Context

Kanban stages used a seeded, unique `production_columns.system_key` (`todo`,
`in_production`, `printed`, `completed`, `cancelled`) to drive behavior. Users
could rename and reorder stages but could not decide which stage starts a
ticket, marks filaments, counts as cancelled, or completes an order. The key was
also a second source of truth next to the visible stage configuration.

## Decision

A stage declares four independent boolean capabilities:

| Capability | Behavior | Cardinality |
| --- | --- | --- |
| `is_entry` | New tickets enter this stage. A ticket can be removed from an order only while it is here with no history in another stage. | Exactly one visible stage; never deletable, only reassigned. |
| `counts_as_cancelled` | Tickets currently here are excluded from the order total and reported as cancelled. | Zero or more. |
| `marks_filaments_printed` | Entering here marks every estimated filament of the ticket as printed, idempotently. Leaving does not revert the marks. | Zero or more. |
| `completes_order` | When every ticket of an order is in stages with this capability, the app offers to complete the order. | Zero or more; optional. |

The entry invariant is enforced by the store transaction and by a partial
`UNIQUE` index on `(is_entry)` for visible rows. The other capabilities are
combinable; only the entry stage is mandatory. There is no stage type or role
enum.

## Movement semantics

- Moving into `marks_filaments_printed` marks filaments; moving out keeps them.
- Moving into `counts_as_cancelled` stores the optional cancellation note
  (`production_tickets.cancellation_note`, trimmed, empty allowed). The note is
  preserved between cancelled stages, including when the move carries no new
  note, and is cleared when the ticket leaves every cancelled stage.
- A completed order stays completed while tickets move into stages with
  `completes_order`; those transitions are recorded with zero duration so the
  report stays valid. Moving a ticket into a stage without `completes_order`
  reopens the order, as resuming production did before.
- When no stage has `completes_order`, completing an order is a manual action.
- Cancellation is a *current position*, not an immutable fact: moving a ticket
  out of every cancelled stage un-cancels it. The cancellation note describes
  the current cancellation and is not an audit log.

## Migration mapping

Migration `000006` rebuilds `production_columns` without `system_key` and
backfills the shipped stages: `todo → is_entry`, `printed →
marks_filaments_printed`, `completed → marks_filaments_printed +
completes_order`, `cancelled → counts_as_cancelled`, `in_production` and custom
stages → no capability. A legacy board whose To-do stage was deleted promotes
its first visible stage to entry; a board with no visible stage gains a default
entry stage. Migration `000007` adds the cancellation note. Down migrations are
best-effort and are exercised by the rollback test; applied migrations are never
edited.

## Consequences

- Renaming, reordering, adding, and deleting stages never changes behavior.
- Capability edits apply to the ticket's current position: changing
  `counts_as_cancelled` on an occupied stage reinterprets its current tickets,
  totals, and reports. This matches the previous mode, where the same columns
  were fixed.
- The cancellation note is lost for a ticket that leaves the cancelled stage
  and is cancelled again without a new note; only the current reason is stored.
- The report cancelled flag and the order total read the ticket's current
  stage, not its stage history.

## Rejected alternatives

- **Stage type enum (`TODO` / `GENERAL` / `DONE`)**: one dimension cannot express
  independent behaviors (an intermediate printed stage that marks filaments),
  forces an arbitrary intermediate stage, and conflates cancellation with a
  flow position. `cancelled` would have to become a fourth type anyway.
- **State machine with explicit transitions**: the most expressive option, but
  it adds a transition table, an N×N settings UI, and validation for a need
  (blocking stage jumps) this app does not have. Capabilities cover the
  requested behavior with one boolean column per behavior.

## Adding a future capability

1. Add an additive migration column with a default and any constraint.
2. Add the field to `domain.ProductionColumn` and select/scan it in the store.
3. Apply the behavior at the single place that owns it (move, report, totals)
   and enforce cardinality in the store transaction.
4. Expose it in the Kanban settings screen with a visible explanation, and add
   the label, description, and any error message to the three locales.
5. Add store tests for the behavior and cardinality, update the board/report
   tests, and extend this table and `GLOSSARY.md`.
6. Give the capability a clear name for the current-position semantics; if the
   behavior must be historical, store it on the ticket or a dedicated event,
   not on the stage.
