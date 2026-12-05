# Feature: react-19

Migração do frontend de React 18 para React 19 em 2 commits (preparação no 18.3.1 e bump para o 19), conforme plano do usuário.
Branch: `chore/react-19` · Entrega: 1 PR local, 2 commits (push/PR ficam a cargo do usuário) · Test runner: `make test` (Go + testes npm + `tsc`/build) e `make build`.

## Specs

- **S1 — Commit 1 (preparação no 18.3.1)**: `package.json`: `react` e `react-dom` para `^18.3.1`; `@types/react` e `@types/react-dom` para `^18.3`. Rodar `npm install` e conferir que o lockfile quase não muda. Nada muda em runtime.
- **S2 — Validação A (18.3, avisos de depreciação)**: `make dev`, percorrer todas as páginas de `src/pages/` e ler o console do webview. Critério: nenhum aviso do React. Issue conhecida: `tests/hooks/scenarios.mts` linha 5 faz `process.env.NODE_ENV = "production"`, o que sobrescreve qualquer `NODE_ENV` do shell; rodar em modo dev exigiria `process.env.NODE_ENV ??= "production"` no teste — mudança de repo a decidir.
- **S3 — Validação B**: `make test` verde.
- **S4 — Commit 2 (subir para o 19)**: `npm install react@^19 react-dom@^19` e `npm install -D @types/react@^19 @types/react-dom@^19`.
- **S5 — Codemods oficiais**: `npx codemod@latest react/19/migration-recipe` e `npx types-react-codemod@latest preset-19 ./src`. Saída esperada: diff só em `package.json` e `package-lock.json`, exceto o achado novo `forwardRef` em `frontend/src/components/ui/dialog.tsx:34,52` (entrou no `a43596a`, depois da base `d997796` da análise). Regra do plano: "Qualquer resultado novo precisa ser tratado antes do commit 2."
- **S6 — Dependências**: `npm ls react react-dom @types/react` — uma única cópia 19.x de cada, sem peer inválido.
- **S7 — Validação C**: `make test` verde (`tsc` incluso via `npm run build`). O teste mais provável de quebrar é `test:hooks`, por usar `tests/hooks/fake-dom.mts` (DOM falso feito à mão); separar se a causa está nos stubs do DOM ou no comportamento do React antes de mexer em `src/`. `make dev` e novo passe pelas páginas lendo o console, atenção a impressão (`test:print-time`) e idioma (`i18n`). `make build` no SO de destino.
- **S8 — Antes de mergear**: refazer a varredura `rg -n 'forwardRef|contextTypes|getChildContext|childContextTypes|componentWill|UNSAFE_|extends\s+(React\.)?(Pure)?Component|ReactDOM\.(render|hydrate|unmountComponentAtNode|findDOMNode)|findDOMNode|createFactory|react-dom/test-utils|react-test-renderer|propTypes|defaultProps|\bref=' frontend/src frontend/tests frontend/scripts`; qualquer resultado novo precisa ser tratado antes do commit 2 (ou antes do merge, para `main` que mudou).
- **S9 — Rollback**: reverter o commit 2 restaura React 18.3.1; o commit 1 é seguro por si só.
- **S10 — Fora de escopo**: migração de `forwardRef` → ref-as-prop fora do achado do `dialog.tsx`; contexto legado; refs em string; ciclo de vida legado; `propTypes`/`defaultProps`; checagem de tipos em `tests/`/`scripts/` (o `include` do tsconfig só cobre `src` e `bindings`) — follow-up separado.

## Tasks

- [ ] T1 — S1,S2,S3: preparação no 18.3.1 + validações A/B. Route: inline. Commit 1.
- [ ] T2 — S4,S5,S6,S7: bump para React 19, codemods, tratamento do `dialog.tsx`, `npm ls` e validação C. Route: inline (commit 2; `Risk: item 5` dispara verifier independente).
- [ ] T3 — S8,S9: varredura final, relatório e rollback documentado. Route: inline.

## Log

- **L1** (2026-12-05, usuário): plano "React 18 → 19 no ledger" colado integralmente, com base `anibaldeboni/ledger @ d997796`, estrutura de 1 PR/2 commits, validações A/B/C, varredura antes do merge e rollback. Autorização: "Executar plano completo (Recomendado)" — inclui tratar o `forwardRef` do `dialog.tsx` encontrado na re-verificação.
- **Verificação inicial** (2026-12-05): HEAD `b483ac6` em `master`, árvore limpa; `d997796` é ancestral de HEAD; `frontend` mudou desde a base (dashboard de relatórios de produção). `package.json` com `react`/`react-dom` `^18.2.0`, lock em 18.3.1, types 18.3.31/18.3.7; `jsx: "react-jsx"`; `createRoot` no `main.tsx`; alvos do `make test` batem com o plano. Varredura: única divergência é `React.forwardRef` em `dialog.tsx` (2 usos), que no React 19 ainda funciona, mas o codemod oficial deve reescrever para ref-as-prop.
- **Ambiente**: Node v26.10.0, npm 11.19.1, Go 1.27.1, gentle-ai 5.1.0, `node_modules` presente, RDD global on. Sem MCP wails3 neste runtime; `make dev` com inspeção de console fica como QA manual pendente.
