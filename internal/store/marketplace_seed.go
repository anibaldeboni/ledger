package store

import (
	"database/sql"
	"errors"
	"fmt"
	"time"

	"ledger/internal/domain"
)

const marketplaceSeedKey = "marketplace_seed"

type seedVersion struct {
	slug, name, label, effective, notes string
	inputs                              []domain.MarketplaceInputField
	rules                               []domain.MarketplaceRule
	tables                              []domain.MarketplaceWeightTable
}

func seedMarketplaceDefaults(db *sql.DB) error {
	var value string
	err := db.QueryRow(`SELECT value FROM schema_meta WHERE key = ?`, marketplaceSeedKey).Scan(&value)
	if err == nil && value == "1" {
		return nil
	}
	if err != nil && !errors.Is(err, sql.ErrNoRows) {
		return err
	}

	tx, err := db.Begin()
	if err != nil {
		return err
	}
	defer tx.Rollback()
	if _, err := tx.Exec(`DELETE FROM marketplaces WHERE builtin = 1`); err != nil {
		return err
	}
	if err := tx.Commit(); err != nil {
		return err
	}

	for _, seed := range builtinMarketplaceSeeds() {
		var marketplaceID int64
		err := db.QueryRow(`SELECT id FROM marketplaces WHERE slug = ?`, seed.slug).Scan(&marketplaceID)
		if errors.Is(err, sql.ErrNoRows) {
			res, insertErr := db.Exec(`INSERT INTO marketplaces (slug, name, builtin, notes, created_at) VALUES (?, ?, 1, ?, ?)`,
				seed.slug, seed.name, seed.notes, time.Now().UTC().Format(time.RFC3339))
			if insertErr != nil {
				return insertErr
			}
			marketplaceID, insertErr = res.LastInsertId()
			if insertErr != nil {
				return insertErr
			}
		} else if err != nil {
			return err
		}
		version := domain.MarketplaceVersion{
			MarketplaceID: marketplaceID,
			Label:         seed.label,
			EffectiveFrom: seed.effective,
			Active:        true,
			Notes:         seed.notes,
			Inputs:        seed.inputs,
			Rules:         append([]domain.MarketplaceRule(nil), seed.rules...),
			WeightTables:  append([]domain.MarketplaceWeightTable(nil), seed.tables...),
		}
		if err := (&Store{db: db}).SaveMarketplaceVersion(&version); err != nil {
			return fmt.Errorf("seed %s: %w", seed.slug, err)
		}
	}

	_, err = db.Exec(`
		INSERT INTO schema_meta (key, value) VALUES (?, '1')
		ON CONFLICT(key) DO UPDATE SET value = excluded.value`, marketplaceSeedKey)
	return err
}

// RestoreMarketplaceDefaults removes builtin marketplaces and reapplies the seed.
func (s *Store) RestoreMarketplaceDefaults() error {
	if _, err := s.db.Exec(`DELETE FROM marketplaces WHERE builtin = 1`); err != nil {
		return err
	}
	if _, err := s.db.Exec(`DELETE FROM schema_meta WHERE key = ?`, marketplaceSeedKey); err != nil {
		return err
	}
	return seedMarketplaceDefaults(s.db)
}

func builtinMarketplaceSeeds() []seedVersion {
	return []seedVersion{
		mercadoLivreSeed(),
		shopeeSeed(),
		elo7Seed(),
	}
}

