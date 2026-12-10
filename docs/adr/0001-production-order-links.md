# Production orders keep live quote links

Status: partially superseded by ADR 0002 for quote price, snapshot, and deletion semantics, and by ADR 0003 for the fixed completion role.

A production ticket references the current saved Orçamento, so edits remain visible in active orders, archived orders, and reports; deleting a quote is blocked while any ticket refers to it. The completion role remains tied to the initial completion stage even when its label or position changes, and that stage cannot be deleted, preserving the user's confirmed completion workflow.
