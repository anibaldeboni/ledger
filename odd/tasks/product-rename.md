# Feature: product-rename

Renomear a entidade Orçamentos (`Quotes`) para Produtos (`Products`) na UI, componentes e demais códigos, como primeiro passo do refactoring que separa produto de orçamento.
Branch: `refactor/products-rename` · Estratégia de entrega: branch local com commits por unidade de trabalho; push/PR a cargo do usuário.
Test runner: `make test` (frontend scripts + `go test ./...`).

## Specs

- **S1 — Renomear Orçamentos (Quotes) para Produtos (Products)**: pedido do usuário: "Para iniciar devemos resolver um equivoco criado inicialmente ao nomear a entidade Orçamentos (Quotes) que agora entendo que esse conjunto na verdade deveria chamar-se Produtos (Products). Estabeleça um plano para renomear a UI, os componentes e demais códigos que referenciem Orçamentos". Aprovação do plano: "pode seguir para implementação".
- **S2 — Contrato de nomes**: Quote/Quote* → Product/Product*; UI pt-BR Orçamento(s) → Produto(s), en Quote(s) → Product(s), es Presupuesto(s) → Producto(s); campos `quoteId`/`quoteName` → `productId`/`productName`.
- **S3 — Schema SQLite (assumption confirmada pelo plano)**: nova migration `000012_rename_quotes_to_products` renomeia tabelas (`quotes`→`products`, `quote_filaments`→`product_filaments`, `quote_fixed_costs`→`product_fixed_costs`), colunas `quote_*`→`product_*` e índices; migrations 000001–000011 permanecem intactas; dados preservados.
- **S4 — Bindings Wails**: regenerar `frontend/bindings` via task `generate:bindings`, sem edição manual.
- **S5 — Fora de escopo**: criar a futura entidade de orçamento/budget; reescrever migrations antigas, ADRs históricos ou `odd/tasks` históricos; push/PR.
- **S6 — Verificação**: `make test` verde; teste de upgrade da migration preservando dados; auditoria de resíduos `quote|orçamento|presupuesto` fora de artefatos históricos.

## Tasks

- [x] T1 — S1–S3: renomear `internal/domain` e `internal/store`, criar migration 000012 e atualizar testes Go. (inline) — commit 07a2b04
- [x] T2 — S1,S2,S4: renomear serviços Wails (`services.go`, `production_services.go`), testes e regenerar bindings. (inline) — commit 07a2b04
- [x] T3 — S1,S2: renomear frontend (páginas, libs, componentes, testes, prefs, scripts) e i18n nos 3 locales. (inline) — commit 07a2b04
- [x] T4 — S6: docs (GLOSSARY, README, design-language), teste de upgrade, `make test` e auditoria final. (inline) — docs commit `dd28e24`

## Log

- **L1** (2026-12-15, usuário): "Vou iniciar um refactoring da app Para separar o que é produto do que é um orçamento. Para iniciar devemos resolver um equivoco criado inicialmente ao nomear a entidade Orçamentos (Quotes) que agora entendo que esse conjunto na verdade deveria chamar-se Produtos (Products). Estabeleça um plano para renomear a UI, os componentes e demais códigos que referenciem Orçamentos"
- **L2** (2026-12-15, usuário): "pode seguir para implementação"
- Decisão aceita do plano: renomear schema SQLite via migration 000012 (opção recomendada); históricos não reescritos; preferências localStorage renomeadas para `ledger-products-*`.
- **L3** (2026-12-15): implementação executada. Evidência: `make test` verde (frontend: i18n, prefs, products, production-board, production-report, hooks, print-time, fiscal, reverse, theme, build; Go: ledger, internal/domain, internal/spoolman, internal/store). `wails3 generate bindings -clean=true -ts -i` regenerou bindings sem resíduos `quote`. Migration 000012 exercitada para cima em bancos legados v3/v9/v11 pelos testes de store e para baixo no teste de rollback das migrations de produção. Auditoria de resíduos sem identificadores/UI antigos; referências restantes apenas em migrations históricas (000001–000011), testes de schemas legados, ADRs e odd/tasks antigos.
- Risk: item 1 (migration renomeia schema persistido renomeando tabelas/colunas/índices; dados preservados e cobertos por testes de upgrade/down).
