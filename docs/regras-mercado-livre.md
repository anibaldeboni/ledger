# Regras de Cálculo de Tarifas - Mercado Livre (Brasil)

Este documento define as regras de negócio para cálculo de **comissão percentual** e **taxa fixa / custo operacional** nos anúncios **Clássico** e **Premium** do Mercado Livre Brasil (vigência a partir de março de 2026).

---

## 1. Variáveis de Entrada (Inputs)

Para executar o cálculo de tarifas de um item, o sistema deve considerar:

- `tipo_anuncio`: `"classico"` | `"premium"`
- `categoria_id`: `string` (define a alíquota base da subcategoria)
- `preco_unitario`: `float` (valor de venda do produto em BRL, desconsiderando frete pago pelo comprador)
- `quantidade`: `int` (unidades vendidas no pedido)
- `modalidade_envio`: `"mercado_envios"` (Full, Coleta, Agências) | `"envio_proprio"` (Flex, Acordar com vendedor)
- `peso_real_kg`: `float`
- `dimensoes_cm`: `{ altura: float, largura: float, comprimento: float }`
- `reputacao_vendedor`: `"verde"` | `"sem_reputacao"` | `"amarela"` | `"laranja"` | `"vermelha"`

---

## 2. Regras da Comissão por Venda (Percentual)

A comissão incide exclusivamente sobre `preco_unitario * quantidade`.

### 2.1. Alíquota Base por Tipo de Anúncio
- **Clássico (`"classico"`):** varia entre **10% e 14%**, conforme `categoria_id`.
- **Premium (`"premium"`):** varia entre **15% e 19%**, mantendo uma diferença fixa de **+5 pontos percentuais (+0.05)** em relação ao Clássico da mesma categoria (`taxa_premium = taxa_classico + 0.05`).

### 2.2. Regras de Ajuste e Exceções
- **Desconto Promocional por Faixa de Preço:**
  - Condição: `150.00 <= preco_unitario <= 700.00` AND `categoria_id` elegível.
  - Ajuste: redução de **0 a 3 p.p.** no Clássico e **2 a 5 p.p.** no Premium (aplicado conforme tabela dinâmica da categoria).
- **Categorias Especiais:**
  - `Livros` e `Supermercados` possuem tabelas próprias que sobrescrevem as faixas padrão (10%–14% / 15%–19%).

### 2.3. Fórmula de Comissão
```text
comissao_total = (preco_unitario * quantidade) * (aliquota_categoria - desconto_promocional)
```

---

## 3. Critérios para Taxa Fixa / Custo Operacional (`preco_unitario < 79.00`)

Para produtos com preço unitário **inferior a R\$ 79,00**, aplica-se uma tarifa adicional **por unidade vendida**, dividida em dois regimes conforme `modalidade_envio`.

### 3.1. Regime A: `modalidade_envio == "mercado_envios"` (Full, Coleta, Agências)
A taxa fixa única foi substituída por um **custo operacional variável por unidade**:

1. **Cálculo de Peso Considerado (`peso_tarifavel_kg`):**
   ```text
   peso_cubado_kg = (altura * largura * comprimento) / 6000
   peso_tarifavel_kg = max(peso_real_kg, peso_cubado_kg)
   ```
2. **Tabela Base por Peso e Faixa de Preço:**
   - O valor base por unidade varia aproximadamente entre **R\$ 5,65 e R\$ 14,45** (para `reputacao_vendedor` em `["verde", "sem_reputacao"]`), escalonado por faixas de `peso_tarifavel_kg` e subfaixas de `preco_unitario`.
3. **Regra de Teto (Cap) para Itens de Baixo Valor:**
   - Condição: `preco_unitario < 19.00`
   - Regra: O custo operacional por unidade **não pode exceder 50% do preço unitário**.
   ```text
   custo_operacional_unitario = min(valor_tabela_peso_preco, preco_unitario * 0.50)
   ```
4. **Multiplicador de Reputação:**
   - `reputacao_vendedor` em `["verde", "sem_reputacao"]`: aplica-se a tabela com desconto máximo (até 50% de abatimento sobre a tarifa cheia).
   - `reputacao_vendedor` em `["amarela", "laranja", "vermelha"]`: perda parcial ou total do desconto tabelado, elevando `valor_tabela_peso_preco`.

### 3.2. Regime B: `modalidade_envio == "envio_proprio"` (Flex ou Envio Próprio)
Mantém-se o modelo de **taxa fixa por unidade**, determinado exclusivamente por `preco_unitario`:

| Faixa de `preco_unitario` (BRL) | `taxa_fixa_unitaria` (BRL) |
| :--- | :--- |
| `preco_unitario < 12.50` | `preco_unitario * 0.50` (50% do valor) |
| `12.50 <= preco_unitario <= 28.99` | `6.25` |
| `29.00 <= preco_unitario <= 49.99` | `6.50` |
| `50.00 <= preco_unitario <= 78.99` | `6.75` |

```text
taxa_fixa_total = taxa_fixa_unitaria * quantidade
```

---

## 4. Regra de Corte (`preco_unitario >= 79.00`)

- **Taxa Fixa / Custo Operacional Abaixo de R\$ 79:** `0.00` (isento em todas as modalidades).
- **Transição Logística:** A partir de **R\$ 79,00** (incluindo pedidos com múltiplas unidades que atinjam esse valor conforme regra de carrinho), entra a regra de **Frete Grátis Obrigatório** (tabela de frete por peso/cubagem com subsídio de 50% a 70% conforme reputação).

---

## 5. Resumo da Fórmula de Repasse Líquido (Antes de Impostos/Ads)

```text
se preco_unitario < 79.00:
    se modalidade_envio == "mercado_envios":
        tarifa_adicional = custo_operacional_unitario * quantidade
    senao:
        tarifa_adicional = taxa_fixa_unitaria * quantidade
senao:
    tarifa_adicional = custo_frete_gratis_vendedor

repasse_liquido = (preco_unitario * quantidade) - comissao_total - tarifa_adicional
```
