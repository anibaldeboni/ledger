package domain

// Marketplace is a configured sales platform.
type Marketplace struct {
	ID       int64                       `json:"id"`
	Slug     string                      `json:"slug"`
	Name     string                      `json:"name"`
	Builtin  bool                        `json:"builtin"`
	Notes    string                      `json:"notes"`
	Versions []MarketplaceVersionSummary `json:"versions,omitempty"`
}

// MarketplaceVersionSummary is the version header used by selectors.
type MarketplaceVersionSummary struct {
	ID            int64  `json:"id"`
	MarketplaceID int64  `json:"marketplaceId"`
	Revision      int    `json:"revision"`
	Label         string `json:"label"`
	EffectiveFrom string `json:"effectiveFrom"`
	Active        bool   `json:"active"`
}

// MarketplaceInputField describes one generic input rendered by the UI.
type MarketplaceInputField struct {
	Key      string   `json:"key"`
	Label    string   `json:"label"`
	Type     string   `json:"type"` // select | bool | int | decimal
	Options  []string `json:"options,omitempty"`
	Required bool     `json:"required"`
	Default  string   `json:"default"`
}

// MarketplaceVersion is one editable revision of a marketplace's rules.
type MarketplaceVersion struct {
	ID            int64                    `json:"id"`
	MarketplaceID int64                    `json:"marketplaceId"`
	Revision      int                      `json:"revision"`
	Label         string                   `json:"label"`
	EffectiveFrom string                   `json:"effectiveFrom"`
	Active        bool                     `json:"active"`
	Notes         string                   `json:"notes"`
	Inputs        []MarketplaceInputField  `json:"inputs"`
	Rules         []MarketplaceRule        `json:"rules"`
	WeightTables  []MarketplaceWeightTable `json:"weightTables"`
}

// MarketplaceRule is one data-driven condition/action row.
type MarketplaceRule struct {
	ID            int64       `json:"id"`
	VersionID     int64       `json:"versionId"`
	GroupKey      string      `json:"groupKey"`
	Kind          string      `json:"kind"` // commission | fee | shipping | fee_cap
	Calc          string      `json:"calc"` // percent | fixed_per_unit | fixed_per_order | percent_of_price | weight_table | input_amount | fee_percent | fee_cap
	Label         string      `json:"label"`
	Priority      int         `json:"priority"`
	Enabled       bool        `json:"enabled"`
	RateBP        BasisPoints `json:"rateBp"`
	AmountCents   Cents       `json:"amountCents"`
	WeightTableID int64       `json:"weightTableId"`
	CapBP         BasisPoints `json:"capBp"`
	CapBase       string      `json:"capBase"` // unit | order
	TargetGroup   string      `json:"targetGroup"`
	PerUnit       bool        `json:"perUnit"`
	PriceMinCents Cents       `json:"priceMinCents"`
	PriceMaxCents Cents       `json:"priceMaxCents"`
	OrderMinCents Cents       `json:"orderMinCents"`
	OrderMaxCents Cents       `json:"orderMaxCents"`
	WeightMinG    int64       `json:"weightMinG"`
	WeightMaxG    int64       `json:"weightMaxG"`
	ListingType   string      `json:"listingType"`
	Category      string      `json:"category"`
	Exposure      string      `json:"exposure"`
	ShippingMode  string      `json:"shippingMode"`
	Reputation    string      `json:"reputation"`
	AccountType   string      `json:"accountType"`
	SaleStatus    string      `json:"saleStatus"`
	MinOrders90d  int         `json:"minOrders90d"`
	CampaignOnly  bool        `json:"campaignOnly"`
	FreightOnly   bool        `json:"freightEligibleOnly"`
	Notes         string      `json:"notes"`
}

// MarketplaceWeightTable is a weight × price table.
type MarketplaceWeightTable struct {
	ID        int64                  `json:"id"`
	VersionID int64                  `json:"versionId"`
	Name      string                 `json:"name"`
	Rows      []MarketplaceWeightRow `json:"rows"`
}

// MarketplaceWeightRow is one bracket of a weight table.
type MarketplaceWeightRow struct {
	ID            int64  `json:"id"`
	TableID       int64  `json:"tableId"`
	Priority      int    `json:"priority"`
	WeightMinG    int64  `json:"weightMinG"`
	WeightMaxG    int64  `json:"weightMaxG"`
	PriceMinCents Cents  `json:"priceMinCents"`
	PriceMaxCents Cents  `json:"priceMaxCents"`
	Reputation    string `json:"reputation"`
	AmountCents   Cents  `json:"amountCents"`
}

// MarketplaceInputs are the product/order attributes used by rule conditions.
type MarketplaceInputs struct {
	ListingType       string `json:"listingType"`
	Category          string `json:"category"`
	Exposure          string `json:"exposure"`
	ShippingMode      string `json:"shippingMode"`
	Reputation        string `json:"reputation"`
	AccountType       string `json:"accountType"`
	SaleStatus        string `json:"saleStatus"`
	OrdersLast90d     int    `json:"ordersLast90d"`
	CampaignActive    bool   `json:"campaignActive"`
	FreightEligible   bool   `json:"freightEligible"`
	Quantity          int    `json:"quantity"`
	WeightG           int64  `json:"weightG"`
	HeightMM          int64  `json:"heightMm"`
	WidthMM           int64  `json:"widthMm"`
	LengthMM          int64  `json:"lengthMm"`
	FreightTableCents Cents  `json:"freightTableCents"`
}

// MarketplaceSnapshot freezes a version and the product inputs in a product.
type MarketplaceSnapshot struct {
	MarketplaceID   int64                    `json:"marketplaceId"`
	VersionID       int64                    `json:"versionId"`
	MarketplaceName string                   `json:"marketplaceName"`
	VersionLabel    string                   `json:"versionLabel"`
	EffectiveFrom   string                   `json:"effectiveFrom"`
	Inputs          MarketplaceInputs        `json:"inputs"`
	Fields          []MarketplaceInputField  `json:"fields,omitempty"`
	Rules           []MarketplaceRule        `json:"rules"`
	WeightTables    []MarketplaceWeightTable `json:"weightTables"`
}

// ItemTarifa is one line of the marketplace audit trail.
type ItemTarifa struct {
	RuleID      int64       `json:"ruleId"`
	Group       string      `json:"group"`
	Label       string      `json:"label"`
	Kind        string      `json:"kind"`
	BaseCents   Cents       `json:"baseCents"`
	RateBP      BasisPoints `json:"rateBp"`
	AmountCents Cents       `json:"amountCents"`
	Detail      string      `json:"detail"`
}

// MarketplaceWarning describes a tariff step/dead zone.
type MarketplaceWarning struct {
	Code           string `json:"code"`
	AtCents        Cents  `json:"atCents"`
	BeforeCents    Cents  `json:"beforeCents"`
	AfterCents     Cents  `json:"afterCents"`
	RecoverAtCents Cents  `json:"recoverAtCents"`
	Message        string `json:"message"`
}

// MarketplaceResult is the exact marketplace fee result for one order.
type MarketplaceResult struct {
	GrossCents Cents                `json:"grossCents"`
	FeesCents  Cents                `json:"feesCents"`
	NetCents   Cents                `json:"netCents"`
	Items      []ItemTarifa         `json:"items"`
	Warnings   []MarketplaceWarning `json:"warnings,omitempty"`
}