func mercadoLivreSeed() seedVersion {
	label := "Comissão Base"
	return seedVersion{
		slug: "mercado-livre", name: "Mercado Livre", label: "2026-03 (conservador)", effective: "2026-03-01",
		notes: "Premissas conservadoras: clássico 14%, premium +5 p.p., sem desconto promocional, teto de R$ 14,45 no Mercado Envios, cap de 50% abaixo de R$ 19 e vendedor pagando 50% do frete grátis.",
		inputs: []domain.MarketplaceInputField{
			{Key: "quantity", Label: "Quantidade no pedido", Type: "int", Default: "1"},
			{Key: "listingType", Label: "Tipo de anúncio", Type: "select", Options: []string{"classico", "premium"}, Required: true, Default: "classico"},
			{Key: "category", Label: "Categoria", Type: "text", Default: ""},
			{Key: "shippingMode", Label: "Modalidade de envio", Type: "select", Options: []string{"envio_proprio", "mercado_envios"}, Required: true, Default: "envio_proprio"},
			{Key: "reputation", Label: "Reputação", Type: "select", Options: []string{"verde", "sem_reputacao", "amarela", "laranja", "vermelha"}, Default: "verde"},
			{Key: "weightG", Label: "Peso real (g)", Type: "int", Default: "0"},
			{Key: "heightMm", Label: "Altura (mm)", Type: "int", Default: "0"},
			{Key: "widthMm", Label: "Largura (mm)", Type: "int", Default: "0"},
			{Key: "lengthMm", Label: "Comprimento (mm)", Type: "int", Default: "0"},
			{Key: "freightTableCents", Label: "Frete tabela (R$)", Type: "decimal", Default: "0,00"},
		},
		rules: []domain.MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: label, Priority: 10, Enabled: true, RateBP: 1400, Notes: "Categorias especiais não foram fornecidas; use 14% conservador."},
			{GroupKey: "commission_premium", Kind: "commission", Calc: "percent", Label: "Acréscimo Premium (+5 p.p.)", Priority: 20, Enabled: true, RateBP: 500, ListingType: "premium"},
			{GroupKey: "fee_base", Kind: "fee", Calc: "percent_of_price", Label: "Taxa Fixa Unitária (50%)", Priority: 10, Enabled: true, RateBP: 5000, ShippingMode: "envio_proprio", PriceMaxCents: 1249, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 625, ShippingMode: "envio_proprio", PriceMinCents: 1250, PriceMaxCents: 2899, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 650, ShippingMode: "envio_proprio", PriceMinCents: 2900, PriceMaxCents: 4999, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 675, ShippingMode: "envio_proprio", PriceMinCents: 5000, PriceMaxCents: 7899, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "weight_table", Label: "Custo Operacional Mercado Envios", Priority: 10, Enabled: true, WeightTableID: 1, ShippingMode: "mercado_envios", PriceMaxCents: 7899, PerUnit: true, Notes: "Teto conservador da faixa documentada (R$ 5,65–14,45)."},
			{GroupKey: "fee_cap_50", Kind: "fee_cap", Calc: "fee_cap", Label: "Teto de 50% (< R$ 19)", Priority: 30, Enabled: true, TargetGroup: "fee_base", CapBP: 5000, CapBase: "unit", PriceMaxCents: 1899},
			{GroupKey: "shipping_base", Kind: "shipping", Calc: "input_amount", Label: "Frete grátis (vendedor)", Priority: 10, Enabled: true, OrderMinCents: 7900},
			{GroupKey: "shipping_subsidy", Kind: "shipping", Calc: "fee_percent", Label: "Subsídio de frete (50%)", Priority: 20, Enabled: true, TargetGroup: "shipping_base", RateBP: -5000, OrderMinCents: 7900},
		},
		tables: []domain.MarketplaceWeightTable{
			{Name: "Mercado Envios (teto conservador)", Rows: []domain.MarketplaceWeightRow{
				{AmountCents: 1445},
			}},
		},
	}
}

