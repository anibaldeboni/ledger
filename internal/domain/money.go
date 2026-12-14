package domain

import (
	"math"
	"math/big"
	"strconv"
)

// Cents is an exact monetary amount in centavos (1 BRL = 100 cents).
type Cents int64

// BasisPoints is an exact rate in basis points (1% = 100 bp, 100% = 10000 bp).
type BasisPoints int64

func formatScaled(value, divisor int64) string {
	sign := ""
	magnitude := uint64(value)
	if value < 0 {
		sign = "-"
		magnitude = uint64(-(value + 1)) + 1
	}
	div := uint64(divisor)
	fraction := strconv.FormatUint(magnitude%div, 10)
	if magnitude%div < 10 {
		fraction = "0" + fraction
	}
	return sign + strconv.FormatUint(magnitude/div, 10) + "." + fraction
}

func (c Cents) String() string {
	return formatScaled(int64(c), CentsPerBRL)
}

func (b BasisPoints) String() string {
	return formatScaled(int64(b), BasisPointsPerPercent)
}

const (
	// CentsPerBRL converts a BRL amount to cents.
	CentsPerBRL int64 = 100
	// BasisPointsPerPercent converts a percentage to basis points.
	BasisPointsPerPercent int64 = 100
	// BasisPointsScale is 100% in basis points.
	BasisPointsScale int64 = 10000
)

func clampBigInt(value *big.Int) int64 {
	if value.IsInt64() {
		return value.Int64()
	}
	if value.Sign() > 0 {
		return math.MaxInt64
	}
	return math.MinInt64
}

func roundDivBig(n *big.Int, d int64) int64 {
	if d == 0 || n.Sign() == 0 {
		return 0
	}
	num := new(big.Int).Set(n)
	den := big.NewInt(d)
	half := big.NewInt(d / 2)
	negative := n.Sign() < 0
	if negative {
		num.Neg(num)
	}
	num.Add(num, half)
	num.Quo(num, den)
	if negative {
		num.Neg(num)
	}
	return clampBigInt(num)
}

// RoundDiv divides n by d with half-up rounding (away from zero on ties).
func RoundDiv(n, d int64) int64 {
	return roundDivBig(big.NewInt(n), d)
}

// CeilDiv divides n by d rounding toward positive infinity.
func CeilDiv(n, d int64) int64 {
	if d == 0 || n == 0 {
		return 0
	}
	den := big.NewInt(d)
	num := big.NewInt(n)
	if n >= 0 {
		num.Add(num, new(big.Int).Sub(den, big.NewInt(1)))
		num.Quo(num, den)
		return clampBigInt(num)
	}
	num.Neg(num)
	num.Quo(num, den)
	num.Neg(num)
	return clampBigInt(num)
}

func mulDivAll(d int64, factors ...int64) int64 {
	product := big.NewInt(1)
	for _, factor := range factors {
		product.Mul(product, big.NewInt(factor))
	}
	return roundDivBig(product, d)
}

func mulDivTruncAll(d int64, factors ...int64) int64 {
	if d == 0 {
		return 0
	}
	product := big.NewInt(1)
	for _, factor := range factors {
		product.Mul(product, big.NewInt(factor))
	}
	product.Quo(product, big.NewInt(d))
	return clampBigInt(product)
}

// MulDiv multiplies a by b and divides by d with half-up rounding.
func MulDiv(a, b, d int64) int64 {
	return mulDivAll(d, a, b)
}

func satAdd(a, b int64) int64 {
	if b > 0 && a > math.MaxInt64-b {
		return math.MaxInt64
	}
	if b < 0 && a < math.MinInt64-b {
		return math.MinInt64
	}
	return a + b
}

func satSub(a, b int64) int64 {
	if b > 0 && a < math.MinInt64+b {
		return math.MinInt64
	}
	if b < 0 && a > math.MaxInt64+b {
		return math.MaxInt64
	}
	return a - b
}

func satMul(a, b int64) int64 {
	if a == 0 || b == 0 {
		return 0
	}
	switch {
	case a > 0 && b > 0:
		if a > math.MaxInt64/b {
			return math.MaxInt64
		}
	case a > 0 && b < 0:
		if b < math.MinInt64/a {
			return math.MinInt64
		}
	case a < 0 && b > 0:
		if a < math.MinInt64/b {
			return math.MinInt64
		}
	default:
		if a < math.MaxInt64/b {
			return math.MaxInt64
		}
	}
	return a * b
}

// ApplyBP applies a basis-point rate to a monetary amount.
func ApplyBP(amount Cents, rate BasisPoints) Cents {
	return Cents(MulDiv(int64(amount), int64(rate), BasisPointsScale))
}

// ScaleBP scales a basis-point rate by another basis-point factor (10000 = 100%).
func ScaleBP(rate, factor BasisPoints) BasisPoints {
	return BasisPoints(MulDiv(int64(rate), int64(factor), BasisPointsScale))
}
