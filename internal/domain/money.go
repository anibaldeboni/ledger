package domain

import "strconv"

// Cents is an exact monetary amount in centavos (1 BRL = 100 cents).
type Cents int64

// BasisPoints is an exact rate in basis points (1% = 100 bp, 100% = 10000 bp).
type BasisPoints int64

func (c Cents) String() string {
	sign := ""
	value := int64(c)
	if value < 0 {
		sign = "-"
		value = -value
	}
	fraction := strconv.FormatInt(value%CentsPerBRL, 10)
	if value%CentsPerBRL < 10 {
		fraction = "0" + fraction
	}
	return sign + strconv.FormatInt(value/CentsPerBRL, 10) + "." + fraction
}

func (b BasisPoints) String() string {
	sign := ""
	value := int64(b)
	if value < 0 {
		sign = "-"
		value = -value
	}
	fraction := strconv.FormatInt(value%BasisPointsPerPercent, 10)
	if value%BasisPointsPerPercent < 10 {
		fraction = "0" + fraction
	}
	return sign + strconv.FormatInt(value/BasisPointsPerPercent, 10) + "." + fraction
}

const (
	// CentsPerBRL converts a BRL amount to cents.
	CentsPerBRL int64 = 100
	// BasisPointsPerPercent converts a percentage to basis points.
	BasisPointsPerPercent int64 = 100
	// BasisPointsScale is 100% in basis points.
	BasisPointsScale int64 = 10000
)

// RoundDiv divides n by d with half-up rounding (away from zero on ties).
func RoundDiv(n, d int64) int64 {
	if d == 0 {
		return 0
	}
	if n >= 0 {
		return (n + d/2) / d
	}
	return -((-n + d/2) / d)
}

// CeilDiv divides n by d rounding toward positive infinity.
func CeilDiv(n, d int64) int64 {
	if d == 0 {
		return 0
	}
	if n >= 0 {
		return (n + d - 1) / d
	}
	return -((-n) / d)
}

// MulDiv multiplies a by b and divides by d with half-up rounding.
func MulDiv(a, b, d int64) int64 {
	return RoundDiv(a*b, d)
}

// ApplyBP applies a basis-point rate to a monetary amount.
func ApplyBP(amount Cents, rate BasisPoints) Cents {
	return Cents(MulDiv(int64(amount), int64(rate), BasisPointsScale))
}

// ScaleBP scales a basis-point rate by another basis-point factor (10000 = 100%).
func ScaleBP(rate, factor BasisPoints) BasisPoints {
	return BasisPoints(MulDiv(int64(rate), int64(factor), BasisPointsScale))
}
