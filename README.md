# Ledger · Orçamentos 3D

App desktop (Wails v3 + React) para calcular e guardar orçamentos de impressão 3D.
Nova versão do `calc3d`, com múltiplos filamentos por orçamento (um por cor/plate),
cadastros persistentes em SQLite e integração com o [Spoolman](https://donkie.github.io/Spoolman/).

## Stack

- Go + [Wails v3](https://v3.wails.io/)
- SQLite via [modernc.org/sqlite](https://pkg.go.dev/modernc.org/sqlite) (sem cgo)
- React + TypeScript + Vite

O banco fica em `$XDG_DATA_HOME/ledger/ledger.db` (criado no primeiro uso). Na
primeira abertura de uma versão que usa WAL, o app converte o arquivo sozinho e
guarda uma cópia do banco anterior em `ledger.db.bak`; migrações de schema
também rodam automaticamente.

## Desenvolvimento

```bash
cd frontend && npm install && cd ..
wails3 dev          # hot-reload do frontend, rebuild do Go
```

## Testes

```bash
make test
cd frontend && npm run test:i18n
```

`make test` executa `go test ./...`, os testes do quadro e dos relatórios de produção, hooks, duração de impressão e tema, e a build do frontend. Execute `cd frontend && npm run test:i18n` separadamente.

## Pedidos de produção

Abra **Produção** na navegação e escolha uma guia:

- **Quadro**: crie um pedido e adicione orçamentos salvos. Cada ticket representa uma execução; mova-o arrastando para outra etapa ou usando o seletor do ticket. Em **Configurações**, a lista de etapas fica à esquerda e o editor da etapa selecionada à direita. Arraste pelo ícone da alça (ou use o menu da etapa) para reordenar; renomeie e configure as capacidades no painel: entrada, conta como cancelado, marca filamentos como impressos e conclui o pedido. A etapa de entrada é obrigatória e não pode ser excluída; etapas com tickets não podem ser excluídas. Cada capacidade é explicada ao lado do seu controle.
- **Arquivo**: consulte pedidos concluídos que foram arquivados. Ao arquivar, o nome e as estimativas do orçamento são congelados; editar ou excluir o orçamento depois não altera o que aparece no arquivo. O motivo de cancelamento registrado no ticket também aparece aqui.
- **Relatórios**: informe as datas inicial e final do calendário local (ambas inclusivas) para listar pedidos concluídos pela data de conclusão. O relatório mostra o tempo acumulado de cada ticket por etapa, duração do pedido (criação até conclusão) e estimativas de impressão e filamento do orçamento (vivas até o arquivamento, congeladas depois). Esses valores são estimativas, não consumo medido. Pedidos excluídos aparecem apenas na contagem de cancelados, pela data da exclusão; eles não são listados individualmente. Use **Exportar CSV** para baixar o resumo e os detalhes por pedido, ticket e etapa; o CSV inclui o motivo de cancelamento. Ao mover um ticket para uma etapa que conta como cancelado, o app pede um motivo opcional, exibido no card, no arquivo e no relatório.

O valor de um pedido é a soma dos preços combinados no momento em que cada orçamento foi adicionado; recalcular o orçamento depois não altera esse valor. Para renegociar, remova o ticket (enquanto a execução não começou) e adicione-o novamente. Orçamentos ligados apenas a pedidos excluídos ou arquivados podem ser excluídos sem afetar o arquivo nem o relatório.

Excluir um pedido é uma exclusão lógica: ele some do quadro, mas tickets e histórico são preservados. Para concluir um pedido manualmente, use a ação **Concluir pedido**; quando todos os tickets chegam a etapas com a capacidade **Conclui o pedido**, o app pede confirmação antes de registrar a data de conclusão. Sem nenhuma etapa com essa capacidade, a conclusão continua manual.

Os testes de cenário do frontend usam o suporte nativo do Node.js para remover tipos TypeScript e requerem Node 22.12 ou mais recente; não adicionam dependências npm.

## Translation contributions

UI translations live in `frontend/src/i18n/locales/<locale>/translation.json`. To add a language, copy the `pt-BR` catalog, translate its values without changing keys or `{{placeholders}}`, then register the locale and its native name in `frontend/src/i18n.ts`. Run `cd frontend && npm run test:i18n && npm run build` before opening a contribution.

## Build

Linux (Ubuntu 22.04 / GTK 4.6 — usa o caminho legado gtk3):

```bash
sudo apt install libwebkit2gtk-4.1-dev   # uma vez
wails3 task build EXTRA_TAGS=gtk3        # bin em ./bin/ledger
```

Em distros com GTK ≥ 4.10 o build padrão `wails3 build` funciona sem a tag.

Se o `ld` do linuxbrew sombrear o do sistema e o link falhar (undefined references
a `xcb_*`/`gcry_*`), rode o build sem o linuxbrew no PATH:

```bash
env PATH=$(echo $PATH | tr ':' '\n' | grep -v linuxbrew | paste -sd:) wails3 task build EXTRA_TAGS=gtk3
```

## Makefile

From the repository root, run one target at a time:

```bash
make help
make dev
make test
make build
make build EXTRA_TAGS=gtk3  # Ubuntu 22.04 / legacy GTK 3 path
make build-windows
```

`make build-windows` creates `ledger/bin/ledger.exe` for Windows/amd64. The
Windows task uses `CGO_ENABLED=0` by default; the project uses the pure-Go
`modernc.org/sqlite` driver, so no C cross-compiler is needed. The target
Windows machine still needs the WebView2 Runtime to run the app.

## Como o preço é calculado

Regras herdadas do `calc3d`, adaptadas para multi-filamento:

- **Filamento**: Σ (preço/kg ÷ 1000) × gramas de cada filamento
- **Energia**: (potência × tempo total) ÷ 1000 × preço do kWh da bandeira
- **Amortização**: ((compra − revenda) ÷ vida útil) × tempo total
- **Custos fixos**: soma dos itens escolhidos (Mão de Obra, Embalagem, …)
- **Preço final**: custo total ÷ (1 − margem/100) — com margem ≥ 100, igual ao custo total

O tempo total é a soma dos tempos informados por filamento.

## Spoolman

Configure a URL em **Cadastros → Spoolman**, teste a conexão e importe os spools.
A importação faz upsert por spool (spools arquivados são ignorados) e deriva o
preço/kg de `spool.price` (fallback `filament.price`) sobre o peso do spool.
