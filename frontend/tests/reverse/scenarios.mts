import assert from "node:assert/strict";
import { readFile } from "node:fs/promises";
import { reverseBreakdownRows } from "../../src/lib/reverse.ts";

// Híbrido: CBS e IBS positivos aparecem entre o frete e o total de impostos.
const hybrid = reverseBreakdownRows({ freight: 0, cbs: 135, ibs: 75, taxes: 225 });
assert.deepEqual(
  hybrid.map((row) => row.key),
  ["cbs", "ibs", "taxes"],
  "híbrido mostra CBS, IBS e impostos",
);
assert.deepEqual(
  hybrid.map((row) => row.labelKey),
  ["reverse.cbs", "reverse.ibs", "reverse.taxes"],
  "rótulos vêm das chaves i18n existentes",
);
assert.deepEqual(
  hybrid.map((row) => row.value),
  [135, 75, 225],
  "valores permanecem em centavos",
);

// MEI/tradicional: sem CBS/IBS, apenas o total de impostos.
const mei = reverseBreakdownRows({ freight: 0, cbs: 0, ibs: 0, taxes: 49 });
assert.deepEqual(mei.map((row) => row.key), ["taxes"]);
assert.equal(mei[0].labelKey, "reverse.taxes");

// Frete positivo entra antes dos impostos.
const withFreight = reverseBreakdownRows({ freight: 125, cbs: 0, ibs: 0, taxes: 10 });
assert.deepEqual(withFreight.map((row) => row.key), ["freight", "taxes"]);

// Sem valores positivos nenhuma linha condicional é renderizada.
assert.deepEqual(reverseBreakdownRows({ freight: 0, cbs: 0, ibs: 0, taxes: 0 }), []);

const reverseSimulator = await readFile(
  new URL("../../src/pages/ReverseSimulator.tsx", import.meta.url),
  "utf8",
);
assert.match(reverseSimulator, /<SearchCombobox/, "the reverse simulator uses the searchable combobox");
assert.doesNotMatch(reverseSimulator, /NativeSelect/, "the reverse simulator no longer uses a native product select");
assert.match(
  reverseSimulator,
  /orders\.items\.productSearchPlaceholder/,
  "the product combobox reuses the searchable product placeholder",
);
