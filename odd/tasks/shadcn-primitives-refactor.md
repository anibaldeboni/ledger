# Feature: shadcn-primitives-refactor

Refatoração da UI para aplicar o princípio permanente do app: todo componente de frontend é construído a partir de primitivos shadcn.
Branch: `refactor/shadcn-primitives` · Entrega: commits por fase na branch local (push/PR ficam com o usuário).
Test runner: `make test` (cenários node + `tsc && vite build` + `go test ./...`); verificação visual com `make dev` (MCP da aplicação em `http://127.0.0.1:9099/mcp`).

## Specs

- **S1 — Board em primitivos Table**: eliminar `<table>/<thead>/<tr>/<th>/<td>` crus de `frontend/src/pages/ProductionBoard.tsx` (371-389) e `frontend/src/pages/ProductionLane.tsx` (122-341), usando `Table`, `TableHeader`, `TableBody`, `TableRow`, `TableHead`, `TableCell`, preservando: sticky header/primeira coluna, bordas por célula, `role=region`/foco do wrapper, drag & drop de tickets, checkbox de filamento, tamanho de texto e ausência de hover nas linhas.
- **S2 — Estados vazio/loading em `Empty`**: os painéis dashed manuais de `Quotes.tsx:190-197`, `ProductionArchive.tsx:22-29`, `ProductionReports.tsx:159-163` e `ProductionSettings.tsx:60-63,74-78` (mais `BoardState` em `ProductionBoard.tsx:96-113`) passam a usar um `StatePanel` compartilhado construído sobre `Empty`, preservando `role="status"`/`aria-busy`.
- **S3 — Erros em `FieldError`/`Alert`**: todo `<p class="text-sm text-destructive" role="alert">` inline vira `FieldError` (Settings 142/320/454/642/747, ProductionArchive 21, ProductionReports 127, ProductionSettings 58-59, Quotes 491); os banners boxeados de `Quotes.tsx:176-187` viram `Alert variant="destructive"`/`AlertDescription`.
- **S4 — Badge**: a pílula artesanal de `ProductionStageManager.tsx:167` vira `Badge` (mantendo o visual de pílula e o tom primário).
- **S5 — Labels**: `<label>` cru de `App.tsx:109-125` (select de idioma) e `ProductionLane.tsx:423-452` (linha checkbox de filamento) vira `Field`/`FieldLabel`, preservando toque/clique para alternar e o line-through quando impresso.
- **S6 — ColorSwatch**: o swatch duplicado de `Settings.tsx:474-478` e `QuoteForm.tsx:365-369` vira `components/color-swatch.tsx`.

Cada spec tem verificação visual com `make dev` (MCP: `dom_html`, `screenshot_dom`, `js_eval`, `mouse_click`, `keyboard_type`) em tema claro/escuro e pt/en.

## Tasks

- [x] T1 — S1: renderizar o board com os primitivos Table, com overrides de hover/borda/`pr` de checkbox e font-size. (inline) — commit 48e5076; verificado no app: sticky header/1ª coluna com scrollLeft=300 (x=1), rows sem borda/hover, table 16px, célula com checkbox `pr=12px`, dragenter destaca e reseta, tema claro/escuro OK.
- [x] T2 — S4,S5,S6: Badge, Field/FieldLabel, ColorSwatch. (inline) — commit 6a6542d; verificado: Badge "Protegida" variant=secondary (pílula), label do idioma foca o select, linha de filamento alterna via label com line-through e restaura, swatch em Settings e QuoteForm.
- [x] T3 — S3: FieldError/Alert. (inline) — commit 6aca87c; verificado: erro do Spoolman renderiza `[data-slot=field-error]` role=alert, zero `<p role=alert>` restante.
- [x] T4 — S2: StatePanel sobre Empty + substituição dos 7 painéis. (inline) — commit 6aca87c; verificado: busca sem resultado do board (`p-8`), busca de orçamentos sem resultado, relatório sem pedidos com `role=status`.

## Log

- **L1** (usuário, verbatim): "Essa app tem o principio que o frontend deve sempre construir seu componentes a partir de primitivos do shadcn. Faça uma varredura na app e identifique locais onde esse principio não está sendo aplicado e que pode ter o código refatorado"
- **L2** (usuário, verbatim): "Crie um plano de implementação de todos os itens que vc identificou incluindo o item 6 de baixa prioridade. Inclua teste visual utilizando o make dev"
- **L3** (usuário, verbatim): "POde implementar começando pela fase 4"
- Auditoria (verificado): app já usa 17 primitivos; desvios = table crua do board, painéis dashed, erros em `<p>`, pill, labels e swatch.
- Decisão de plano: ordem de execução começa pela fase 4 (board, maior risco), depois 1 (Badge/labels/swatch), 2 (erros) e 3 (Empty/StatePanel).
- T1: primeiro teste com `[&>[data-slot=table-container]]:overflow-visible` no `<Table>` não funcionou (o container é pai, não filho) → classe movida para o wrapper custom; scroll horizontal confirmado com scrollLeft=300 e coluna congelada em x=1. `text-base` mantém a herança de 16px.
- T2: `Field` horizontal + `FieldLabel htmlFor` alterna o Checkbox Radix e aplica line-through; `flex-auto` mantém o peso à direita (`weightRightGap=8`).
- T3: erro real do Spoolman (URL `http://127.0.0.1:1`) exercitou o caminho de error; todas as 19 ocorrências de erro cru convertidas (incluindo 3 do QuoteForm e 1 caixa do popover de Quotes que a varredura inicial não listava).
- T4: `StatePanel` extraído de `BoardState`; padding unificado em `p-8` (Quotes usava `py-10`), sem mudança perceptível.
- Guardas de fonte atualizados junto (requisito mudou de propósito): `tests/production-board/scenarios.mts` não proíbe mais qualquer `<FieldLabel` no `TicketCard` (agora legítimo na linha de filamento) e continua proibindo `production-ticket-stage-select`/`<select`; `tests/hooks/scenarios.mts` passou a exigir `actionError` dentro de `Alert`/`AlertDescription` em vez de `<p>{actionError}</p>`.
- Incidente local: o dev server do Vite serviu transform antigo de `Settings.tsx` após edições (módulo sem query ficou stale); reiniciar `make dev` resolveu — validação visual refeita após reload completo.
- Gate: `npx tsc --noEmit` verde após cada fase; `make test` completo verde ao final (7 suites node + `tsc && vite build` + `go test ./...`).
- Verificação visual final: board (sticky/bordas/hover/fontes/DnD/tema), Badge, Field do idioma (foca select; pt↔en), linha de filamento (toggle por label + line-through + restauração), swatches, FieldError real do Spoolman, StatePanels (busca sem resultado, relatório sem pedidos `role=status`, dark/light), janela estreita 700px (nav superior, Field 320px).
