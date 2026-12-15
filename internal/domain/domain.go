// Package domain define as entidades e as regras de cálculo de produtos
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

// ProductFilament é o uso de um filamento no produto.
type ProductFilament struct {
	FilamentID     int64   `json:"filamentId"`
	PrintTimeHours float64 `json:"printTimeHours"` // horas (quantidade física)
	WeightG        float64 `json:"weightG"`        // gramas (quantidade física)
}

// ProductFixedCost é um custo fixo aplicado ao produto.
type ProductFixedCost struct {
	CategoryID int64 `json:"categoryId"`
	Value      Cents `json:"value"`
}

// Product é um produto salvo. Timestamps em RFC3339.
type Product struct {
	ID            int64              `json:"id"`
	Name          string             `json:"name"`
	PrinterID     int64              `json:"printerId"`
	TariffID      int64              `json:"tariffId"`
	MarginPercent BasisPoints        `json:"marginPercent"`
	Filaments     []ProductFilament  `json:"filaments"`
	FixedCosts    []ProductFixedCost `json:"fixedCosts"`
	FinalPrice    Cents              `json:"finalPrice"`
	Pricing       PricingSnapshot    `json:"pricing"`
	CreatedAt     string             `json:"createdAt"`
	UpdatedAt     string             `json:"updatedAt"`
}

// ProductFilamentColor identifica um filamento usado no produto, para a
// indicação de cores da listagem.
type ProductFilamentColor struct {
	ID    int64  `json:"id"`
	Name  string `json:"name"`
	Color string `json:"color"` // hex; vazio quando o filamento não tem cor
}

// ProductSummary é a linha da listagem de produtos.
type ProductSummary struct {
	ID            int64              `json:"id"`
	Name          string             `json:"name"`
	FinalPrice    Cents              `json:"finalPrice"`
	MarginPercent BasisPoints        `json:"marginPercent"`
	FixedCosts    []ProductFixedCost `json:"fixedCosts"`
	UpdatedAt     string             `json:"updatedAt"`
}

// ProductFilaments são as cores distintas usadas por um produto.
type ProductFilaments struct {
	ProductID int64                  `json:"productId"`
	Filaments []ProductFilamentColor `json:"filaments"`
}

// ProductOption é a referência mínima de um produto usada por seletores.
type ProductOption struct {
	ID   int64  `json:"id"`
	Name string `json:"name"`
}
