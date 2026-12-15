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
  /title=\{t\(\s*"(?:common\.(?:editItem|deleteItem|confirmDeleteItem)|products\.(?:addToOrder|createOrderAndAddTooltip|decreaseExecution|increaseExecution|create)|productForm\.(?:addFilament|removeFilament|addCost|removeCost|printTimeHint)|production\.(?:columns|moveTicketLabel|createdAt|updatedAt)|settings\.spoolman)/,
  "no native title tooltip remains in the migrated pages",
);
