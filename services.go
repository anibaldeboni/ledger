package main

import (
	"fmt"
	"strconv"
	"strings"

	"ledger/internal/domain"
	"ledger/internal/spoolman"
	"ledger/internal/store"
)

// LedgerService expõe para o frontend (via bindings do Wails) todas as
// operações de cadastro e produto. O zero value não é utilizável; store deve
// vir de store.Open.
type LedgerService struct {
	store *store.Store
}

// --- Impressoras ---------------------------------------------------------------

func (s *LedgerService) ListPrinters() ([]domain.Printer, error) {
	return s.store.ListPrinters()
}

func (s *LedgerService) SavePrinter(p domain.Printer) (domain.Printer, error) {
	err := s.store.SavePrinter(&p)
	return p, err
}

func (s *LedgerService) DeletePrinter(id int64) error {
	return s.store.DeletePrinter(id)
}

// --- Bandeiras tarifárias ------------------------------------------------------

func (s *LedgerService) ListTariffs() ([]domain.Tariff, error) {
	return s.store.ListTariffs()
}

func (s *LedgerService) SaveTariff(t domain.Tariff) (domain.Tariff, error) {
	err := s.store.SaveTariff(&t)
	return t, err
}

func (s *LedgerService) DeleteTariff(id int64) error {
	return s.store.DeleteTariff(id)
}

// --- Filamentos ----------------------------------------------------------------

func (s *LedgerService) ListFilaments() ([]domain.Filament, error) {
	return s.store.ListFilaments()
}

func (s *LedgerService) SaveFilament(f domain.Filament) (domain.Filament, error) {
	err := s.store.SaveFilament(&f)
	return f, err
}

func (s *LedgerService) DeleteFilament(id int64) error {
	return s.store.DeleteFilament(id)
}

// --- Categorias de custo fixo --------------------------------------------------

func (s *LedgerService) ListCostCategories() ([]domain.CostCategory, error) {
	return s.store.ListCostCategories()
}

func (s *LedgerService) SaveCostCategory(c domain.CostCategory) (domain.CostCategory, error) {
	err := s.store.SaveCostCategory(&c)
	return c, err
}

func (s *LedgerService) DeleteCostCategory(id int64) error {
	return s.store.DeleteCostCategory(id)
}

// --- Spoolman ------------------------------------------------------------------

func (s *LedgerService) GetSpoolmanURL() (string, error) {
	return s.store.GetSpoolmanURL()
}

func (s *LedgerService) SetSpoolmanURL(url string) error {
	return s.store.SetSpoolmanURL(url)
}

// TestSpoolman tenta buscar os spools da instância informada (URL em edição
// na tela, não necessariamente a salva).
func (s *LedgerService) TestSpoolman(url string) error {
	_, err := (&spoolman.Client{BaseURL: url}).Spools()
	return err
}

// ImportSpoolman imports (upserts) non-archived spools whose remaining weight
// is not explicitly zero, and returns the number imported.
func (s *LedgerService) ImportSpoolman(url string) (int, error) {
	spools, err := (&spoolman.Client{BaseURL: url}).Spools()
	if err != nil {
		return 0, err
	}
	filaments := spoolman.Filaments(spools)
	if err := s.store.SaveFilaments(filaments); err != nil {
		return 0, err
	}
	return len(filaments), nil
}

// --- Produtos ----------------------------------------------------------------

func (s *LedgerService) ListProducts() ([]domain.ProductSummary, error) {
	return s.store.ListProducts()
}

func (s *LedgerService) ListProductOptions() ([]domain.ProductOption, error) {
	return s.store.ListProductOptions()
}

func (s *LedgerService) ListProductFilaments(productIDs []int64) ([]domain.ProductFilaments, error) {
	return s.store.ListProductFilaments(productIDs)
}

func (s *LedgerService) GetProduct(id int64) (domain.ProductEditor, error) {
	product, err := s.store.GetProduct(id)
	if err != nil {
		return domain.ProductEditor{}, err
	}
	return domain.ProductEditorFromProduct(product), nil
}

// CalculateProduct calcula o produto sem salvá-lo (botão Calcular do formulário).
func (s *LedgerService) CalculateProduct(form domain.ProductEditor) (domain.Costs, error) {
	product, err := domain.ProductFromEditor(form)
	if err != nil {
		return domain.Costs{}, err
	}
	return s.store.CalculateProduct(&product)
}

func (s *LedgerService) SaveProduct(form domain.ProductEditor) (domain.ProductEditor, error) {
	product, err := domain.ProductFromEditor(form)
	if err != nil {
		return domain.ProductEditor{}, err
	}
	if err := s.store.SaveProduct(&product); err != nil {
		return domain.ProductEditor{}, err
	}
	return domain.ProductEditorFromProduct(product), nil
}

func (s *LedgerService) DeleteProduct(id int64) error {
	return s.store.DeleteProduct(id)
}

// --- Perfil fiscal -------------------------------------------------------------

func (s *LedgerService) GetFiscalProfile() (domain.FiscalProfile, error) {
	return s.store.GetFiscalProfile()
}

func (s *LedgerService) SaveFiscalProfile(profile domain.FiscalProfile) (domain.FiscalProfile, error) {
	if err := s.store.SaveFiscalProfile(&profile); err != nil {
		return domain.FiscalProfile{}, err
	}
	return profile, nil
}

func (s *LedgerService) ListFiscalRates() ([]domain.FiscalRate, error) {
	return s.store.ListFiscalRates()
}

func (s *LedgerService) SaveFiscalRate(rate domain.FiscalRate) (domain.FiscalRate, error) {
	if err := s.store.SaveFiscalRate(&rate); err != nil {
		return domain.FiscalRate{}, err
	}
	return rate, nil
}

