# Regras de Cálculo de Tarifas - Shopee (Brasil)

Este documento define as regras de negócio para cálculo de **comissão percentual**, **taxa fixa por item** e **adicionais** na Shopee Brasil (vigência atualizada em outubro de 2026).

---

## 1. Variáveis de Entrada (Inputs)

Para executar o cálculo de tarifas de um item, o sistema deve considerar:

- `tipo_conta`: `"cnpj"` | `"cpf"`
- `pedidos_ultimos_90_dias`: `int` (relevante apenas quando `tipo_conta == "cpf"`)
- `preco_unitario`: `float` (valor efetivo de venda do produto em BRL, já descontando cupons criados pelo vendedor; cupons/moedas custeados pela Shopee não alteram essa base)
- `quantidade`: `int` (unidades vendidas no pedido)
- `campanha_destaque_ativa`: `bool` (participação em campanhas promocionais de destaque)
- `meio_pagamento`: `"pix"` | `"cartao_boleto"` (informativo para cálculo de subsídio ao comprador, sem impacto no líquido do vendedor)

> **Nota de Arquitetura:** Diferente do Mercado Livre, a Shopee **não varia a alíquota por categoria** nem possui planos Clássico/Premium separados. O **Programa de Frete Grátis** e a **taxa de transação financeira** já estão embutidos na tabela base.

---

## 2. Tabela Base: Comissão Percentual e Taxa Fixa por Item

A cobrança base é determinada exclusivamente pela **faixa de preço de `preco_unitario`** (sem teto máximo de comissão em reais):

| Faixa de `preco_unitario` (BRL) | `aliquota_comissao` | `taxa_fixa_unitaria` (BRL) |
| :--- | :--- | :--- |
| `preco_unitario < 9.00` | `0.20` (20%) | `preco_unitario * 0.50` (50% do valor) |
| `9.00 <= preco_unitario <= 79.99` | `0.20` (20%) | `4.50` |
| `80.00 <= preco_unitario <= 99.99` | `0.14` (14%) | `16.00` |
| `100.00 <= preco_unitario <= 199.99` | `0.14` (14%) | `20.00` |
| `preco_unitario >= 200.00` | `0.14` (14%) | `26.00` |

### 2.1. Regra de Degrau (Atenção na Precificação)
- A transição de `79.99` para `80.00` altera a comissão de `20% + R$ 4,50` para `14% + R$ 16,00`.
- Entre **R\$ 80,00 e R\$ 87,77**, o repasse líquido ao vendedor é **menor** do que vendendo a R\$ 79,99 (`R$ 59,49` líquidos).

---

## 3. Regras Adicionais e Exceções

### 3.1. Adicional para Vendedores CPF (`tipo_conta == "cpf"`)
- **Condição de Isenção:** Se `pedidos_ultimos_90_dias < 450`, o adicional CPF é `0.00`.
- **Condição de Cobrança:** Se `pedidos_ultimos_90_dias >= 450`, aplica-se um adicional de **R\$ 3,00 por item vendido** (`adicional_cpf_unitario = 3.00`).
  - *Exceção regressiva:* Para `preco_unitario < 12.00` em contas CPF penalizadas, o adicional por item segue escala regressiva proporcional ao valor do item.
- **Limite Legal:** Faturamento anual igual ou superior a R\$ 81.000,00 exige migração para CNPJ e emissão de NF-e.

### 3.2. Adicional de Campanhas de Destaque
- **Condição:** `campanha_destaque_ativa == True`
- **Regra:** Soma-se **+2,5 pontos percentuais (`+0.025`)** sobre `aliquota_comissao` durante o período da campanha.

### 3.3. Subsídio Pix (Neutro para o Vendedor)
- Em pagamentos via Pix, a Shopee concede desconto direto ao comprador e abate o mesmo valor da comissão cobrada do vendedor:
  - `80.00 <= preco_unitario <= 499.99`: **5%** de subsídio Pix.
  - `preco_unitario >= 500.00`: **8%** de subsídio Pix.
- **Impacto no cálculo:** `0.00` (o `repasse_liquido` do vendedor permanece idêntico ao pagamento por cartão ou boleto).

### 3.4. Cancelamentos e Devoluções
- **Venda cancelada ou devolvida integralmente:** tarifa total igual a `0.00`.
- **Devolução por culpa do vendedor:** cobrança de taxa operacional de **R\$ 10,00 por pedido**.

---

## 4. Resumo da Fórmula de Repasse Líquido (Antes de Impostos/Ads)

```text
# 1. Definir alíquota e taxa fixa base pela tabela da Seção 2
aliquota_efetiva = aliquota_comissao + (0.025 se campanha_destaque_ativa senao 0.00)

# 2. Definir adicional CPF
se tipo_conta == "cpf" e pedidos_ultimos_90_dias >= 450:
    adicional_cpf = 3.00 # (ou valor regressivo se preco_unitario < 12.00)
senao:
    adicional_cpf = 0.00

# 3. Calcular tarifas totais do item
comissao_total = (preco_unitario * quantidade) * aliquota_efetiva
taxa_fixa_total = (taxa_fixa_unitaria + adicional_cpf) * quantidade

# 4. Repasse líquido final
repasse_liquido = (preco_unitario * quantidade) - comissao_total - taxa_fixa_total
```

*(Fonte de referência: [Política de Comissão Shopee BR](https://seller.br.shopee.cn/edu/article/26839/Comissao-para-vendedores-CNPJ-e-CPF-em-2026 "Politica de Comissao Shopee BR 2026"))*
