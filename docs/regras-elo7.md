# Regras de Cálculo de Tarifas - Elo7 (Brasil)

> **Aviso de Status da Plataforma:** O Elo7 **encerrou suas operações em 11 de maio de 2026**. As regras documentadas abaixo refletem a **última política tarifária vigente** (modelo consolidado entre janeiro de 2025 e maio de 2026), útil para auditoria histórica, migração de precificação ou simulações retroativas.

---

## 1. Variáveis de Entrada (Inputs)

Para executar o cálculo de tarifas de um pedido na última estrutura vigente do Elo7, o sistema deve considerar:

- `nivel_exposicao`: `"padrao"` (menor exposição) | `"maxima"` (maior exposição)
- `preco_unitario`: `float` (valor unitário do produto em BRL)
- `quantidade`: `int` (unidades vendidas no pedido)
- `valor_frete_tabela`: `float` (valor base do frete calculado antes de subsídios)
- `elegivel_frete_reduzido`: `bool` (indica se o pedido se enquadra na regra de frete subsidiado)

> **Nota de Arquitetura:** Na atualização final (2025–2026), o Elo7 **extinguiu o antigo plano Clássico de 12%**, o desconto do Talk7 (6%) e a taxa separada de parcelamento sem juros (+6%), unificando o parcelamento em até 12x sem juros dentro das alíquotas principais.

---

## 2. Regras da Comissão por Venda (Percentual)

A comissão incide sobre o valor total dos produtos no pedido (`preco_unitario * quantidade`), já incluindo o benefício de parcelamento sem juros para o comprador.

### 2.1. Alíquota Base por Nível de Exposição

| Nível de Exposição (`nivel_exposicao`) | `aliquota_comissao` | Benefícios Inclusos |
| :--- | :--- | :--- |
| `"padrao"` (Exposição Padrão) | `0.18` (18%) | Parcelamento sem juros incluso; visibilidade padrão |
| `"maxima"` (Exposição Máxima) | `0.20` (20%) | Parcelamento sem juros incluso; destaque máximo nas buscas |

### 2.2. Regra de Carrinho Múltiplo
- Quando um pedido contém múltiplos itens com níveis de exposição diferentes, a `aliquota_comissao` aplicada a todo o pedido é definida pelo **produto que iniciou o carrinho**.

### 2.3. Fórmula de Comissão
```text
comissao_total = (preco_unitario * quantidade) * aliquota_comissao
```

---

## 3. Critérios para Tarifa Fixa e Subsídio de Frete

Além da comissão percentual, o Elo7 aplicava cobranças fixas por item e regras de coparticipação no frete reduzido:

### 3.1. Tarifa Fixa por Item Vendido
- **Regra Geral:** Cobrança fixa de **R\$ 3,99 por item vendido** (`tarifa_fixa_unitaria = 3.99`).
```text
tarifa_fixa_total = 3.99 * quantidade
```

### 3.2. Política de Frete Reduzido / Subsidiado (Pedidos acima de R\$ 79,90)
- **Condição:** `valor_total_pedido > 79.90` (quando elegível à campanha de frete reduzido).
- **Custo para o Comprador:** Frete fixo de **R\$ 9,90** (mais eventual valor que exceder o teto de subsídio de R\$ 35,00 da plataforma).
- **Coparticipação do Vendedor:** Desconto de **R\$ 6,00 por pedido** (`subsidio_frete_vendedor = 6.00`) retido diretamente do repasse do vendedor.
- **Quando não elegível (`valor_total_pedido <= 79.90`):** `subsidio_frete_vendedor = 0.00` (frete integralmente pago pelo comprador).

---

## 4. Resumo da Fórmula de Repasse Líquido (Antes de Impostos/Ads)

```text
# 1. Definir alíquota pela exposição do item que iniciou o carrinho
aliquota_comissao = 0.20 se nivel_exposicao == "maxima" senao 0.18

# 2. Calcular comissão percentual e tarifa fixa por item
valor_produtos = preco_unitario * quantidade
comissao_total = valor_produtos * aliquota_comissao
tarifa_fixa_total = 3.99 * quantidade

# 3. Verificar coparticipação de frete reduzido
se valor_produtos > 79.90 e elegivel_frete_reduzido:
    subsidio_frete_vendedor = 6.00
senao:
    subsidio_frete_vendedor = 0.00

# 4. Repasse líquido final
repasse_liquido = valor_produtos - comissao_total - tarifa_fixa_total - subsidio_frete_vendedor
```

*(Nota: Caso precise de especificações de marketplaces ativos para artesanato e produtos criativos após o fechamento do Elo7, plataformas como **Etsy**, **Shopee**, **Mercado Livre** ou **Nuvemshop** possuem estruturas vigentes distintas.)*
