# Plano de PR: correção de vulnerabilidades em anibaldeboni/ledger

Dec 5, 2026 · @Aníbal

## Contexto e achados

O risco que exige ação no `ledger` é a biblioteca padrão do Go compilada com go1.27.1; o alerta crítico do npm vem de uma ferramenta de build e não entra no binário. Os números abaixo vêm de `npm audit` (rodado neste levantamento) e de `govulncheck` (saída fornecida pelo autor do repo).

| Origem | Achado | Severidade e escopo | Correção |
| --- | --- | --- | --- |
| npm: `cross-spawn` 7.0.6, via `shadcn` → `execa` | 3 advisories de injeção de comando/argumento ([GHSA-ghv9-86vm-4v8m](https://github.com/advisories/GHSA-ghv9-86vm-4v8m), [GHSA-m6qr-m48x-3xhh](https://github.com/advisories/GHSA-m6qr-m48x-3xhh), [GHSA-w3gc-668g-rf8f](https://github.com/advisories/GHSA-w3gc-668g-rf8f)) | 1 crítica e 2 altas; afeta só Windows e só ao rodar o CLI do shadcn | Lockfile: `cross-spawn` 7.1.2 |
| npm: `minimatch` 10.2.6 → `@ts-morph/common` → `ts-morph` → `shadcn` 4.23.0 | 4 moderadas (DoS por amplificação, `escape()` incorreto) | Moderada; ferramenta de build | Lockfile: `minimatch` 11.0.10, `ts-morph` 28.0.0, `shadcn` 4.24.1 |
| Go: biblioteca padrão (go1.27.1) | 11 vulnerabilidades alcançáveis em `net/http`, `crypto/tls`, `crypto/x509` e `net/textproto`; mais 2 em pacotes importados e 2 em módulos, não chamadas | Corrigidas entre go1.27.2 e go1.27.4; a maior versão exigida é a 1.27.4 (GO-2026-6859) | Subir o toolchain para go1.27.4 |
| Go: módulos de terceiros | Nenhuma vulnerabilidade nos 15 módulos analisados | Não se aplica | Nenhum `go get` necessário |

Com `npm audit fix` aplicado em uma cópia local, o resultado foi 0 vulnerabilidades, com 45 pacotes alterados no `package-lock.json` e nenhuma mudança no `package.json`. Essa cópia foi descartada: a correção ainda não está em nenhum branch.

O `govulncheck` aponta caminhos conservadores, e alguns não fazem sentido literal (por exemplo `FormatPrintDuration` chegando em `http2`). O uso real e plausível é o cliente HTTP de `internal/spoolman/spoolman.go`, que chama `http.Client.Get`. As vulnerabilidades de servidor vêm de `application.App.Run` (Wails) e de `build/ios/scripts/deps/install_deps.go`, um script de build que não vai no app.

## Escopo e decisões

Um único PR cobre o toolchain Go, o lockfile do frontend, a reclassificação de dependências de build, o `make test` e um CI mínimo. As decisões abaixo já foram tomadas pelo autor do repo.

- **Go:** subir para 1.27.4. Nenhum módulo de terceiros é atualizado.
- **Frontend:** `npm audit fix` no lockfile, sem `--force`.
- **devDependencies:** mover para `devDependencies` as dependências cujo código não vai no `dist` final: `tailwindcss`, `@tailwindcss/vite`, `tw-animate-css` e `shadcn`. As demais ficam, porque seu código é empacotado.
- **Makefile:** incluir `npm run test:i18n` no `make test`. O script existe, passa hoje e não era executado.
- **CI:** criar o workflow; o `govulncheck` apenas alerta e não bloqueia o merge.

Fora do escopo: atualizações de versão sem alerta associado, mudanças no código da aplicação e troca de gerenciador de pacotes.

## Mudanças planejadas

1. **Toolchain Go.** Em `go.mod`, subir para 1.27.4 (a forma exata está em Pendências). No CI e em qualquer build de release, usar Go ≥ 1.27.4, porque o binário carrega a stdlib do toolchain que o compilou e não a do `go.mod`. Rodar `go mod tidy` e conferir que `go.sum` não muda sem motivo.
2. **Lockfile do frontend.** `npm audit fix` em `frontend/`. Resultado esperado: `cross-spawn` 7.1.2, `minimatch` 11.0.10, `ts-morph` 28.0.0, `shadcn` 4.24.1 e `npm audit` com 0 vulnerabilidades. O diff é só `package-lock.json`: cerca de 45 pacotes, a maioria patches de `@babel/*` (7.29.x → 7.29.17), mais `@shadcn/registry` 0.2.1 → 0.3.1 e `undici`, `socks`, `ip-address`, `systeminformation` e `brace-expansion`.
3. **devDependencies.** Mover `tailwindcss`, `@tailwindcss/vite`, `tw-animate-css` e `shadcn` em `frontend/package.json`, sem alterar os ranges, e regenerar o lockfile. Isto não corrige nenhuma vulnerabilidade: só deixa o `package.json` coerente com o uso real. O `build/Taskfile.yml` roda `npm install` sem `--omit=dev`, então o build não é afetado.
4. **Makefile.** Acrescentar `npm run test:i18n` à linha de testes do frontend em `make test`.
5. **CI (`.github/workflows/ci.yml`).** O repo não tem `.github/`. Jobs propostos:
   - Go: `actions/setup-go` com `go-version: '1.27.4'` fixado explicitamente, `go test ./...` e `govulncheck` com `continue-on-error: true`, para alertar sem bloquear.
   - Frontend: `npm ci`, os 7 scripts de teste, `npm run build` e `npm audit --audit-level=high` sem `--omit=dev`, para que a reclassificação do item 3 não esconda alertas.
   - Dependências nativas do Wails no runner Linux (GTK/WebKit), a descobrir ao rodar o job pela primeira vez.

## Testes e validação

O baseline do frontend foi medido antes de qualquer mudança: os 7 scripts de teste e o `build` passam. O lado Go não tem baseline, porque o ambiente deste levantamento tinha Go 1.24.7 e sem acesso ao proxy de módulos; todo o lado Go precisa ser validado na máquina do autor ou no CI.

| Etapa | Comando | Critério de aceite |
| --- | --- | --- |
| Go: build e testes | `PATH=/usr/bin:/bin:$PATH go test ./...` | Passa com go1.27.4 (há 7 arquivos de teste fora do frontend) |
| Go: vulnerabilidades | `govulncheck ./...` | Zero achados de stdlib; os caminhos de `build/ios` e `build/android` podem gerar ruído e merecem escopo próprio no CI |
| Frontend: testes | `test:i18n`, `test:quotes`, `test:production-board`, `test:production-report`, `test:hooks`, `test:print-time`, `test:theme` | Todos com saída 0 |
| Frontend: build | `npm run build` | Passa; o aviso de chunks acima de 500 kB já existe hoje |
| Frontend: segurança | `npm audit --audit-level=high` | 0 vulnerabilidades |
| Instalação limpa | `rm -rf node_modules && npm ci` e depois `npm run build` | Confirma que o lockfile e a reclassificação de dependências são consistentes |
| Aplicação | `make dev` e fluxo que consulta o Spoolman | Listagem de spools e filamentos funciona; é o caminho que usa `http.Client` |
| Windows | `make build-windows` | Binário gerado com go1.27.4; cobre também a vulnerabilidade de `os` específica de Windows |

Se o `make test` passar após incluir o `test:i18n`, ele passa a ser o gate local único.

## Riscos e pontos de atenção

- **Build de release com Go antigo.** Corrigir o `go.mod` não basta: um binário compilado com go1.27.1 continua vulnerável. O toolchain mínimo deve estar fixado no CI e documentado para quem faz o build local.
- **Saltos de major em dependências transitivas.** O `npm audit fix` leva `minimatch` 10 → 11 e `ts-morph` 26 → 28 dentro do CLI do shadcn. Se o `shadcn` for usado via `npx shadcn add`, vale rodar um `add` de teste depois do PR, porque nenhum script do repo exercita o CLI.
- **Reclassificação não é correção.** Com `npm audit --omit=dev`, os alertas do shadcn deixariam de aparecer. O CI usa o `audit` completo justamente por isso.
- **`govulncheck` com ruído.** O comando varre também scripts em `build/ios` e `build/android`, que não fazem parte do app. Se o alerta ficar poluído, restringir os pacotes alvo no CI (por exemplo `.` e `./internal/...`).
- **CI novo no Linux.** O Wails depende de bibliotecas do sistema (GTK/WebKit). O primeiro job pode falhar por falta delas, e isso não indica regressão do PR.
- **Criticidade do alerta de `cross-spawn`.** A injeção só afeta Windows e só no CLI do shadcn. O ganho real de segurança do PR está no toolchain Go, então o texto do PR deve dizer isso.

## Commits, descrição do PR e rollback

Branch sugerido: `chore/security-deps`. Cinco commits, um por mudança, para que cada um possa ser revertido sem afetar os outros.

1. `chore(go): update toolchain to go1.27.4`
2. `chore(frontend): fix audited vulnerabilities in lockfile`
3. `chore(frontend): move build-only dependencies to devDependencies`
4. `chore: run test:i18n in make test`
5. `ci: add workflow with go test, govulncheck (warn only) and frontend checks`

A descrição do PR deve trazer:

- Os advisories tratados, com a ressalva de que o ganho principal está no toolchain Go e de que o alerta crítico do npm afeta só o CLI do shadcn no Windows.
- A saída do `npm audit` antes (5 vulnerabilidades, 1 crítica) e depois (0).
- O resultado do `go test ./...`, do `govulncheck ./...` e do `make test`.
- Quais verificações manuais foram feitas (`make dev` com Spoolman, `make build-windows`).

Rollback: reverter o commit correspondente. Os commits 2 e 3 mexem só em `package.json` e `package-lock.json`; o commit 1 muda só a versão em `go.mod`.

## Pendências e o que não foi verificado

- [ ] Definir a forma da mudança em `go.mod`: linha `toolchain go1.27.4` (mantém `go 1.26.0` como mínimo de linguagem) ou `go 1.27.4` (exige 1.27.4 de quem compilar). A recomendação é `toolchain`, mas a escolha cabe ao autor do repo.
- [ ] Confirmar se `@fontsource-variable/geist` fica em `dependencies`. Ele só é importado no CSS, mas os arquivos `.woff2` das fontes acabam no `dist`, então o plano o mantém onde está.
- [ ] Rodar o plano em um ambiente com Go 1.27.4 e acesso ao proxy de módulos: nenhuma etapa Go foi executada neste levantamento.
- [ ] Executar `make test` completo depois do `npm audit fix`: o baseline foi medido antes dele, e o resultado do `npm audit fix` foi verificado só pelo `npm audit` (0 vulnerabilidades), não pelos testes.
- [ ] Vincular a conta GitHub a esta sessão, se o branch e o PR devem ser criados daqui: hoje o repo só pode ser lido.
- [ ] Não verificado: se o Wails abre alguma porta de rede ao usar o app, o que define o peso real das vulnerabilidades de servidor HTTP.
- [ ] Não verificado: a lista de alertas do Dependabot no GitHub, que não foi acessível. Os números de npm vêm de `npm audit` e podem diferir dela.

## Verificação pré-execução (5 dez 2026)

Ambiente: go1.27.1 local (asdf) + go1.27.4 baixado via proxy; Node 26.10.0 / npm 11.19.1; wails3 v3.0.0; docker presente; `gh` ausente.

### Pendências resolvidas

- **Go 1.27.4 e proxy:** `GOTOOLCHAIN=go1.27.4 make test` passou: 64 testes Go em 7 pacotes, 7 scripts do frontend e `build`. `govulncheck ./...` com 1.27.1 lista 11 achados (GO-2026-6859 etc.); com 1.27.4 retorna **No vulnerabilities found**.
- **Forma do `go.mod`:** validadas em cópia do repo. `go 1.27.4` baixa/usa 1.27.4 com `GOTOOLCHAIN=auto`, falha alto com `GOTOOLCHAIN=local` e Go 1.27.1, e `go mod tidy` não altera `go.sum`. `toolchain go1.27.4` com `go 1.26.0` também funciona, mas `GOTOOLCHAIN=local` + Go 1.27.1 compila em silêncio com a stdlib vulnerável.
- **`@fontsource-variable/geist`:** importado só em `frontend/src/styles.css`; o build gera 5 `.woff2` em `dist/assets`, então fica em `dependencies`.
- **`npm audit fix`:** aplicado em cópia: 0 vulnerabilidades, `package.json` intacto, 46 pacotes com versão alterada (não 45) — `cross-spawn` 7.1.2, `minimatch` 11.0.10, `ts-morph` 28.0.0, `shadcn` 4.24.1, `@ts-morph/common` 0.29.1.
- **Pós-fix em cópia limpa:** `npm ci` + os 7 scripts + `npm run build` passam; `npm audit` = 0.
- **devDependencies:** mover os 4 pacotes regera o lockfile com 286 flags `dev` alteradas e **0** mudanças de versão; `npm ci`, `build` e `test:i18n` passam.
- **Wails sem porta:** o app desktop usa o scheme virtual `wails://localhost`; `net.Listen` só aparece no CLI (`dev`/`mcp`, 127.0.0.1). A exposição real é o cliente HTTP de `internal/spoolman`.
- **GitHub:** `gh` não está instalado; `git push --dry-run origin master` autentica por SSH. Criar branch e push funcionam; abrir PR exige instalar/autenticar `gh` ou usar a UI.
- **Dependabot:** segue inacessível sem autenticação GitHub; `npm audit` confirma 5 (1 crítica, 4 moderadas).

### Achados que mudam a execução

1. **CI: `main.go` embute `frontend/dist`** (`//go:embed all:frontend/dist`). `go test ./...` falha em checkout limpo sem o build do frontend. O job Go precisa do `dist` (artifact do job frontend) ou de `npm ci && npm run build` antes do `go test`.
2. **`make test` em clone limpo** falha pelo mesmo motivo, porque roda `go test` antes do build do frontend. Para ser o gate local único de verdade, o build do frontend precisa vir antes (ou um guard que o gere).
3. **Deps Linux do CI (Ubuntu 24.04+):** `build-essential pkg-config libgtk-4-dev libwebkitgtk-6.0-dev` (stack GTK4/WebKitGTK 6.0 padrão do Wails v3).
4. **Node do CI:** os testes usam `--experimental-strip-types` (Node ≥ 22.6); usar Node 26 (igual ao local, validado) ou 24 e confirmar o flag no primeiro run.
5. **`govulncheck` em 1.27.4 não teve ruído** de `build/ios`/`build/android`; manter `./...` e restringir só se aparecer.
6. **`make build-windows` não precisa de mingw:** Windows não exige CGO no Wails v3; docker está presente. Não executado neste levantamento.
7. **Diff da reclassificação é maior que o previsto:** ~286 flags `dev` no lockfile, sem mudança de versão.

### Decisão do autor

`go.mod`: **`go 1.27.4`** (hard requirement), escolhido em 5 dez 2026; o módulo é um app e o objetivo é impedir build silencioso com toolchain vulnerável (`toolchain go1.27.4` mantém `go 1.26.0`, mas é ignorado por `GOTOOLCHAIN=local`).

## Execução (5 dez 2026)

Branch `chore/security-deps`, 5 commits:

| Commit | Mudança |
| --- | --- |
| `7be6bde` | `chore(go): update toolchain to go1.27.4` — `go.mod` com `go 1.27.4`; `go.sum` inalterado |
| `bafc39b` | `chore(frontend): fix audited vulnerabilities in lockfile` — `npm audit fix`, só lockfile |
| `8bb98fe` | `chore(frontend): move build-only dependencies to devDependencies` — 4 pacotes, lock regenerado |
| `c2339c7` | `chore: run test:i18n in make test` — i18n + build do frontend antes do `go test` |
| `5ef90f4` | `ci: add workflow with go test, govulncheck (warn only) and frontend checks` |

Verificações executadas:

- `make test`: exit 0 (7 scripts + build + 64 testes Go em 7 pacotes), inclusive com `frontend/dist` removido antes.
- `govulncheck ./...` com go1.27.4: **No vulnerabilities found**.
- `npm audit`: **0 vulnerabilidades**; versões: cross-spawn 7.1.2, minimatch 11.0.10, ts-morph 28.0.0, shadcn 4.24.1.
- `npm ci` + build em instalação limpa: OK.
- `make build-windows`: exit 0; `bin/ledger.exe` construído com go1.27.4.
- CI: YAML válido; workflow ainda não executado (roda no push/PR).
- Não executado: `make dev` + fluxo Spoolman (exige instância e UI); push/PR (decisão do autor).
