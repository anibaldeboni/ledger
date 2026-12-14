import assert from "node:assert/strict";
import {
  applyBasisPoints,
  basisPointsInput,
  centsInput,
  centsToDecimalString,
  formatBasisPoints,
  formatCents,
  materialCostCents,
  parseBasisPoints,
  parseCurrencyDigits,
} from "../../src/lib/money.ts";

assert.equal(parseCurrencyDigits("R$ 1.234,56"), 123456, "the currency mask stores integer cents");
assert.equal(parseCurrencyDigits("123456"), 123456, "digits alone are already cents");
assert.equal(parseCurrencyDigits(""), 0, "an empty currency input stores zero");
assert.equal(formatCents(123456, "pt-BR").replace(/\u00a0/g, " "), "R$ 1.234,56", "cents format as BRL");
assert.equal(centsInput(2799, "pt-BR"), "27,99", "the editable mask adds the comma while typing");
assert.equal(centsInput(123456, "pt-BR"), "1.234,56", "the editable mask groups thousands");
assert.equal(centsInput(2799, "en"), "27.99", "the editable mask follows the locale separator");
assert.equal(centsInput(0, "pt-BR"), "", "an empty currency field stays empty");

assert.equal(parseBasisPoints("14,5"), 1450, "a decimal percentage becomes basis points");
assert.equal(parseBasisPoints("14,50"), 1450, "two decimal places become basis points");
assert.equal(parseBasisPoints("0,05"), 5, "small percentages keep basis-point precision");
assert.equal(parseBasisPoints("-50"), -5000, "negative percentages keep their sign");
assert.equal(parseBasisPoints(""), 0, "an empty percentage stores zero");
assert.equal(basisPointsInput(1450), "14,50", "basis points format as an editable percentage");
assert.equal(formatBasisPoints(1450, "pt-BR").replace(/\u00a0/g, " "), "14,50%", "basis points format as percent");

assert.equal(applyBasisPoints(10000, 1400), 1400, "14% of R$100 is R$14 in cents");
assert.equal(centsToDecimalString(12345), "123.45", "CSV/text money keeps two decimal places");
assert.equal(centsToDecimalString(-5), "-0.05", "negative cents keep their sign and decimals");
assert.equal(materialCostCents(9900, 10), 99, "10 g at R$99/kg costs 99 cents");

console.log("Money integer mask and formatting probes passed");
