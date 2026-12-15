# Ledger · Produtos 3D

App desktop (Wails v3 + React) para calcular e guardar produtos de impressão 3D.
Nova versão do `calc3d`, com múltiplos filamentos por produto (um por cor/plate),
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

`make test` executa `go test ./...`, os testes de pedidos, do quadro e dos relatórios de produção, hooks, duração de impressão e tema, e a build do frontend. Execute `cd frontend && npm run test:i18n` separadamente.

## Pedidos comerciais, clientes e canais de venda

Abra **Pedidos** na navegação para listar e filtrar pedidos comerciais (`ORD-0001` por padrão; o prefixo do código é configurável em Configurações → Pedidos) por status, cliente/código e período. O formulário calcula os valores ao vivo no rascunho (desconto em reais ou percentual, frete, subsídio, impostos por item e taxas do canal) e congela os snapshots ao confirmar. Pedidos confirmados podem ser estornados para rascunho enquanto a produção ainda estiver na etapa de entrada, concluídos manualmente ou cancelados com escolha da ação na ordem de produção e opção de mover tickets não concluídos para uma etapa que conta como cancelado.

**Clientes** cadastra nome, CPF, telefone, endereço estruturado opcional e observações, com normalização de dígitos, exibição formatada e aviso de CPF duplicado. O canal de venda é sempre **Venda direta** ou um marketplace cadastrado em **Configurações → Marketplaces**. Em **Configurações → Meios de pagamento**, cadastre formas como Pix, Dinheiro e Cartão com taxa fixa por pedido, taxa do meio de pagamento (%) e antecipação, além do meio padrão; essas taxas entram no total do pedido somadas às taxas do canal/marketplace.

## Ordens de produção

Abra **Produção** na navegação e escolha uma guia:

- **Quadro**: crie uma ordem de produção e adicione produtos salvos. Ordens vinculadas a pedidos comerciais exibem o badge `#ORD-0001` e referências do item nas tickets. Cada ticket representa uma execução; mova-o arrastando para outra etapa ou usando o seletor do ticket. Em **Configurações**, a lista de etapas fica à esquerda e o editor da etapa selecionada à direita. Arraste pelo ícone da alça (ou use o menu da etapa) para reordenar; renomeie e configure as capacidades no painel: entrada, conta como cancelado, marca filamentos como impressos e conclui a ordem de produção. A etapa de entrada é obrigatória e não pode ser excluída; etapas com tickets não podem ser excluídas. Cada capacidade é explicada ao lado do seu controle.
- **Arquivo**: consulte ordens de produção concluídas que foram arquivadas. Ao arquivar, o nome e as estimativas do produto são congelados; editar ou excluir o produto depois não altera o que aparece no arquivo. O motivo de cancelamento registrado no ticket também aparece aqui.
- **Relatórios**: informe as datas inicial e final do calendário local (ambas inclusivas) para listar ordens de produção concluídas pela data de conclusão. O relatório mostra o tempo acumulado de cada ticket por etapa, duração da ordem de produção (criação até conclusão) e estimativas de impressão e filamento do produto (vivas até o arquivamento, congeladas depois). Esses valores são estimativas, não consumo medido. Ordens de produção excluídas aparecem apenas na contagem de canceladas, pela data da exclusão; elas não são listadas individualmente. Use **Exportar CSV** para baixar o resumo e os detalhes por ordem de produção, ticket e etapa; o CSV inclui o motivo de cancelamento. Ao mover um ticket para uma etapa que conta como cancelado, o app pede um motivo opcional, exibido no card, no arquivo e no relatório.

O valor de uma ordem de produção é a soma dos preços combinados no momento em que cada produto foi adicionado; recalcular o produto depois não altera esse valor. Para renegociar, remova o ticket (enquanto a execução não começou) e adicione-o novamente. Produtos ligados apenas a ordens de produção excluídas ou arquivadas podem ser excluídos sem afetar o arquivo nem o relatório.

Excluir uma ordem de produção é uma exclusão lógica: ela some do quadro, mas tickets e histórico são preservados. Para concluir uma ordem de produção manualmente, use a ação **Concluir ordem de produção**; quando todos os tickets chegam a etapas com a capacidade **Conclui a ordem de produção**, o app pede confirmação antes de registrar a data de conclusão. Sem nenhuma etapa com essa capacidade, a conclusão continua manual.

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
