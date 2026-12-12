// Package domain define as entidades e as regras de cálculo de orçamentos
// de impressão 3D (portadas do calc3d).
package domain

// Printer é uma impressora cadastrada.
type Printer struct {
	ID                 int64   `json:"id"`
	Name               string  `json:"name"`
	PurchasePrice      Cents   `json:"purchasePrice"`
	ResalePrice        Cents   `json:"resalePrice"`
	LifespanHours      float64 `json:"lifespanHours"` // horas (quantidade física)
	PowerWatts         float64 `json:"powerWatts"`    // W (quantidade física)
	MaintenancePerHour Cents   `json:"maintenancePerHour"`
}

// Tariff é uma bandeira tarifária de energia.
type Tariff struct {
	ID       int64  `json:"id"`
	Name     string `json:"name"`
	KwhPrice Cents  `json:"kwhPrice"` // centavos por kWh
}

// Filament é um filamento do inventário (manual ou importado do Spoolman).
type Filament struct {
	ID         int64  `json:"id"`
	Name       string `json:"name"`
	Material   string `json:"material"`
	Color      string `json:"color"` // hex, ex: #ff0000
	PricePerKg Cents  `json:"pricePerKg"`
	Source     string `json:"source"`     // "manual" | "spoolman"
	SpoolmanID *int64 `json:"spoolmanId"` // id do spool no Spoolman, se importado
}

// CostCategory é uma categoria de custo fixo reutilizável.
type CostCategory struct {
	ID           int64  `json:"id"`
	Name         string `json:"name"`
	DefaultValue Cents  `json:"defaultValue"`
}

// QuoteFilament é o uso de um filamento no orçamento.
type QuoteFilament struct {
	FilamentID     int64   `json:"filamentId"`
	PrintTimeHours float64 `json:"printTimeHours"` // horas (quantidade física)
	WeightG        float64 `json:"weightG"`        // gramas (quantidade física)
}

// QuoteFixedCost é um custo fixo aplicado ao orçamento.
type QuoteFixedCost struct {
	CategoryID int64 `json:"categoryId"`
	Value      Cents `json:"value"`
}

// Quote é um orçamento salvo. Timestamps em RFC3339.
type Quote struct {
	ID            int64            `json:"id"`
	Name          string           `json:"name"`
	PrinterID     int64            `json:"printerId"`
	TariffID      int64            `json:"tariffId"`
	MarginPercent BasisPoints      `json:"marginPercent"`
	Filaments     []QuoteFilament  `json:"filaments"`
	FixedCosts    []QuoteFixedCost `json:"fixedCosts"`
	FinalPrice    Cents            `json:"finalPrice"`
	Pricing       PricingSnapshot  `json:"pricing"`
	CreatedAt     string           `json:"createdAt"`
	UpdatedAt     string           `json:"updatedAt"`
}

// QuoteFilamentColor identifica um filamento usado no orçamento, para a
// indicação de cores da listagem.
type QuoteFilamentColor struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Color string `json:"color"` // hex; vazio quando o filamento não tem cor
}

// QuoteSummary é a linha da listagem de orçamentos.
type QuoteSummary struct {
	ID            int64       `json:"id"`
	Name          string      `json:"name"`
	FinalPrice    Cents       `json:"finalPrice"`
	MarginPercent BasisPoints `json:"marginPercent"`
	UpdatedAt     string      `json:"updatedAt"`
}

// QuoteFilaments são as cores distintas usadas por um orçamento.
type QuoteFilaments struct {
	QuoteID   int64                `json:"quoteId"`
	Filaments []QuoteFilamentColor `json:"filaments"`
}

// QuoteOption é a referência mínima de um orçamento usada por seletores.
type QuoteOption struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}
