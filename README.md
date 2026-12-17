# Ledger · Produtos 3D

<p align="left">Apoie o desenvolvimento do Ledger via Ko-fi ou Pix:</p>
<table align="center" border="0">
  <tr>
    <td align="center" valign="top"><a href="https://ko-fi.com/P7G82CH2XV"><img src="https://storage.ko-fi.com/cdn/kofi3.png?v=3" width="150" alt="Contribua via Ko-fi"></a></td>
    <td align="center" valign="middle"><img src="assets/qrcode-pix.png" width="150" alt="QR code para contribuição via Pix"></td>
  </tr>
</table>

O Ledger ajuda quem trabalha com impressão 3D a calcular preços, organizar
vendas e acompanhar a produção em um só lugar. Os dados ficam salvos no seu
computador.

## Screenshots

### Vendas e precificação

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/produtos.png" alt="Lista de produtos com preço final, margem e cores dos filamentos" width="100%">
      <br>
      <strong>Produtos</strong> — lista de produtos com margem, preço final e cores dos filamentos.
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/formulario-produto.png" alt="Formulário de produto com configuração, impostos e resumo de preço" width="100%">
      <br>
      <strong>Formulário de produto</strong> — configuração de impressão, margem e resumo de preço.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/pedidos.png" alt="Lista de pedidos com status, data, total e lucro líquido" width="100%">
      <br>
      <strong>Pedidos</strong> — lista de pedidos com status, totais e lucro.
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/formulario-pedido.png" alt="Formulário de pedido com itens, custos fixos, canal e resumo financeiro" width="100%">
      <br>
      <strong>Formulário de pedido</strong> — itens, custos fixos, canal e resumo financeiro.
    </td>
  </tr>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/clientes.png" alt="Lista de clientes com CPF, telefone e endereço" width="100%">
      <br>
      <strong>Clientes</strong> — cadastro de clientes com documento, telefone e endereço.
    </td>
    <td width="50%" valign="top">
      <img src="assets/screenshots/simulador-reverso.png" alt="Simulador reverso com o lucro ao praticar o preço de um concorrente" width="100%">
      <br>
      <strong>Simulador reverso</strong> — margem real ao praticar o preço de um concorrente.
    </td>
  </tr>
</table>

### Produção

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/producao.png" alt="Quadro de produção com ordens, tickets e etapas" width="100%">
      <br>
      <strong>Produção</strong> — quadro de ordens de produção com tickets por etapa.
    </td>
    <td width="50%"></td>
  </tr>
</table>

### Configurações

<table>
  <tr>
    <td width="50%" valign="top">
      <img src="assets/screenshots/configuracoes.png" alt="Hub de configurações com perfis, cadastros e contagens" width="100%">
      <br>
      <strong>Configurações</strong> — hub de cadastros usados nos cálculos e nos pedidos.
    </td>
    <td width="50%"></td>
  </tr>
</table>

## Para quem usa

### Calcule o preço dos seus produtos

Cadastre produtos com um ou mais filamentos — por exemplo, um para cada cor —
e informe o tempo estimado de impressão. O Ledger considera material, energia,
uso da impressora, custos fixos e margem de lucro para ajudar a definir o preço
de venda.

### Organize clientes e pedidos

Cadastre clientes com CPF, telefone, endereço opcional e observações; o
aplicativo formata o CPF e avisa quando ele já está cadastrado. Registre pedidos
de venda direta ou de marketplaces e filtre-os por situação, cliente e período.
O total pode incluir descontos, frete, subsídio, impostos por item e taxas do
canal de venda e do meio de pagamento. Cadastre meios como Pix, Dinheiro e
Cartão, com taxas fixas ou percentuais. Os valores são atualizados enquanto o
pedido está sendo preparado e ficam registrados quando ele é confirmado.

Um pedido pode voltar a rascunho enquanto a produção ainda não começou, ser
concluído manualmente ou cancelado. Ao cancelar, você pode escolher o que fazer
com os trabalhos que ainda não foram concluídos.

### Acompanhe a produção

Crie ordens de produção a partir dos produtos cadastrados e acompanhe cada item
em um quadro de etapas. Cada cartão representa um trabalho; mova-o arrastando
para outra etapa ou usando o seletor. Renomeie e reordene as etapas para
acompanhar seu processo e escolha se uma etapa representa o início, um
cancelamento, a impressão concluída ou o fim da ordem.

Ordens concluídas podem ser arquivadas. O nome do produto e as estimativas ficam
guardados como estavam ao arquivar, mesmo que o produto seja alterado depois.
Excluir uma ordem a remove do quadro, mas preserva seu histórico.

