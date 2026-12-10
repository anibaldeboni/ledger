# Glossário

Linguagem do domínio do Ledger. Termos em pt-BR, como na interface.

- **Orçamento** — o conjunto de entradas (impressora, bandeira tarifária, usos de filamento, custos fixos e margem) que produz o preço de venda de uma impressão. Tem nome e pode ser salvo, revisitado e editado. Ao ser adicionado a um pedido, o preço do orçamento vira o **preço combinado** daquele ticket.
- **Pedido de produção** — conjunto de tickets que organiza o trabalho de fabricação; no quadro, cada pedido ocupa uma raia horizontal.
- **Ticket de produção** — uma execução de um orçamento dentro de um pedido. Registra o preço combinado na adição e o avanço daquela execução pelas etapas do processo; ao arquivar o pedido, guarda também um retrato do orçamento.
- **Etapa de produção** — uma coluna do quadro que identifica o ponto do processo de fabricação; seu nome e sua posição podem ser ajustados. O comportamento ao mover um ticket vem das **capacidades da etapa**, não do nome nem da posição.
- **Capacidade de etapa** — comportamento declarado por uma coluna do quadro. São quatro, independentes: **Entrada** (tickets novos começam aqui e só aqui um ticket sem histórico em outra etapa pode ser removido do pedido), **Conta como cancelado** (o ticket sai do valor total do pedido e é contado como cancelado no relatório), **Marca filamentos como impressos** (ao entrar na etapa, todos os filamentos estimados do ticket são marcados) e **Conclui o pedido** (quando todos os tickets do pedido estão em etapas com essa capacidade, o app oferece concluir). Exatamente uma etapa deve ser a entrada; as demais capacidades são opcionais e podem existir em mais de uma etapa.
- **Motivo do cancelamento** — comentário opcional registrado quando um ticket entra numa etapa que conta como cancelado. É preservado ao mover o ticket entre etapas canceladas, apagado quando ele sai delas e exibido no card, no arquivo, no relatório e no CSV. Não é um log imutável de cancelamentos.
- **Pedido concluído** — pedido cujo trabalho foi finalizado pelo usuário; quando todos os tickets chegam a etapas com a capacidade **Conclui o pedido**, o app pede confirmação. Sem nenhuma etapa com essa capacidade, a conclusão é manual.
- **Pedido arquivado** — pedido concluído retirado do quadro ativo e mantido para consulta e relatórios, com o retrato do orçamento congelado no arquivamento.
- **Pedido cancelado (relatório)** — pedido excluído logicamente, contado apenas de forma agregada pela data de exclusão; não representa tickets em etapas com a capacidade **Conta como cancelado**.
- **Relatório de produção** — visão por período dos pedidos concluídos, com tempo acumulado por etapa, duração do pedido e estimativas do orçamento (vivas até o arquivamento, congeladas depois). Pedidos excluídos aparecem somente na contagem agregada de cancelados.
- **Consumo estimado de filamento** — gramas e tempo de impressão calculados a partir do orçamento vinculado (vivo até o arquivamento, congelado depois); não é uma medição do material realmente consumido.
- **Preço combinado** — o preço do orçamento no instante em que o ticket é adicionado ao pedido; não muda quando o orçamento é recalculado. Para renegociar, remova e readicione o ticket antes de a execução começar.
- **Impressora** — a máquina que executa a impressão. Tem preço de compra, preço de revenda ao final da vida útil, vida útil estimada em horas e consumo de energia em watts.
- **Bandeira tarifária** — a faixa de preço da energia, com o valor do kWh vigente naquela bandeira.
- **Filamento** — um material de impressão do inventário, com preço por kg, material e cor. Pode ser cadastrado manualmente ou importado do Spoolman.
- **Uso de filamento (plate)** — um filamento empregado num orçamento, com o tempo de impressão e o peso (gramas) consumidos. Em impressões coloridas multi-parte, cada plate é uma cor.
- **Categoria de custo** — um elemento de custo fixo reutilizável entre orçamentos (Mão de Obra, Manutenção, Embalagem…), com valor padrão.
- **Amortização** — o rateio da perda líquida da impressora (preço de compra menos o preço de revenda) ao longo da vida útil, proporcional ao tempo de impressão.
- **Margem de lucro** — a porcentagem aplicada sobre o preço de venda, não sobre o custo: preço final = custo total ÷ (1 − margem/100).
- **Spoolman** — sistema externo de gestão de spools usado como fonte da verdade para preço e inventário de filamentos.
