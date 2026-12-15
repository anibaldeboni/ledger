# Glossário

Linguagem do domínio do Ledger. Termos em pt-BR, como na interface.

- **Produto** — o conjunto de entradas (impressora, bandeira tarifária, usos de filamento, custos fixos e margem) que produz o preço de venda de uma impressão. Tem nome e pode ser salvo, revisitado e editado. Ao ser adicionado a um pedido, o preço do produto vira o **preço combinado** daquele ticket.
- **Ordem de produção** — conjunto de tickets que organiza o trabalho de fabricação; no quadro, cada ordem de produção ocupa uma raia horizontal. “Pedido” fica reservado ao pedido comercial.
- **Ticket de produção** — uma execução de um produto dentro de uma ordem de produção. Registra o preço combinado na adição e o avanço daquela execução pelas etapas do processo; ao arquivar a ordem de produção, guarda também um retrato do produto. Tickets criados pela confirmação de um pedido comercial referenciam `salesOrderItemId` e a raia exibe o código `PED-0001`.
- **Etapa de produção** — uma coluna do quadro que identifica o ponto do processo de fabricação; seu nome e sua posição podem ser ajustados. O comportamento ao mover um ticket vem das **capacidades da etapa**, não do nome nem da posição.
- **Capacidade de etapa** — comportamento declarado por uma coluna do quadro. São quatro, independentes: **Entrada** (tickets novos começam aqui e só aqui um ticket sem histórico em outra etapa pode ser removido do pedido), **Conta como cancelado** (o ticket sai do valor total do pedido e é contado como cancelado no relatório), **Marca filamentos como impressos** (ao entrar na etapa, todos os filamentos estimados do ticket são marcados) e **Conclui o pedido** (quando todos os tickets do pedido estão em etapas com essa capacidade, o app oferece concluir). Exatamente uma etapa deve ser a entrada; as demais capacidades são opcionais e podem existir em mais de uma etapa.
- **Motivo do cancelamento** — comentário opcional registrado quando um ticket entra numa etapa que conta como cancelado. É preservado ao mover o ticket entre etapas canceladas, apagado quando ele sai delas e exibido no card, no arquivo, no relatório e no CSV. Não é um log imutável de cancelamentos.
- **Ordem de produção concluída** — ordem de produção cujo trabalho foi finalizado pelo usuário; quando todos os tickets chegam a etapas com a capacidade **Conclui a ordem de produção**, o app pede confirmação. Sem nenhuma etapa com essa capacidade, a conclusão é manual.
- **Ordem de produção arquivada** — ordem de produção concluída retirada do quadro ativo e mantida para consulta e relatórios, com o retrato do produto congelado no arquivamento.
- **Ordem de produção cancelada (relatório)** — ordem de produção excluída logicamente, contada apenas de forma agregada pela data de exclusão; não representa tickets em etapas com a capacidade **Conta como cancelado**.
- **Relatório de produção** — visão por período das ordens de produção concluídas, com tempo acumulado por etapa, duração da ordem de produção e estimativas do produto (vivas até o arquivamento, congeladas depois). Ordens de produção excluídas aparecem somente na contagem agregada de canceladas.
- **Consumo estimado de filamento** — gramas e tempo de impressão calculados a partir do produto vinculado (vivo até o arquivamento, congelado depois); não é uma medição do material realmente consumido.
- **Preço combinado** — o preço do produto no instante em que o ticket é adicionado ao pedido; não muda quando o produto é recalculado. Para renegociar, remova e readicione o ticket antes de a execução começar.
- **Impressora** — a máquina que executa a impressão. Tem preço de compra, preço de revenda ao final da vida útil, vida útil estimada em horas e consumo de energia em watts.
- **Bandeira tarifária** — a faixa de preço da energia, com o valor do kWh vigente naquela bandeira.
- **Filamento** — um material de impressão do inventário, com preço por kg, material e cor. Pode ser cadastrado manualmente ou importado do Spoolman.
- **Uso de filamento (plate)** — um filamento empregado num produto, com o tempo de impressão e o peso (gramas) consumidos. Em impressões coloridas multi-parte, cada plate é uma cor.
- **Categoria de custo** — um elemento de custo fixo reutilizável entre produtos (acabamento, embalagem…), com valor padrão; entra no C3D como custo extra.
- **Amortização** — o rateio da perda líquida da impressora (preço de compra menos o preço de revenda) ao longo da vida útil, proporcional ao tempo de impressão.
- **Margem de lucro** — a porcentagem aplicada sobre o preço de venda, não sobre o custo. No MEI e no Simples Tradicional, preço = custo ÷ (1 − margem − comissão − impostos). No Simples Híbrido, a margem é aplicada sobre o preço líquido de CBS/IBS (PV_base).
- **Spoolman** — sistema externo de gestão de spools usado como fonte da verdade para preço e inventário de filamentos.