func shopeeSeed() seedVersion {
	return seedVersion{
		slug: "shopee", name: "Shopee", label: "2026-10", effective: "2026-10-01",
		notes: "Tabela documentada; escala regressiva CPF abaixo de R$ 12 assumida como 25% do preço, limitada a R$ 3,00.",
		inputs: []domain.MarketplaceInputField{
			{Key: "quantity", Label: "Quantidade no pedido", Type: "int", Default: "1"},
			{Key: "accountType", Label: "Tipo de conta", Type: "select", Options: []string{"cnpj", "cpf"}, Required: true, Default: "cnpj"},
			{Key: "ordersLast90d", Label: "Pedidos nos últimos 90 dias", Type: "int", Default: "0"},
			{Key: "campaignActive", Label: "Campanha de destaque ativa", Type: "bool", Default: "false"},
		},
		rules: []domain.MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base (20%)", Priority: 10, Enabled: true, RateBP: 2000, PriceMaxCents: 899},
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base (20%)", Priority: 10, Enabled: true, RateBP: 2000, PriceMinCents: 900, PriceMaxCents: 7999},
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base (14%)", Priority: 10, Enabled: true, RateBP: 1400, PriceMinCents: 8000, PriceMaxCents: 9999},
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base (14%)", Priority: 10, Enabled: true, RateBP: 1400, PriceMinCents: 10000, PriceMaxCents: 19999},
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Base (14%)", Priority: 10, Enabled: true, RateBP: 1400, PriceMinCents: 20000},
			{GroupKey: "fee_base", Kind: "fee", Calc: "percent_of_price", Label: "Taxa Fixa Unitária (50%)", Priority: 10, Enabled: true, RateBP: 5000, PriceMaxCents: 899, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 450, PriceMinCents: 900, PriceMaxCents: 7999, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 1600, PriceMinCents: 8000, PriceMaxCents: 9999, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 2000, PriceMinCents: 10000, PriceMaxCents: 19999, PerUnit: true},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 2600, PriceMinCents: 20000, PerUnit: true},
			{GroupKey: "commission_campaign", Kind: "commission", Calc: "percent", Label: "Campanha de destaque (+2,5 p.p.)", Priority: 20, Enabled: true, RateBP: 250, CampaignOnly: true},
			{GroupKey: "fee_cpf", Kind: "fee", Calc: "percent_of_price", Label: "Adicional CPF regressivo (< R$ 12)", Priority: 20, Enabled: true, RateBP: 2500, AccountType: "cpf", MinOrders90d: 450, PriceMaxCents: 1199, PerUnit: true},
			{GroupKey: "fee_cpf", Kind: "fee", Calc: "fixed_per_unit", Label: "Adicional CPF", Priority: 20, Enabled: true, AmountCents: 300, AccountType: "cpf", MinOrders90d: 450, PriceMinCents: 1200, PerUnit: true},
			{GroupKey: "sale_adjustment", Kind: "fee", Calc: "fixed_per_order", Label: "Devolução por culpa do vendedor", Priority: 30, Enabled: true, AmountCents: 1000, SaleStatus: "returned_seller_fault"},
		},
	}
}

func elo7Seed() seedVersion {
	return seedVersion{
		slug: "elo7", name: "Elo7", label: "2025-01 (histórico)", effective: "2025-01-01",
		notes: "Última política vigente antes do encerramento em 11/05/2026.",
		inputs: []domain.MarketplaceInputField{
			{Key: "quantity", Label: "Quantidade no pedido", Type: "int", Default: "1"},
			{Key: "exposure", Label: "Nível de exposição", Type: "select", Options: []string{"padrao", "maxima"}, Required: true, Default: "padrao"},
			{Key: "freightEligible", Label: "Elegível a frete reduzido", Type: "bool", Default: "false"},
			{Key: "freightTableCents", Label: "Frete tabela (R$)", Type: "decimal", Default: "0,00"},
		},
		rules: []domain.MarketplaceRule{
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Exposição Padrão (18%)", Priority: 10, Enabled: true, RateBP: 1800, Exposure: "padrao"},
			{GroupKey: "commission_base", Kind: "commission", Calc: "percent", Label: "Comissão Exposição Máxima (20%)", Priority: 10, Enabled: true, RateBP: 2000, Exposure: "maxima"},
			{GroupKey: "fee_base", Kind: "fee", Calc: "fixed_per_unit", Label: "Taxa Fixa Unitária", Priority: 10, Enabled: true, AmountCents: 399, PerUnit: true},
			{GroupKey: "shipping_base", Kind: "shipping", Calc: "fixed_per_order", Label: "Subsídio Frete Reduzido", Priority: 10, Enabled: true, AmountCents: 600, OrderMinCents: 7991, FreightOnly: true},
		},
	}
}
