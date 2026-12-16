# Stack

Backend: Golang
Frontend: React + Tailwind + shadcn
App package: Wails 3

# Frontend principles

Must always use shadcn ui primitives to build ui components

# Skills

For ui design you should use `ui-ux-pro-max` `web-design-guidelines` `frontend-ui-engineering`
React and component development use should `vercel-composition-patterns` `shadcn` `vercel-react-best-practices` `api-and-interface-design`
Tailwind styling must use `tailwind-css-patterns`
Database queries creation, optmization and analyses use `sqlite-database-expert`
Wails3 development and best practices use `wails3`

# Testing

You should use the wails MCP to interact with the app and test the UI changes. Run `make dev` starts the wails3 mcp and the app.

# Code Quality

A task is only complete when `make test` and `make lint` are both green.

## Agent skills

### Issue tracker

Issues and specs live as GitHub issues in `anibaldeboni/ledger` using the `gh` CLI. See `docs/agents/issue-tracker.md`.

### Domain docs

Single-context: read the root `GLOSSARY.md` and `docs/adr/`. See `docs/agents/domain.md`.
