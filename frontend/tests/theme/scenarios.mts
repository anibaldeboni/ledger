import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import {
  parseTheme,
  readTheme,
  resolveTheme,
  saveTheme,
} from "../../src/lib/theme.ts";

const styles = readFileSync(new URL("../../src/styles.css", import.meta.url), "utf8");
const html = readFileSync(new URL("../../index.html", import.meta.url), "utf8");
const app = readFileSync(new URL("../../src/App.tsx", import.meta.url), "utf8");
const prefs = readFileSync(new URL("../../src/lib/prefs.ts", import.meta.url), "utf8");
const themeModule = readFileSync(new URL("../../src/lib/theme.ts", import.meta.url), "utf8");
const button = readFileSync(new URL("../../src/components/ui/button.tsx", import.meta.url), "utf8");
const input = readFileSync(new URL("../../src/components/ui/input.tsx", import.meta.url), "utf8");
const nativeSelect = readFileSync(new URL("../../src/components/ui/native-select.tsx", import.meta.url), "utf8");
const translationLocales = ["pt-BR", "en", "es"];
const pages = [
  ["products", readFileSync(new URL("../../src/pages/Products.tsx", import.meta.url), "utf8")],
  ["product form", readFileSync(new URL("../../src/pages/ProductForm.tsx", import.meta.url), "utf8")],
  ["settings", readFileSync(new URL("../../src/pages/Settings.tsx", import.meta.url), "utf8")],
];
const productionPages = [
  ["production board", readFileSync(new URL("../../src/pages/ProductionBoard.tsx", import.meta.url), "utf8")],
  ["production lane", readFileSync(new URL("../../src/pages/ProductionLane.tsx", import.meta.url), "utf8")],
  ["production stage manager", readFileSync(new URL("../../src/pages/ProductionStageManager.tsx", import.meta.url), "utf8")],
  ["production settings", readFileSync(new URL("../../src/pages/ProductionSettings.tsx", import.meta.url), "utf8")],
  ["production workspace", readFileSync(new URL("../../src/pages/ProductionWorkspace.tsx", import.meta.url), "utf8")],
  ["production archive", readFileSync(new URL("../../src/pages/ProductionArchive.tsx", import.meta.url), "utf8")],
  ["production reports", readFileSync(new URL("../../src/pages/ProductionReports.tsx", import.meta.url), "utf8")],
  ["production report order", readFileSync(new URL("../../src/pages/ProductionReportOrderCard.tsx", import.meta.url), "utf8")],
  ["production filament estimates", readFileSync(new URL("../../src/pages/ProductionFilamentEstimates.tsx", import.meta.url), "utf8")],
];
const root = styles.match(/:root\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
const theme = styles.match(/@theme inline\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";
const dark = styles.match(/\.dark\s*\{([\s\S]*?)\n\}/)?.[1] ?? "";

assert.match(styles, /@custom-variant dark \(&:is\(\.dark \*\)\);/);
assert.match(dark, /color-scheme: dark;/);
assert.match(dark, /--background: #03050a;/);
assert.match(dark, /--foreground: #e6e8ea;/);

for (const [token, value] of [
  ["--background", "#f8f9fb"],
  ["--foreground", "#0b132b"],
  ["--primary", "#227776"],
  ["--primary-foreground", "#ffffff"],
  ["--accent", "#e9ebf0"],
  ["--accent-foreground", "#0b132b"],
  ["--cta", "#ea580c"],
  ["--cta-foreground", "#0b132b"],
  ["--muted-foreground", "#3a506b"],
  ["--border", "#d3d6dd"],
]) {
  assert.ok(root.includes(`${token}: ${value}`), `:root must define ${token}=${value}`);
  assert.ok(theme.includes(`--color-${token.slice(2)}: var(${token})`), `${token} must expose a Tailwind utility`);
}

const config = JSON.parse(readFileSync(new URL("../../components.json", import.meta.url), "utf8"));
assert.match(
  app,
  /fillHeight \? "md:overflow-hidden" : "md:overflow-y-auto"/,
  "the desktop main region owns scrolling while fill-height screens lock it",
);
assert.match(
  app,
  /"min-h-0 min-w-0 px-4 py-6[^"]*print:overflow-visible print:p-0"/,
  "the document owns scrolling below the desktop breakpoint",
);
assert.doesNotMatch(
  app,
  /"min-h-0 min-w-0[^"]*overflow-y-auto[^"]*"/,
  "the base main classes do not lock desktop scrolling",
);
assert.match(
  styles,
  /@media\s*\(min-width:\s*48rem\)\s*\{[\s\S]*?html,\s*body,\s*#root\s*\{[^}]*height:\s*100%;/,
  "the desktop app root must fill the viewport",
);
assert.match(
  styles,
  /@media\s*\(min-width:\s*48rem\)\s*\{[\s\S]*?html,\s*body\s*\{[^}]*overflow:\s*hidden;/,
  "the desktop document must not scroll alongside main",
);
assert.doesNotMatch(html, /<html[^>]*class="dark"/, "the redesigned light palette is the default");
const themeStorageKey = prefs.match(/theme:\s*"([^"]+)"/)?.[1];
assert.ok(themeStorageKey, "the shared pref registry must define the theme key");
assert.equal(themeStorageKey, "ledger-theme", "the stored theme key stays stable");
assert.equal(parseTheme("dark"), "dark");
assert.equal(parseTheme("system"), "system");
assert.equal(parseTheme("bogus"), "system", "an unknown stored theme follows the system");
assert.equal(parseTheme(null), "system", "a missing theme follows the system");
assert.equal(readTheme({ getItem: () => "light" }), "light", "the app restores the saved theme");
assert.equal(
  readTheme({ getItem: () => { throw new Error("storage unavailable"); } }),
  "system",
  "unavailable storage follows the system",
);
const themeWrites: Array<[string, string]> = [];
saveTheme("dark", { setItem: (key, value) => { themeWrites.push([key, value]); } });
assert.deepEqual(themeWrites, [[themeStorageKey, "dark"]], "the explicit choice is persisted");
assert.equal(resolveTheme("system", true), "dark", "system follows a dark OS");
assert.equal(resolveTheme("system", false), "light", "system follows a light OS");
assert.equal(resolveTheme("light", true), "light", "an explicit theme wins over the OS");
assert.match(themeModule, /classList\.toggle\("dark", theme === "dark"\)/, "the resolved theme must update the document root");
assert.match(app, /readTheme\(\)/, "the app must read the stored theme");
assert.match(app, /saveTheme\(next\)/, "the app must save theme changes");
assert.match(
  app,
  /resolved === "dark" \? <Sun aria-hidden="true" \/> : <Moon aria-hidden="true" \/>/,
  "the theme icon must indicate the available switch",
);
assert.match(
  app,
  /const themeAction = resolved === "dark" \? "theme\.switchToLight" : "theme\.switchToDark"/,
  "the theme button label must describe the available switch",
);
assert.match(app, /aria-label=\{t\(themeAction\)\}/, "the theme button must expose its current action accessibly");
assert.match(app, /<span>\{t\(themeAction\)\}<\/span>/, "the theme button must display its current action");
assert.match(
  html,
  new RegExp(`localStorage\\.getItem\\(["']${themeStorageKey}["']\\)[\\s\\S]*?prefers-color-scheme: dark[\\s\\S]*?classList\\.add\\(["']dark["']\\)`),
  "the saved theme, including system, must be applied before the app renders",
);
assert.ok(
  html.indexOf("localStorage") < html.indexOf('src="/src/main.tsx"'),
  "the theme bootstrap must run before the React entry point",
);
for (const locale of translationLocales) {
  const translation = JSON.parse(
    readFileSync(new URL(`../../src/i18n/locales/${locale}/translation.json`, import.meta.url), "utf8"),
  );
  assert.equal(typeof translation.theme?.switchToDark, "string", `${locale} must label the dark theme action`);
  assert.equal(typeof translation.theme?.switchToLight, "string", `${locale} must label the light theme action`);
}
assert.equal(config.style, "radix-nova");
assert.equal(config.iconLibrary, "lucide");
assert.match(styles, /@import "tailwindcss";/);
assert.match(styles, /@import "@fontsource-variable\/geist";/);
assert.doesNotMatch(styles, /Inter-Medium\.ttf/);
assert.match(input, /h-11[^"]*rounded-lg/, "the shared input owns the 44px control scale");
assert.match(nativeSelect, /h-11[^"]*rounded-lg/, "the shared select matches the input control scale");
assert.match(button, /lg:\s*"h-11/, "the shared large button owns the 44px action height");
assert.match(button, /"icon-lg":\s*"size-11"/, "the shared large icon button owns the 44px touch target");
assert.doesNotMatch(styles, /@layer base\s*\{[\s\S]*?input,\s*select\s*\{/, "control styling lives in the shared primitives, not the stylesheet");
assert.match(app, /className="[^"]*\bbg-background\b[^"]*"/);
assert.match(app, /className="[^"]*\bgrid\b[^"]*"/);

for (const selector of ["app", "sidebar", "brand", "nav-item", "language-switcher", "content", "skip-link"]) {
  assert.doesNotMatch(styles, new RegExp(`\\.${selector}\\s*\\{`), `${selector} layout must use Tailwind in JSX`);
}

const legacyClasses = new Set([
  "page-head", "products-head", "page-head-actions", "search-input", "btn",
  "btn-primary", "btn-danger", "btn-ghost", "btn-sm", "btn-icon", "th-sort",
  "error-text", "empty", "field", "row", "list", "list-row", "row-head",
  "cols-product", "cols-printer", "cols-tariff", "cols-fil", "cols-cat", "money",
  "price", "muted", "actions", "grow", "plate-row", "plate-picker", "chip",
  "toolbar", "hint", "result", "result-line", "result-final", "invalid",
]);
for (const [page, source] of pages) {
  const classNames = [...source.matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)]
    .map((match) => match[1] ?? match[2] ?? "")
    .join(" ")
    .replace(/[{}"'`$():?]/g, " ");
  const legacy = classNames.split(/\s+/).find((className) => legacyClasses.has(className));
  assert.equal(legacy, undefined, `${page} must use Tailwind and shared UI components`);
  assert.match(source, /PageHeader/, `${page} reuses the shared page-heading pattern`);
}

for (const [page, source] of pages) {
  assert.doesNotMatch(
    source,
    /style=\{\{\s*(?:margin|padding|justifySelf|flexBasis|gridTemplateColumns|alignItems|height|width)/,
    `${page} layout must use Tailwind rather than static inline styles`,
  );
}

for (const selector of [
  "products-head", "page-head-actions", "list", "list-row", "row-head",
  "cols-product", "cols-printer", "cols-tariff", "cols-fil", "cols-cat",
  "price", "result", "result-line", "result-final", "plate-row",
  "plate-picker", "chip", "muted", "toolbar", "grow",
]) {
  assert.doesNotMatch(styles, new RegExp(`\\.${selector}\\s*\\{`), `${selector} styles must be migrated to Tailwind`);
}

for (const [page, source] of productionPages) {
  const classNames = [...source.matchAll(/className=(?:"([^"]*)"|\{([^}]*)\})/g)]
    .map((match) => match[1] ?? match[2] ?? "")
    .join(" ")
    .replace(/[{}"'`$():?]/g, " ");
  const legacy = classNames.split(/\s+/).find((className) => legacyClasses.has(className));
  assert.equal(legacy, undefined, `${page} must use Tailwind and shared UI components`);
  assert.doesNotMatch(classNames, /\bproduction-[a-z-]+\b/, `${page} must not depend on production-specific CSS selectors`);
  assert.doesNotMatch(source, /classList\.(?:add|remove)\("is-dragging"\)/, `${page} must express drag states with Tailwind-compatible attributes`);
}

assert.doesNotMatch(styles, /^\.production-[\w-]+/m, "production styling must be expressed in Tailwind classes");
for (const selector of [
  "page-head", "search-input", "btn", "btn-primary", "btn-danger", "btn-ghost",
  "btn-sm", "btn-icon", "field", "block", "row", "list", "list-row", "row-head",
  "money", "muted", "empty", "error-text", "ok-text", "hint", "actions",
  "toolbar", "grow",
]) {
  assert.doesNotMatch(
    styles,
    new RegExp(`\\.${selector}(?:\\s|\\{|:|\\.)`),
    `${selector} must not remain as a legacy stylesheet selector`,
  );
}
assert.doesNotMatch(styles, /--(?:bg|surface|surface-2|border-strong|accent-ink|danger|ok|font):/, "legacy style aliases must be removed");
assert.match(button, /cta:\s*"bg-cta text-cta-foreground/);

console.log("Tailwind-first application styling invariants passed");
