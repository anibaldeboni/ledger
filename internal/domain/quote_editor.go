package domain

import (
	"fmt"
	"slices"
)

// QuoteEditor is the Wails form DTO; print times stay in slicer notation here.
type QuoteEditor struct {
	ID            int64                 `json:"id"`
	Name          string                `json:"name"`
	PrinterID     int64                 `json:"printerId"`
	TariffID      int64                 `json:"tariffId"`
	MarginPercent BasisPoints           `json:"marginPercent"`
	Filaments     []QuoteEditorFilament `json:"filaments"`
	FixedCosts    []QuoteFixedCost      `json:"fixedCosts"`
	FinalPrice    Cents                 `json:"finalPrice"`
	Pricing       PricingSnapshot       `json:"pricing"`
	CreatedAt     string                `json:"createdAt"`
	UpdatedAt     string                `json:"updatedAt"`
}

// QuoteEditorFilament carries the user-entered duration before domain conversion.
type QuoteEditorFilament struct {
	FilamentID int64   `json:"filamentId"`
	PrintTime  string  `json:"printTime"`
	WeightG    float64 `json:"weightG"`
}

// QuoteFromEditor converts a Wails form DTO into the decimal-hour domain model.
func QuoteFromEditor(editor QuoteEditor) (Quote, error) {
	quote := Quote{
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
			return Quote{}, fmt.Errorf("filamento %d: %w", i+1, err)
		}
		quote.Filaments = append(quote.Filaments, QuoteFilament{
			FilamentID:     filament.FilamentID,
			PrintTimeHours: hours,
			WeightG:        filament.WeightG,
		})
	}
	return quote, nil
}

// QuoteEditorFromQuote formats persisted decimal hours for the Wails form.
func QuoteEditorFromQuote(quote Quote) QuoteEditor {
	editor := QuoteEditor{
		ID:            quote.ID,
		Name:          quote.Name,
		PrinterID:     quote.PrinterID,
		TariffID:      quote.TariffID,
		MarginPercent: quote.MarginPercent,
		FixedCosts:    slices.Clone(quote.FixedCosts),
		FinalPrice:    quote.FinalPrice,
		Pricing:       clonePricingSnapshot(quote.Pricing),
		CreatedAt:     quote.CreatedAt,
		UpdatedAt:     quote.UpdatedAt,
	}
	for _, filament := range quote.Filaments {
		editor.Filaments = append(editor.Filaments, QuoteEditorFilament{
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
