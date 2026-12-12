package domain

// TaxRegime identifica o enquadramento tributário da empresa.
type TaxRegime string

const (
	RegimeMEI     TaxRegime = "MEI"
	RegimeSimples TaxRegime = "SIMPLES"
)

// NCMReduction identifica o benefício fiscal aplicado a CBS/IBS.
type NCMReduction string

const (
	NCMStandard  NCMReduction = "STANDARD"   // alíquota padrão (100%)
	NCMReduced60 NCMReduction = "REDUCED_60" // redução de 60%: paga 40%
	NCMExempt    NCMReduction = "EXEMPT"     // isento
)

const (
	MissingMEIDasError          = "Informe o valor do DAS-MEI nas configurações fiscais."
	MissingProductiveHoursError = "Informe as horas produtivas por mês nas configurações fiscais."
	MissingSimplesRateError     = "Selecione uma alíquota efetiva do Simples Nacional."
	MissingHybridRatesError     = "Informe as alíquotas de CBS e IBS nas configurações fiscais."
	MissingRegimeError          = "Selecione o regime tributário nas configurações fiscais."

	ReverseInvalidPriceError = "O preço do concorrente deve ser maior que zero."
	ReverseNoQuotePriceError = "O orçamento não tem preço final para o simulador reverso."
	ReverseNegativeCostError = "Não foi possível reconstruir o custo de produção deste orçamento."
)

// FiscalRate é uma alíquota efetiva do Simples Nacional, nomeada pelo usuário.
type FiscalRate struct {
	ID   int64       `json:"id"`
	Name string      `json:"name"`
	Rate BasisPoints `json:"rate"`
}

// FiscalProfile é o perfil fiscal global da empresa.
type FiscalProfile struct {
	Regime               TaxRegime   `json:"regime"`
	DasMonthlyMEI        Cents       `json:"dasMonthlyMei"`
	ProductiveHoursMonth float64     `json:"productiveHoursMonth"`
	HybridEnabled        bool        `json:"hybridEnabled"`
	CBSRate              BasisPoints `json:"cbsRate"`
	IBSRate              BasisPoints `json:"ibsRate"`
	ReducedDasRate       BasisPoints `json:"reducedDasRate"`
	InputCreditPercent   BasisPoints `json:"inputCreditPercent"`
	DefaultFiscalRateID  int64       `json:"defaultFiscalRateId"`
}

// PricingSnapshotSchemaVersion é a versão atual do JSON de PricingSnapshot.
// Versões abaixo dela passam pela migração de dinheiro (reais/bp).
const PricingSnapshotSchemaVersion = 2

// PricingSnapshot reúne os parâmetros fiscais e comerciais de um orçamento.
type PricingSnapshot struct {
	SchemaVersion        int                  `json:"schemaVersion,omitempty"`
	MigrationError       string               `json:"migrationError,omitempty"`
	LegacySnapshot       string               `json:"legacySnapshot,omitempty"`
	TaxesEnabled         bool                 `json:"taxesEnabled"`
	Regime               TaxRegime            `json:"regime"`
	FiscalRateID         int64                `json:"fiscalRateId"`
	FiscalRateName       string               `json:"fiscalRateName"`
	FiscalRate           BasisPoints          `json:"fiscalRate"`
	DasMonthlyMEI        Cents                `json:"dasMonthlyMei"`
	ProductiveHoursMonth float64              `json:"productiveHoursMonth"`
	HybridEnabled        bool                 `json:"hybridEnabled"`
	CBSRate              BasisPoints          `json:"cbsRate"`
	IBSRate              BasisPoints          `json:"ibsRate"`
	ReducedDasRate       BasisPoints          `json:"reducedDasRate"`
	InputCreditPercent   BasisPoints          `json:"inputCreditPercent"`
	NCM                  string               `json:"ncm"`
	NCMReduction         NCMReduction         `json:"ncmReduction"`
	FailureRate          BasisPoints          `json:"failureRate"`
	Marketplace          *MarketplaceSnapshot `json:"marketplace,omitempty"`
}

// EffectiveCBIRates aplica a redução de NCM às alíquotas de CBS/IBS.
func (p PricingSnapshot) EffectiveCBIRates() (cbs, ibs BasisPoints) {
	factor := ncmFactor(p.NCMReduction)
	return ScaleBP(p.CBSRate, factor), ScaleBP(p.IBSRate, factor)
}

func ncmFactor(r NCMReduction) BasisPoints {
	switch r {
	case NCMReduced60:
		return 4000
	case NCMExempt:
		return 0
	default:
		return 10000
	}
}

func validatePricing(p PricingSnapshot) string {
	if !p.TaxesEnabled {
		return ""
	}
	switch p.Regime {
	case RegimeMEI:
		if p.DasMonthlyMEI <= 0 {
			return MissingMEIDasError
		}
		if p.ProductiveHoursMonth <= 0 {
			return MissingProductiveHoursError
		}
	case RegimeSimples:
		if p.HybridEnabled {
			if p.CBSRate <= 0 || p.IBSRate <= 0 {
				return MissingHybridRatesError
			}
			return ""
		}
		if p.FiscalRate <= 0 {
			return MissingSimplesRateError
		}
	default:
		return MissingRegimeError
	}
	return ""
}
