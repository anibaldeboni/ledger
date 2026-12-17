import assert from "node:assert/strict";
import { readdirSync, readFileSync, statSync } from "node:fs";
import { join } from "node:path";
import { fileURLToPath } from "node:url";

const srcDir = fileURLToPath(new URL("../../src", import.meta.url));
const repoFile = (path: string) =>
  readFileSync(new URL(`../../../${path}`, import.meta.url), "utf8");
const page = (name: string) =>
  readFileSync(new URL(`../../src/pages/${name}`, import.meta.url), "utf8");

// S1 — default window is 16:9 (1600x900), centered, free to resize.
const mainGo = repoFile("main.go");
assert.match(mainGo, /Width:\s*1600,/, "the default window opens 1600px wide");
assert.match(mainGo, /Height:\s*900,/, "the default window opens 900px tall for a 16:9 frame");
assert.match(
  mainGo,
  /InitialPosition:\s*application\.WindowCentered,/,
  "the default window opens centered",
);
assert.match(mainGo, /MinWidth:\s*900,/, "the minimum width stays 900px");
assert.match(mainGo, /MinHeight:\s*600,/, "the minimum height stays 600px");
assert.doesNotMatch(mainGo, /AspectRatio|aspect-ratio/i, "resizing is not locked to a ratio");

// S2 — no page is capped to a centered max width anymore.
function walk(dir: string): string[] {
  return readdirSync(dir).flatMap((entry) => {
    const full = join(dir, entry);
    return statSync(full).isDirectory() ? walk(full) : [full];
  });
}
for (const file of walk(srcDir).filter((path) => /\.(?:tsx?|css)$/.test(path))) {
  assert.doesNotMatch(
    readFileSync(file, "utf8"),
    /max-w-7xl/,
    `${file.slice(srcDir.length + 1)} must use the full available width`,
  );
}
const app = readFileSync(join(srcDir, "App.tsx"), "utf8");
assert.match(
  app,
  /className=\{cn\(\s*"w-full",\s*fillHeight && "md:h-full md:min-h-0",?\s*\)\}/,
  "the app content wrapper fills the available width",
);
const workspace = page("ProductionWorkspace.tsx");
for (const tab of ["archive", "reports", "settings"]) {
  assert.match(
    workspace,
    new RegExp(`<TabsContent value="${tab}">\\s*<Production`),
    `the production ${tab} tab uses the available width`,
  );
}

// S3/S4 — product form: card columns driven by the card area width.
const productForm = page("ProductForm.tsx");
assert.match(
  productForm,
  /xl:grid-cols-\[minmax\(0,1fr\)_20rem\]/,
  "the product summary stays a fixed sticky rail outside the card columns",
);
assert.match(productForm, /@container min-w-0/, "the card area is a size container");
assert.match(
  productForm,
  /grid grid-cols-1 items-start gap-5 @min-\[960px\]:grid-cols-2 @min-\[1440px\]:grid-cols-3/,
  "product cards become 2 columns at 960px and 3 at 1440px of card-area width",
);
assert.match(productForm, /<Card className="order-1">/, "the setup card opens the product card order");
assert.match(
  productForm,
  /<Card className="order-2">/,
  "the price card sits beside setup when columns exist and below it in a single column",
);
assert.match(
  productForm,
  /<Card className="order-3">/,
  "the tax card follows setup and price",
);
assert.match(
  productForm,
  /<Card className="order-5 @min-\[960px\]:order-4 @min-\[1440px\]:order-5">/,
  "fixed costs take column 2 in 2 columns and column 3 of row 2 in 3 columns",
);
assert.match(
  productForm,
  /<Card className="order-4 @min-\[960px\]:order-5 @min-\[960px\]:col-span-full @min-\[1440px\]:order-4 @min-\[1440px\]:col-span-2">/,
  "filaments spans the full width in 2 columns and two columns in 3 columns",
);
assert.match(
  productForm,
  /<CardContent className="@container flex flex-col gap-5">[\s\S]*?@min-\[42rem\]:grid-cols-3/,
  "the fiscal fields use three inner columns only when the card is wide",
);

// S3/S4 — order form: card columns driven by the card area width.
const orderForm = page("OrderForm.tsx");
assert.match(
  orderForm,
  /xl:grid-cols-\[minmax\(0,1fr\)_22rem\]/,
  "the order summary stays a fixed sticky rail outside the card columns",
);
assert.match(orderForm, /@container min-w-0/, "the card area is a size container");
assert.match(
  orderForm,
  /grid grid-cols-1 items-start gap-5 @min-\[960px\]:grid-cols-2 @min-\[1440px\]:grid-cols-3/,
  "order cards become 2 columns at 960px and 3 at 1440px of card-area width",
);
assert.match(orderForm, /<Card className="@min-\[960px\]:order-1">/, "client card opens row 1");
assert.match(orderForm, /<Card className="@min-\[960px\]:order-2">/, "channel and values card sits beside the client");
assert.match(
  orderForm,
  /<Card className="@min-\[960px\]:col-span-full @min-\[960px\]:order-3 @min-\[1440px\]:order-4">/,
  "order items span the full width on their own row",
);
assert.match(
  orderForm,
  /<Card className="@min-\[960px\]:col-span-full @min-\[960px\]:order-4 @min-\[1440px\]:col-span-1 @min-\[1440px\]:order-3">/,
  "fixed costs span full width in 2 columns and take column 3 in 3 columns",
);

