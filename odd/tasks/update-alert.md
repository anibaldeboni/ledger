# Update available alert

Objective: check the project's latest stable GitHub release at startup through the Go backend and show a localized warning card in the sidebar footer; clicking it opens the release page in the default browser.
Branch: `feat/update-alert`. Delivery: local work-unit commits; push/PR pending user decision. Test runner: `make test` (frontend scenario scripts + build + `go test ./...`) and `make lint`.

## Specs

- S1. `LedgerService.CheckForUpdate` runs the whole version check in Go: `GET https://api.github.com/repos/anibaldeboni/ledger/releases/latest` (stable only; drafts and prereleases excluded), timeout ~5s, bounded response body, errors swallowed as not-available. It compares the running version with `tag_name` using `github.com/hashicorp/go-version` (direct dependency) and returns `{available, version, url}` where `url` is the release `html_url`. Only a strictly newer latest version is available; equal, older, invalid, missing URL, HTTP/network/JSON failures return the zero Info.
- S2. Version stamping: production builds (Linux, Windows, macOS, build:server) inject the version from the exact git tag via `-ldflags "-X main.version=vX.Y.Z"`; builds without an exact tag (dev, tests) keep `dev` and `CheckForUpdate` returns not-available without any HTTP request.
- S3. Startup trigger and UI contract: `App` mounts and asynchronously calls the Go binding once; the frontend only displays the result. There is no error banner, retry, dismissal, persistence, or Settings entry; the card stays for the session and the check runs again only on the next app start.
- S4. The warning card lives in the sidebar footer above the theme/language controls (full width; in the narrow top-bar layout it sits below the horizontal nav row). It uses the shadcn `Alert` primitive with `TriangleAlert` and warning styling, is a single focusable clickable `<button>`, keeps the text on one line with `truncate` so it never truncates/overflows the sidebar, and has a tooltip shown on hover and keyboard focus with the version and click instruction. Its accessible name includes the version and click instruction.
- S5. Clicking the card opens the backend-provided release URL in the default browser via `Browser.OpenURL` from `@wailsio/runtime`.
- S6. Every new string exists in `pt-BR`, `en`, and `es`: alert label exactly `"Nova versão"` / `"New version"` / `"Nueva versión"`; tooltip exactly `"Versão {{version}} disponível — clique para abrir no navegador"` / `"Version {{version}} available — click to open in your browser"` / `"Versión {{version}} disponible — haz clic para abrirla en el navegador"`.
- S7. Go tests cover the version-check rules and failure paths with `httptest`; frontend tests pin the i18n keys and sidebar card contract; `make test` and `make lint` pass.

## Tasks

- T1 — Backend: version stamping, updatecheck package, service method, Go tests, bindings. Route: inline. Status: done. Commit: `36ac92f`.
- T2 — Frontend: i18n keys, warning card, sidebar integration, test pins. Route: inline. Status: done. Commit: `a680550`.
- T3 — Verification: `make test`, `make lint`, independent verifier (Risk item 5), evidence. Route: inline. Status: pending.

## Log

- L1 (verbatim): "Quero uma nova feature que alerta sobre novas versões. Quando o app inicia ele deve chamar de forma async a página de releases do github do projeto caso haja uma nova versão deve ser exibido no menu lateral um card de warning alertando sobre a nova versão. ao clicar no card a página da ultima versão disponível é aberta no navegador padrão do computador. A lógica de verificação de versões deve ficar no backend em go, o front só exibe, a lib go-version pode ser uma boa solução para comparação de versões"
- L2 (verbatim): "Concordo com tudo. Exceto na Q4 o texto do Alert deve ser curto para não truncar ou overflowing. Se necessário use tooltip para dar mais detalhes"
- L3 (verbatim): "pode implementar"
- Decisions from grilling: version injected via ldflags from exact tag, dev builds skip check; stable releases only via `/releases/latest`; frontend triggers `CheckForUpdate` asynchronously on mount and backend does HTTP + comparison; card label kept short, tooltip carries version and click instruction (Q4 adjusted per L2); card in sidebar footer above theme/language; failures silent, no dismissal/persistence/manual check; click opens backend `html_url` with `Browser.OpenURL`.
- Evidence: branch `feat/update-alert` created from `master`.
- L4 evidence (T1): RED `go test ./internal/updatecheck` — `TestLatestReportsNewerRelease` failed with zero Info before implementation; GREEN 15 tests passed after. `go test ./...` passed (217 tests, 8 packages). `go mod tidy` moved `github.com/hashicorp/go-version v1.9.0` to the direct require block without changing `go.sum`. `wails3 generate bindings -clean=true -ts -i` generated `LedgerService.CheckForUpdate` and the `updatecheck.Info` model. `wails3 task -dry` showed `-ldflags="-w -s -X main.version=dev"` for Linux, Windows, macOS and `build:server` on the untagged HEAD; `go tool golangci-lint run ./...` reported 0 issues.
- Risk: item 5 (release build version stamping in Taskfiles and direct dependency promotion).
- L5 evidence (T2): RED `npm run test:i18n` failed with missing `update` catalog (`TypeError` reading `alert`), and RED `npm run test:layout` failed with `ENOENT` for `frontend/src/components/update-alert.tsx`. After adding the three locale keys, the `UpdateAlert` component and the sidebar footer integration: both scenario tests pass, `npx tsc --noEmit` passes, and `npm run build` passes. Full `make test` is green (frontend scenarios + build + `go test ./...`) and `make lint` reports 0 issues. Wails MCP tools are not exposed by this runtime, so live UI verification is pending an available MCP session.
