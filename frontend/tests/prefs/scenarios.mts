import assert from "node:assert/strict";
import {
  prefKeys,
  prefStorage,
  readPref,
  writePref,
} from "../../src/lib/prefs.ts";

function parseSize(raw: string | null): number {
  const size = Number(raw);
  if (raw === null || !Number.isFinite(size)) throw new Error("invalid size");
  return size;
}

const storageWith = (value: string | null) => ({ getItem: () => value });

assert.equal(
  readPref(storageWith("7"), prefKeys.productSort, parseSize, 25),
  7,
  "a stored value is read back",
);
assert.equal(
  readPref(storageWith("abc"), prefKeys.productSort, parseSize, 25),
  25,
  "an unparsable value falls back",
);
assert.equal(
  readPref(storageWith(null), prefKeys.productSort, parseSize, 25),
  25,
  "a missing value falls back",
);
assert.equal(
  readPref(
    { getItem: () => { throw new Error("storage unavailable"); } },
    prefKeys.theme,
    (raw) => String(raw),
    "system",
  ),
  "system",
  "an unavailable storage falls back",
);

const writes: Array<[string, string]> = [];
writePref(
  { setItem: (key, value) => { writes.push([key, value]); } },
  prefKeys.productSort,
  "name:asc",
);
assert.deepEqual(writes, [[prefKeys.productSort, "name:asc"]], "writes under the requested key");
writePref(
  { setItem: () => { throw new Error("quota exceeded"); } },
  prefKeys.productSort,
  "name:asc",
);

assert.equal(prefStorage(), null, "outside a browser the guarded storage is absent");
assert.equal(
  readPref(null, prefKeys.theme, (raw) => String(raw), "system"),
  "system",
  "a missing storage falls back",
);
writePref(null, prefKeys.theme, "dark");

assert.equal(
  "productPageSize" in prefKeys,
  false,
  "the fixed page-size preference is gone",
);
const keys = Object.values(prefKeys);
assert.equal(new Set(keys).size, keys.length, "pref keys are unique");
for (const key of keys) {
  assert.match(key, /^ledger-[a-z-]+$/, `${key} stays namespaced`);
}

console.log("ui preferences layer passed");
