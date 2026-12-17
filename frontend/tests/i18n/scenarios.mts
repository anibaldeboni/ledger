import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import i18next from "i18next";
import { brl } from "../../src/lib/format.ts";
import {
  defaultLanguage,
  languageStorageKey,
  parseLanguage,
} from "../../src/lib/language.ts";

const localeNames = ["pt-BR", "en", "es"] as const;
const catalogs = Object.fromEntries(
  localeNames.map((locale) => [
    locale,
    JSON.parse(
      readFileSync(new URL(`../../src/i18n/locales/${locale}/translation.json`, import.meta.url), "utf8"),
    ),
  ]),
) as Record<(typeof localeNames)[number], Record<string, unknown>>;

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null) return [prefix];
  return Object.entries(value).flatMap(([key, nested]) =>
    keys(nested, prefix ? `${prefix}.${key}` : key),
  );
}

const portugueseKeys = keys(catalogs["pt-BR"]).sort();
for (const locale of localeNames) {
  assert.deepEqual(keys(catalogs[locale]).sort(), portugueseKeys, `${locale} must translate every key`);
  assert.equal(JSON.stringify(catalogs[locale]).includes("US$"), false, `${locale} must not use US$ labels`);
  assert.ok(
    JSON.stringify(catalogs[locale]).includes("R$"),
    `${locale} must label money in BRL`,
  );
}

assert.equal((catalogs["pt-BR"].nav as Record<string, string>).products, "Produtos");
assert.equal((catalogs.en.nav as Record<string, string>).products, "Products");
assert.equal((catalogs.es.nav as Record<string, string>).products, "Productos");

const fixedCostSection = (locale: (typeof localeNames)[number]) =>
  (catalogs[locale].productForm as { sections: Record<string, string> }).sections
    .fixedCosts;
assert.equal(fixedCostSection("pt-BR"), "Acabamento e embalagem");
assert.equal(fixedCostSection("en"), "Finishing and packaging");
assert.equal(fixedCostSection("es"), "Acabado y embalaje");

const translator = i18next.createInstance();
await translator.init({
  resources: Object.fromEntries(localeNames.map((locale) => [locale, { translation: catalogs[locale] }])),
  lng: "pt-BR",
  fallbackLng: "pt-BR",
});
for (const locale of localeNames) {
  await translator.changeLanguage(locale);
  assert.equal(translator.t("nav.products"), (catalogs[locale].nav as Record<string, string>).products);
}

for (const locale of localeNames) {
  const currency = brl(123450, locale);
  assert.ok(currency.includes("R$"), `${locale} must display R$`);
  assert.equal(currency.includes("US$"), false, `${locale} must not display US$`);
}

const fiscalOf = (locale: (typeof localeNames)[number]) =>
  catalogs[locale].fiscal as {
    directChannel: string;
    missing: Record<string, string>;
  };
assert.equal(fiscalOf("pt-BR").directChannel, "Venda direta");
assert.equal(fiscalOf("en").directChannel, "Direct sale");
assert.equal(fiscalOf("es").directChannel, "Venta directa");
for (const locale of localeNames) {
  assert.equal(typeof fiscalOf(locale).missing.rate, "string", `${locale} must translate the missing-rate message`);
}

assert.equal(parseLanguage("en"), "en");
assert.equal(parseLanguage("es"), "es");
assert.equal(parseLanguage("fr"), defaultLanguage, "an unsupported language falls back to the default");
assert.equal(parseLanguage(null), defaultLanguage, "a missing language falls back to the default");
assert.equal(languageStorageKey, "ledger-language", "the stored language key stays stable");
const i18nSource = readFileSync(new URL("../../src/i18n.ts", import.meta.url), "utf8");
assert.match(i18nSource, /lng: readStoredLanguage\(\)/, "the app starts in the stored language");
assert.match(
  i18nSource,
  /readPref\(\s*prefStorage\(\),\s*languageStorageKey,/,
  "the stored language is read through the guarded storage",
);
assert.match(
  i18nSource,
  /writePref\(\s*prefStorage\(\),\s*languageStorageKey,/,
  "changing the language persists it",
);

const settingsOf = (locale: (typeof localeNames)[number]) =>
  catalogs[locale].settings as {
    back: string;
    hub: Record<string, string>;
  };

for (const locale of localeNames) {
  const settings = settingsOf(locale);
  assert.equal(typeof settings.back, "string", `${locale} must translate the settings back label`);
  assert.equal(
    typeof settings.hub.spoolmanConfigured,
    "string",
    `${locale} must translate the Spoolman status`,
  );
  assert.equal(
    typeof settings.hub.printersNone,
    "string",
    `${locale} must translate the printers summary`,
  );
}
assert.equal(settingsOf("pt-BR").hub.printersNone, "Nenhuma impressora cadastrada");
assert.equal(settingsOf("en").hub.spoolmanConfigured, "Configured");
assert.equal(settingsOf("es").hub.spoolmanUnconfigured, "Sin configurar");

await translator.changeLanguage("pt-BR");
assert.equal(
  translator.t("settings.hub.printersSummary", { count: 1 }),
  "1 impressora cadastrada",
  "Portuguese picks the singular summary",
);
assert.equal(
  translator.t("settings.hub.printersSummary", { count: 2 }),
  "2 impressoras cadastradas",
  "Portuguese picks the plural summary",
);
await translator.changeLanguage("en");
assert.equal(
  translator.t("settings.hub.tariffsSummary", { count: 1 }),
  "1 energy tariff",
  "English picks the singular summary",
);

const updateOf = (locale: (typeof localeNames)[number]) =>
  catalogs[locale].update as { alert: string; tooltip: string };
assert.equal(updateOf("pt-BR").alert, "Atualização disponível");
assert.equal(updateOf("en").alert, "Update available");
assert.equal(updateOf("es").alert, "Actualización disponible");
assert.equal(
  updateOf("pt-BR").tooltip,
  "Versão {{version}} disponível — clique para abrir no navegador",
);
assert.equal(
  updateOf("en").tooltip,
  "Version {{version}} available — click to open in your browser",
);
assert.equal(
  updateOf("es").tooltip,
  "Versión {{version}} disponible — haz clic para abrirla en el navegador",
);
await translator.changeLanguage("pt-BR");
assert.equal(
  translator.t("update.tooltip", { version: "v1.2.3" }),
  "Versão v1.2.3 disponível — clique para abrir no navegador",
  "the update tooltip interpolates the release version",
);

console.log("i18n resources and currency formatting passed");