func (s *LedgerService) DeleteFiscalRate(id int64) error {
	return s.store.DeleteFiscalRate(id)
}

// --- Simulador reverso ---------------------------------------------------------

// ReverseProduct calcula quanto sobra ao praticar o preço do concorrente.
func (s *LedgerService) ReverseProduct(productID int64, competitorPrice domain.Cents) (domain.ReverseResult, error) {
	product, err := s.store.GetProduct(productID)
	if err != nil {
		return domain.ReverseResult{}, err
	}
	return domain.Reverse(domain.ReverseInput{
		ProductName:          product.Name,
		ProductFinalPrice:    product.FinalPrice,
		ProductMarginPercent: product.MarginPercent,
		Pricing:            product.Pricing,
		CompetitorPrice:    competitorPrice,
	})
}

// --- Marketplaces --------------------------------------------------------------

func (s *LedgerService) ListMarketplaces() ([]domain.Marketplace, error) {
	return s.store.ListMarketplaces()
}

func (s *LedgerService) GetMarketplaceVersion(id int64) (domain.MarketplaceVersion, error) {
	return s.store.GetMarketplaceVersion(id)
}

func (s *LedgerService) SaveMarketplaceVersion(version domain.MarketplaceVersion) (domain.MarketplaceVersion, error) {
	if err := s.store.SaveMarketplaceVersion(&version); err != nil {
		return domain.MarketplaceVersion{}, err
	}
	return version, nil
}

func (s *LedgerService) DuplicateMarketplaceVersion(id int64, label string) (domain.MarketplaceVersion, error) {
	return s.store.DuplicateMarketplaceVersion(id, label)
}

func (s *LedgerService) ActivateMarketplaceVersion(id int64) error {
	return s.store.ActivateMarketplaceVersion(id)
}

func (s *LedgerService) DeleteMarketplaceVersion(id int64) error {
	return s.store.DeleteMarketplaceVersion(id)
}

func (s *LedgerService) CreateMarketplace(name string) (domain.Marketplace, error) {
	return s.store.CreateMarketplace(name)
}

func (s *LedgerService) DeleteMarketplace(id int64) error {
	return s.store.DeleteMarketplace(id)
}

func (s *LedgerService) RestoreMarketplaceDefaults() error {
	return s.store.RestoreMarketplaceDefaults()
}

func (s *LedgerService) ExportMarketplaceVersion(id int64) (string, error) {
	return s.store.ExportMarketplaceVersion(id)
}

func (s *LedgerService) ImportMarketplaceVersion(marketplaceID int64, raw string) (domain.MarketplaceVersion, error) {
	return s.store.ImportMarketplaceVersion(marketplaceID, raw)
}

// GetMarketplaceSnapshot returns the active version with default inputs.
func (s *LedgerService) GetMarketplaceSnapshot(marketplaceID int64) (domain.MarketplaceSnapshot, error) {
	marketplaces, err := s.store.ListMarketplaces()
	if err != nil {
		return domain.MarketplaceSnapshot{}, err
	}
	for _, marketplace := range marketplaces {
		if marketplace.ID != marketplaceID {
			continue
		}
		for _, summary := range marketplace.Versions {
			if !summary.Active {
				continue
			}
			version, err := s.store.GetMarketplaceVersion(summary.ID)
			if err != nil {
				return domain.MarketplaceSnapshot{}, err
			}
			return domain.MarketplaceSnapshot{
				MarketplaceID:   marketplace.ID,
				VersionID:       version.ID,
				MarketplaceName: marketplace.Name,
				VersionLabel:    version.Label,
				EffectiveFrom:   version.EffectiveFrom,
				Inputs:          marketplaceDefaultInputs(version.Inputs),
				Fields:          version.Inputs,
				Rules:           version.Rules,
				WeightTables:    version.WeightTables,
			}, nil
		}
	}
	return domain.MarketplaceSnapshot{}, fmt.Errorf("marketplace %d não encontrado ou sem versão ativa", marketplaceID)
}

func marketplaceDefaultInputs(fields []domain.MarketplaceInputField) domain.MarketplaceInputs {
	inputs := domain.MarketplaceInputs{Quantity: 1}
	for _, field := range fields {
		switch field.Key {
		case "listingType":
			inputs.ListingType = field.Default
		case "category":
			inputs.Category = field.Default
		case "exposure":
			inputs.Exposure = field.Default
		case "shippingMode":
			inputs.ShippingMode = field.Default
		case "reputation":
			inputs.Reputation = field.Default
		case "accountType":
			inputs.AccountType = field.Default
		case "saleStatus":
			inputs.SaleStatus = field.Default
		case "quantity":
			inputs.Quantity = atoiOrZero(field.Default)
		case "ordersLast90d":
			inputs.OrdersLast90d = atoiOrZero(field.Default)
		case "campaignActive":
			inputs.CampaignActive = field.Default == "true"
		case "freightEligible":
			inputs.FreightEligible = field.Default == "true"
		case "weightG":
			inputs.WeightG = parseInt64OrZero(field.Default)
		case "heightMm":
			inputs.HeightMM = parseInt64OrZero(field.Default)
		case "widthMm":
			inputs.WidthMM = parseInt64OrZero(field.Default)
		case "lengthMm":
			inputs.LengthMM = parseInt64OrZero(field.Default)
		}
	}
	if inputs.Quantity <= 0 {
		inputs.Quantity = 1
	}
	return inputs
}

func atoiOrZero(raw string) int {
	value, err := strconv.Atoi(strings.TrimSpace(raw))
	if err != nil {
		return 0
	}
	return value
}

func parseInt64OrZero(raw string) int64 {
	value, err := strconv.ParseInt(strings.TrimSpace(raw), 10, 64)
	if err != nil {
		return 0
	}
	return value
}
