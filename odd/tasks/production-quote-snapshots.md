# Feature: production-quote-snapshots
Permitir excluir orçamentos ligados a pedidos excluídos/arquivados, congelando o preço combinado na adição e o retrato do orçamento no arquivamento.
Branch: `fix/production-quote-snapshots` · Delivery: `ask-on-risk` (forecast ~450 authored changed lines; generated bindings excluded).
Test runner: `make test`; focused checks: `go test ./internal/store ./...`, `cd frontend && npm run test:production-board && npm run test:production-report`.

## Specs

- **S1 — Exclusão de orçamento ligado a pedido excluído/arquivado:** “Quando um produto está associado a um pedido de produção, mesmo que o pedido seja excluído a app impede a exclusão do orçamento.” “Ser possível excluir um orçamento mesmo que ele esteja associado a um pedido de produção excluído ou arquivado”. A guarda de `DeleteQuote` deve bloquear apenas orçamentos ainda referenciados por pedido ativo ou concluído não arquivado.
- **S2 — Valor combinado congelado na adição:** “uma vez que um orçamento seja adicionado num pedido, mesmo que o valor do orçamento seja recalculado o valor do pedido não pode mudar, uma vez que é o valor combinado com o cliente.” `AddProductionTicket` grava `production_tickets.agreed_price` a partir de `quotes.final_price`; o total do pedido passa a somar os preços dos tickets (excluindo a etapa Cancelado), sem consultar o orçamento vivo.
- **S3 — Relatório e arquivo estáveis:** “Informações gerenciais que compõem o relatório não podem ser afetadas”. `ArchiveProductionOrder` congela nome/ID/filamentos do orçamento por ticket e desvincula `quote_id`; relatório e tela de arquivados leem o retrato, sobrevivendo à edição ou exclusão do orçamento. `production_ticket_stage_history` e `CancelledOrderCount` não mudam.
- **S4 — Exclusão de pedido desvincula:** `DeleteProductionOrder` mantém o soft-delete e zera `quote_id` dos tickets do pedido, sem apagar tickets/histórico, para liberar a exclusão do orçamento.
- **S5 — Premissas aceitas pelo usuário:** preço por ticket (duas execuções do mesmo orçamento contam cada adição); backfill de tickets existentes com o `final_price` atual; ticket na etapa Cancelado continua fora do total; o relatório não ganha campo de valor nesta entrega; remover e readicionar o orçamento é a via de renegociação.
- **S6 — Migração e documentação:** mudança aditiva via migration `000004`; rebuild de `production_tickets` executado com FK desligada apenas na conexão de migração; atualizar `README.md`, `GLOSSARY.md` e ADR sobre snapshots de orçamento.

## Tasks

- [x] T1 — S1,S2,S3,S4,S6: migration 000004 + conexão de migração com FK off, `agreed_price`/`quote_ref_id`/`quote_name_snapshot`, tabela de snapshot de filamentos, `ArchiveProductionOrder`, `DeleteProductionOrder`, `listProductionOrders`, `GenerateProductionReport`, domínio e bindings; route: inline; status: complete; Risk: item 1 (migração de dados duráveis e histórico de relatório); commit: `45ebf07`.
- [x] T2 — S2: total do pedido no frontend passa a usar `ticket.agreedPrice`; atualizar cenário `production-board`; route: inline; status: complete; Risk: item 3 (contrato do payload de ticket consumido pelo frontend); commit: `793054e`.
- [x] T3 — S5,S6: testes Go de adição/recálculo/arquivamento/exclusão/backfill, testes de serviço, README/GLOSSARY/ADR; route: inline; status: complete; Risk: none; commit: docs.
- [x] T4 — verificação completa: `make test`, `git diff --check`, revisão do diff da migration; route: inline; status: complete; Risk: none.

## Log

- **L1** (2026-11-25, usuário): report de bug original, verbatim:

```text
# Bug ao apagar orçamento
Quando um produto está associado a um pedido de produção, mesmo que o pedido seja excluído a app impede a exclusão do orçamento.

## Comportamento esperado
Ser possível excluir um orçamento mesmo que ele esteja associado a um pedido de produção excluído ou arquivado
Informações gerenciais que compõem o relatório não podem ser afetadas

Avalie a implementação e apresente 3 possibilidades de solução para o problema. Em caso de dúvida me pergunte antes de agir.
```

- **L2** (2026-11-25, usuário): novo requisito, verbatim:

```text
Gostei da opção 2. Porém gostaria de acrescentar a necessidade de que uma vez que um orçamento seja adicionado num pedido, mesmo que o valor do orçamento seja recalculado o valor do pedido não pode mudar, uma vez que é o valor combinado com o cliente. Aprofunde a solução da proposta 2 em face desse novo requisito e me apresente uma nova solução
```

- **L3** (2026-11-25, usuário): aprovação, verbatim: “A solução está boa, pode seguir para implementação”.
- **L4** (2026-11-25): árvore local já continha trabalho não commitado de vínculo/desvínculo de orçamento na tela de orçamentos (toggles + `RemoveProductionQuoteFromOrder`, testes verdes). Preservado como commit-base `74fca84` antes desta feature.
- **L5** (2026-11-25): decisões defaults aceitas por ausência de contraproposta: preço por ticket, backfill pelo preço atual, sem novo campo de valor no relatório, etapa Cancelado continua fora do total.
- **L6** (2026-11-25, implementação): `production_tickets` ganhou `agreed_price`, `quote_ref_id` e `quote_name_snapshot`; `quote_id` virou nullable (`ON DELETE SET NULL`) via rebuild na migration `000004`, com backfill de arquivados/excluídos e cópia dos filamentos para `production_ticket_filament_snapshots`. `AddProductionTicket` congela `quotes.final_price`; `ArchiveProductionOrder` grava nome/filamentos e desvincula; `DeleteProductionOrder` desvincula mantendo tickets e histórico; relatório e telas leem `COALESCE(snapshot, orçamento vivo)`. A conexão de migração passou a abrir com `foreign_keys(0)` porque o runner embrulha a migration em transação e o rebuild com `ON DELETE RESTRICT` no histórico falha com FK ligada. O total do board passou a somar `ticket.agreedPrice` e não consulta mais o orçamento.
- **L7** (2026-11-25, verificação): `make test` exit 0 (Go 63 testes em 7 pacotes; cenários de quotes, production-board, production-report, hooks, print-time, theme; build do frontend). `go test ./...` 63 passed. Teste de migração cobre banco legado (migrations 1-3), backfill de preço/snapshot, `PRAGMA foreign_key_check` sem violações, sequência de IDs após o rebuild, bloqueio para pedido ativo e liberação após soft-delete, e relatório idêntico antes/depois de excluir o orçamento. `git diff --check` limpo.
- **L8** (2026-11-25, RDD): assess nativo `medium`/`under_budget`, elevado para `high` pelo item 1 (migration 000004 reconstrói `production_tickets` e faz backfill de dados duráveis). Consentimento apresentado ao usuário; escolha “Pular desta vez” (`declined_this_candidate`). Nenhum registro de revisão criado; a entrega segue a política comum do repositório.