// S5 — reverse simulator becomes two real columns instead of a 22rem rail.
const reverse = page("ReverseSimulator.tsx");
assert.match(reverse, /@container/, "the reverse simulator responds to its available width");
assert.match(
  reverse,
  /grid gap-6 @min-\[960px\]:grid-cols-2 @min-\[960px\]:items-start/,
  "the input and result cards split into two columns when the area is wide enough",
);
assert.doesNotMatch(reverse, /xl:grid-cols-\[minmax\(0,1fr\)_22rem\]/, "the old side rail is gone");
assert.doesNotMatch(reverse, /xl:sticky/, "the result card is no longer a sticky side rail");

// S5 — single-card settings stay readable; fiscal cards follow the column rule.
assert.match(page("SettingsOrders.tsx"), /<Card className="max-w-3xl">/, "the order settings card is capped at a readable width");
assert.doesNotMatch(page("SettingsOrders.tsx"), /xl:grid-cols-2/, "the order settings card is no longer a two-column grid");
assert.match(page("SettingsSpoolman.tsx"), /<Card className="max-w-3xl">/, "the Spoolman card is capped at a readable width");
const fiscal = page("SettingsFiscal.tsx");
assert.match(fiscal, /@container/, "fiscal settings respond to the available width");
assert.match(
  fiscal,
  /grid grid-cols-1 items-start gap-4 @min-\[960px\]:grid-cols-2/,
  "the fiscal profile and rates cards split into two columns on wide areas",
);
assert.match(
  fiscal,
  /<CardContent className="@container flex flex-col gap-5">[\s\S]*?@min-\[42rem\]:grid-cols-4/,
  "the reform fields use four inner columns only when the card is wide",
);

// Update alert card in the sidebar footer.
const updateAlert = readFileSync(join(srcDir, "components/update-alert.tsx"), "utf8");
assert.match(
  app,
  /import \{ UpdateAlert \} from "\.\/components\/update-alert";/,
  "the app imports the update alert card",
);
assert.match(
  app,
  /<div className="grid w-full gap-2 px-4 pb-4 md:mt-auto md:px-5 md:pb-5">\s*<UpdateAlert \/>\s*<Button/,
  "the update card sits above the theme and language controls in the sidebar footer",
);
assert.match(updateAlert, /LedgerService\.CheckForUpdate\(\)/, "the card calls the Go update check");
assert.match(updateAlert, /useEffect\(/, "the update check runs when the app mounts");
assert.match(updateAlert, /\.catch\(\(\) => \{\}\)/, "update check failures stay silent");
assert.doesNotMatch(updateAlert, /ErrorBanner|setError/, "the card shows no error UI");
assert.match(updateAlert, /Browser\.OpenURL\(update\.url\)/, "clicking opens the backend release URL");
assert.match(updateAlert, /from "@wailsio\/runtime"/, "the browser opens through the Wails runtime");
assert.match(updateAlert, /<Alert\b/, "the warning uses the shadcn Alert primitive");
assert.match(updateAlert, /TriangleAlert/, "the warning card shows the warning icon");
assert.match(
  updateAlert,
  /<div className="flex min-w-0 items-center gap-2">/,
  "the alert icon and label align vertically in a centered row",
);
assert.match(updateAlert, /truncate/, "the short alert label never overflows the sidebar");
assert.match(updateAlert, /<Tooltip>/, "the card has a tooltip with details");
assert.match(updateAlert, /<TooltipContent[^>]*>/, "the tooltip content carries the version details");
assert.match(
  updateAlert,
  /aria-label=\{t\("update\.tooltip", \{ version: update\.version \}\)\}/,
  "the card accessible name includes the version and click instruction",
);
assert.doesNotMatch(
  updateAlert,
  /localStorage|sessionStorage|dismiss|retry/i,
  "the update alert has no persistence, dismissal, or retry",
);
assert.match(updateAlert, /t\("update\.alert"\)/, "the card renders the localized alert key");
assert.match(
  updateAlert,
  /<TriangleAlert[^>]*aria-hidden="true"/,
  "the warning icon is decorative",
);
assert.match(
  readFileSync(join(srcDir, "main.tsx"), "utf8"),
  /<TooltipProvider delayDuration=\{300\}>/,
  "the tooltip provider wraps the app",
);

console.log("Responsive multi-column layout contract passed.");
