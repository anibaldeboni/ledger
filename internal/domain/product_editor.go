package domain

import (
	"fmt"
	"slices"
)

// ProductEditor is the Wails form DTO; print times stay in slicer notation here.
type ProductEditor struct {
	ID            int64                 `json:"id"`
	Name          string                `json:"name"`
	PrinterID     int64                 `json:"printerId"`
	TariffID      int64                 `json:"tariffId"`
	MarginPercent BasisPoints           `json:"marginPercent"`
	Filaments     []ProductEditorFilament `json:"filaments"`
	FixedCosts    []ProductFixedCost      `json:"fixedCosts"`
	FinalPrice    Cents                 `json:"finalPrice"`
	Pricing       PricingSnapshot       `json:"pricing"`
	CreatedAt     string                `json:"createdAt"`
	UpdatedAt     string                `json:"updatedAt"`
}

// ProductEditorFilament carries the user-entered duration before domain conversion.
type ProductEditorFilament struct {
	FilamentID int64   `json:"filamentId"`
	PrintTime  string  `json:"printTime"`
	WeightG    float64 `json:"weightG"`
}

// ProductFromEditor converts a Wails form DTO into the decimal-hour domain model.
func ProductFromEditor(editor ProductEditor) (Product, error) {
	product := Product{
		ID:            editor.ID,
		Name:          editor.Name,
		PrinterID:     editor.PrinterID,
		TariffID:      editor.TariffID,
		MarginPercent: editor.MarginPercent,
		FixedCosts:    slices.Clone(editor.FixedCosts),
		FinalPrice:    editor.FinalPrice,
		Pricing:       clonePricingSnapshot(editor.Pricing),
		CreatedAt:     editor.CreatedAt,
		UpdatedAt:     editor.UpdatedAt,
	}
	for i, filament := range editor.Filaments {
		hours, err := ParsePrintDuration(filament.PrintTime)
		if err != nil {
			return Product{}, fmt.Errorf("filamento %d: %w", i+1, err)
		}
		product.Filaments = append(product.Filaments, ProductFilament{
			FilamentID:     filament.FilamentID,
			PrintTimeHours: hours,
			WeightG:        filament.WeightG,
		})
	}
	return product, nil
}

// ProductEditorFromProduct formats persisted decimal hours for the Wails form.
func ProductEditorFromProduct(product Product) ProductEditor {
	editor := ProductEditor{
		ID:            product.ID,
		Name:          product.Name,
		PrinterID:     product.PrinterID,
		TariffID:      product.TariffID,
		MarginPercent: product.MarginPercent,
		FixedCosts:    slices.Clone(product.FixedCosts),
		FinalPrice:    product.FinalPrice,
		Pricing:       clonePricingSnapshot(product.Pricing),
		CreatedAt:     product.CreatedAt,
		UpdatedAt:     product.UpdatedAt,
	}
	for _, filament := range product.Filaments {
		editor.Filaments = append(editor.Filaments, ProductEditorFilament{
			FilamentID: filament.FilamentID,
			PrintTime:  FormatPrintDuration(filament.PrintTimeHours),
			WeightG:    filament.WeightG,
		})
	}
	return editor
}

func clonePricingSnapshot(pricing PricingSnapshot) PricingSnapshot {
	if pricing.Marketplace == nil {
		return pricing
	}
	marketplace := *pricing.Marketplace
	marketplace.Fields = slices.Clone(marketplace.Fields)
	for i := range marketplace.Fields {
		marketplace.Fields[i].Options = slices.Clone(marketplace.Fields[i].Options)
	}
	marketplace.Rules = slices.Clone(marketplace.Rules)
	marketplace.WeightTables = slices.Clone(marketplace.WeightTables)
	for i := range marketplace.WeightTables {
		marketplace.WeightTables[i].Rows = slices.Clone(marketplace.WeightTables[i].Rows)
	}
	pricing.Marketplace = &marketplace
	return pricing
}