### Consulte o histórico e os relatórios

Escolha as datas inicial e final para consultar as ordens concluídas naquele
período. Os relatórios mostram a duração das ordens, o tempo gasto em cada
etapa e estimativas de impressão e filamento; ordens excluídas entram apenas na
contagem de canceladas. Você também pode exportar o resumo e os detalhes em
CSV. Ao cancelar um trabalho, um motivo opcional pode aparecer no cartão, no
arquivo e no relatório. As estimativas não representam o consumo medido da
impressora.

### Importe filamentos do Spoolman

Conecte o Ledger ao [Spoolman](https://donkie.github.io/Spoolman/) para testar a
conexão e importar os carretéis de filamento cadastrados.

## Desenvolvimento e detalhes técnicos

### Tecnologias

- Go + [Wails v3](https://v3.wails.io/)
- SQLite via [modernc.org/sqlite](https://pkg.go.dev/modernc.org/sqlite) (sem cgo)
- React + TypeScript + Tailwind + shadcn + Vite

### Dados do aplicativo

O banco SQLite fica em `$XDG_DATA_HOME/ledger/ledger.db` e é criado no primeiro
uso. Na primeira abertura de uma versão que usa WAL, o aplicativo converte o
arquivo sozinho e guarda uma cópia do banco anterior em `ledger.db.bak`.
Migrações de schema também rodam automaticamente.

### Desenvolvimento local

```bash
cd frontend && npm install && cd ..
wails3 dev          # hot-reload do frontend, rebuild do Go
```

### Testes

```bash
make test
cd frontend && npm run test:i18n
```

`make test` executa `go test ./...`, testes de pedidos, quadro e relatórios de
produção, hooks, duração de impressão e tema, além da build do frontend.
Execute `cd frontend && npm run test:i18n` separadamente.

Os testes de cenário do frontend usam o suporte nativo do Node.js para remover
tipos TypeScript e requerem Node 22.12 ou mais recente; não adicionam
dependências npm.

### Contribuir com traduções

As traduções da interface ficam em
`frontend/src/i18n/locales/<locale>/translation.json`. Para adicionar um idioma,
copie o catálogo `pt-BR`, traduza os valores sem alterar as chaves ou
`{{placeholders}}` e registre o idioma e seu nome nativo em
`frontend/src/i18n.ts`. Antes de abrir uma contribuição, execute:

```bash
cd frontend && npm run test:i18n && npm run build
```

### Referência do cálculo de preço

Regras herdadas do `calc3d`, adaptadas para múltiplos filamentos:

- **Filamento**: Σ (preço/kg ÷ 1000) × gramas de cada filamento
- **Energia**: (potência × tempo total) ÷ 1000 × preço do kWh da bandeira
- **Amortização**: ((compra − revenda) ÷ vida útil) × tempo total
- **Custos fixos**: soma dos itens escolhidos (Mão de Obra, Embalagem, …)
- **Preço final**: custo total ÷ (1 − margem/100) — com margem ≥ 100, igual ao custo total

O tempo total é a soma dos tempos informados por filamento.

### Integração com Spoolman

Configure a URL em **Cadastros → Spoolman**, teste a conexão e importe os
spools. A importação atualiza os dados de cada spool e ignora spools
arquivados. O preço por quilo é calculado a partir de `spool.price` (ou, como
alternativa, `filament.price`) sobre o peso do spool.

### Build e tarefas

No Linux com Ubuntu 22.04 e GTK 4.6, instale a dependência uma vez e use o
caminho legado com GTK 3:

```bash
sudo apt install libwebkit2gtk-4.1-dev
wails3 task build EXTRA_TAGS=gtk3
```

Em distribuições com GTK ≥ 4.10, o build padrão `wails3 build` funciona sem a
tag.

Se o `ld` do linuxbrew sombrear o do sistema e o link falhar (undefined
references a `xcb_*`/`gcry_*`), rode o build sem o linuxbrew no PATH:

```bash
env PATH=$(echo $PATH | tr ':' '\n' | grep -v linuxbrew | paste -sd:) wails3 task build EXTRA_TAGS=gtk3
```

Na raiz do repositório, execute um alvo do Makefile por vez:

```bash
make help
make dev
make test
make build
make build EXTRA_TAGS=gtk3  # Ubuntu 22.04 / caminho legado com GTK 3
make build-windows
```

`make build-windows` cria `ledger/bin/ledger.exe` para Windows/amd64. A tarefa
usa `CGO_ENABLED=0` por padrão; como o projeto usa o driver SQLite em Go puro,
não é necessário um compilador C para a compilação cruzada. O computador Windows
de destino ainda precisa do WebView2 Runtime.