- **Perfil fiscal** — os dados da empresa usados no cálculo: regime (MEI ou Simples Nacional), DAS-MEI e horas produtivas, alíquotas efetivas nomeadas do Simples, e o bloco da reforma 2027 (Simples Híbrido, CBS/IBS, DAS reduzido, crédito de insumos). Fica nas Configurações; o produto escolhe uma alíquota e guarda uma cópia dos valores usados.
- **Alíquota efetiva do Simples** — uma alíquota nomeada pelo usuário (por exemplo, "Anexo II — Indústria", 4,5%), guardada no perfil fiscal e escolhida em cada produto. Não há cálculo automático por RBT12 nem Fator R nesta versão.
- **Canal de venda** — no pedido comercial, entidade própria (`MARKETPLACE`, `DIRECT_PIX_CASH` ou `DIRECT_CARD_LINK`) com marketplace vinculado ou taxas próprias e opção de padrão. Na calculadora unitária, o canal simulado pode ser trocado sem alterar o snapshot salvo do produto.
- **Faixa de preço** — um intervalo de preço unitário ou de pedido usado por uma regra de tarifa. Faixas do mesmo grupo e condições não podem se sobrepor.
- **Snapshot de preço do produto** — a cópia dos parâmetros fiscais, do snapshot do marketplace, da taxa de falha e do NCM usada ao salvar um produto. Reabrir o produto reproduz o preço mesmo que o perfil fiscal ou as regras do marketplace mudem depois.
- **Simples Híbrido** — opção da reforma 2027 para o Simples Nacional ME/EPP: CBS e IBS são recolhidos "por fora", com DAS reduzido. O MEI não usa esse modelo nesta versão.
- **Crédito de insumos** — percentual de CBS/IBS recuperado sobre o material e a energia elétrica da peça, aplicado ao C3D antes da formação do preço no Simples Híbrido.
- **Custo de produção (C3D)** — material + energia + depreciação + manutenção + taxa de falha + acabamento/embalagem + DAS-MEI rateado. Não inclui comissão, taxa fixa, frete nem impostos sobre a venda.
- **Simulador reverso** — tela separada da calculadora que reconstrói o C3D de um produto salvo e mostra o lucro e a margem real ao praticar o preço de um concorrente. O Simples Híbrido fica fora desta versão; lucro ≤ 0 é destacado como prejuízo líquido por unidade.

- **Centavos (`Cents`)** — representação exata de dinheiro em `int64`: 1 BRL = 100 centavos. Banco, domínio Go, DTOs Wails e estado React usam centavos; a UI só formata para a string BRL.
- **Basis points (`BasisPoints`)** — representação exata de percentuais em `int64`: 1% = 100 bp e 100% = 10000 bp. Margem, comissão, alíquotas e taxa de falha usam bp em todas as camadas.
- **Máscara monetária** — `CurrencyInput` mantém o inteiro (centavos) no estado e aplica a máscara viva enquanto o campo está focado (`27,99`, sem símbolo); ao sair, formata como BRL (`R$ 27,99`). `PercentInput` preserva o texto digitado enquanto focado e normaliza no blur. O parse é feito por string, nunca por `parseFloat` de dinheiro.
- **Migração monetária** — migration `000010_money_int64` converte colunas `REAL` para `INTEGER` (dinheiro ×100, percentuais decimais ×10000, margem de produto ×100) e o snapshot JSON é convertido em Go de forma idempotente.

- **Marketplace** — plataforma de venda configurável (Mercado Livre, Shopee, Elo7 ou customizada) com uma ou mais versões de regras.
- **Versão de regra** — revisão editável de um marketplace, com rótulo, data de vigência e flag ativa. Apenas uma versão fica ativa por marketplace; produtos congelam uma cópia completa.
- **Regra de tarifa** — linha data-driven com grupo, tipo, cálculo, condições (anúncio, categoria, exposição, envio, reputação, conta, campanha, pedido) e valor. Dentro de um grupo vence a regra habilitada de maior prioridade; grupos diferentes somam.
- **Item de tarifa** — linha do detalhamento auditável do cálculo: comissão, taxa fixa, adicional, teto, desconto, frete ou subsídio, com base, alíquota e valor.
- **Degrau / zona morta** — ponto de preço em que a tarifa muda e o repasse líquido pode cair ao vender mais caro. O resolvedor sinaliza o degrau e o preço em que o repasse se recupera.
- **Snapshot de marketplace** — cópia congelada da versão, das regras, das tabelas de peso e dos inputs usada por um produto salvo.

- **Cliente** — pessoa que realizou a compra. Nome completo obrigatório, documento (CPF) e telefone armazenados só com dígitos, endereço estruturado opcional e observações. O documento não é único; a UI alerta duplicidade.
- **Consumidor Final** — cliente rápido de um pedido comercial sem `client_id`, identificado por um nome digitado no formulário.
- **Pedido** — venda comercial (distinta da ordem de produção) com código legível (`PED-0001`), status `draft`, `confirmed`, `completed` ou `canceled`, cliente e snapshot, canal de venda, itens, descontos, fretes, subsídio de frete, totais financeiros e snapshots congelados na confirmação. Só pedidos em rascunho editam valores estruturais.
- **Item de pedido** — produto vendido com quantidade, preço unitário negociado, desconto rateado, custo de produção congelado e imposto próprio (alíquota, valor e snapshot fiscal). Quantidade maior que um gera um ticket de produção por unidade.
- **Motor financeiro do pedido** — cálculo híbrido: impostos e custos por item, rateio proporcional de desconto, taxas do canal consolidadas no pedido, subsídio de frete e lucro líquido. O canal marketplace reutiliza o motor versionado como um pedido único (taxa fixa uma vez, peso consolidado).
- **Snapshot do pedido** — cópia congelada na confirmação dos dados do cliente, canal, regras do marketplace, custo de produção e impostos de cada item; alterações posteriores não modificam pedidos confirmados.
