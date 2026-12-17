import assert from "node:assert/strict";
import { readFileSync } from "node:fs";

const read = (path: string) =>
  readFileSync(new URL(`../../src/${path}`, import.meta.url), "utf8");

const wrapper = read("components/icon-button.tsx");
const main = read("main.tsx");
const lane = read("pages/ProductionLane.tsx");
const allPages = [
  "pages/Products.tsx",
  "pages/Settings.tsx",
  "pages/ProductForm.tsx",
  "pages/ProductionStageManager.tsx",
  "pages/ProductionLane.tsx",
]
  .map(read)
  .join("\n");

assert.match(
  wrapper,
  /<Button aria-label=\{label\} disabled=\{disabled\} \{\.\.\.props\}>/,
  "the tooltip button keeps the accessible name",
);
assert.match(
  wrapper,
  /TooltipContent>\{tooltip \?\? label\}<\/TooltipContent>/,
  "the tooltip copy defaults to the label",
);
assert.match(
  wrapper,
  /<span className="inline-flex" tabIndex=\{0\} aria-label=\{label\}>/,
  "disabled triggers stay focusable and named",
);
assert.equal(
  (main.match(/<TooltipProvider/g) ?? []).length,
  1,
  "the app mounts exactly one tooltip provider",
);
assert.match(
  lane,
  /<Tooltip>[\s\S]*?production\.createdAt[\s\S]*?<\/Tooltip>/,
  "the created-at timestamp exposes its tooltip",
);
assert.match(
  lane,
  /<Tooltip>[\s\S]*?production\.updatedAt[\s\S]*?<\/Tooltip>/,
  "the updated-at timestamp exposes its tooltip",
);
assert.match(
  lane,
  /aria-label=\{printTime\}[\s\S]*?<Printer3d[\s\S]*?<TooltipContent>\{printTime\}<\/TooltipContent>/,
  "the estimated print time lives in an accessible icon tooltip",
);
assert.doesNotMatch(
  allPages,
  /title=\{t\(\s*"(?:common\.(?:editItem|deleteItem|confirmDeleteItem)|products\.(?:addToOrder|createOrderAndAddTooltip|decreaseExecution|increaseExecution|create)|productForm\.(?:addFilament|removeFilament|addCost|removeCost|printTimeHint)|production\.(?:columns|moveTicketLabel|createdAt|updatedAt)|settings\.spoolman(?!\.title))/,
  "no native title tooltip remains in the migrated pages",
);

const helpTooltip = read("components/help-tooltip.tsx");
const hoverCard = read("components/ui/hover-card.tsx");
assert.match(
  helpTooltip,
  /import \{ CircleQuestionMark \} from "lucide-react"/,
  "the help trigger uses the question-mark icon",
);
assert.match(
  helpTooltip,
  /<HoverCard\s+open=\{open\}\s+onOpenChange=\{setOpen\}/,
  "the help content reuses the shared HoverCard primitive",
);
assert.doesNotMatch(helpTooltip, /ui\/tooltip|<Tooltip/, "help paragraphs do not use the compact tooltip");
assert.match(
  hoverCard,
  /text-sm/,
  "hover card content uses the regular body text size",
);
assert.match(
  helpTooltip,
  /aria-label=\{t\("common\.help"\)\}/,
  "the help trigger has a localized accessible name",
);
assert.match(
  helpTooltip,
  /onPointerDown=\{\(event\) => \{[\s\S]*?pointerType !== "touch"[\s\S]*?setOpen\(true\)/,
  "touch taps open the help hover card",
);
assert.match(helpTooltip, /whitespace-pre-line/, "multi-line help copy keeps its line breaks");

for (const page of [
  "pages/ProductForm.tsx",
  "pages/OrderForm.tsx",
  "pages/SettingsFiscal.tsx",
  "pages/SettingsOrders.tsx",
  "pages/SettingsPaymentMethods.tsx",
  "pages/SettingsSpoolman.tsx",
  "pages/ProductionLane.tsx",
  "pages/ProductionStageManager.tsx",
  "pages/ProductionReports.tsx",
  "pages/ProductionReportCharts.tsx",
  "pages/ProductionReportSummary.tsx",
  "pages/ReverseSimulator.tsx",
]) {
  assert.match(
    read(page),
    /import \{ HelpTooltip \} from "\.\.\/components\/help-tooltip"/,
    `${page} uses the shared help tooltip`,
  );
}
assert.match(
  read("pages/SettingsFiscal.tsx"),
  /<HelpTooltip>\{t\("settings\.fiscal\.hybridHint"\)\}<\/HelpTooltip>/,
  "field help moves next to the field label",
);
assert.doesNotMatch(
  read("pages/SettingsFiscal.tsx"),
  /<p className="text-sm text-muted-foreground">\{t\("settings\.fiscal\.regimeHint"\)\}<\/p>/,
  "moved field help is no longer rendered inline",
);
