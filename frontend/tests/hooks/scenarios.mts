import assert from "node:assert/strict";
import { readFileSync } from "node:fs";
import { installFakeDom, flush } from "./fake-dom.mts";

process.env.NODE_ENV = "production";
const { window } = installFakeDom();
const React = (await import("react")).default;
const ReactDOM = (await import("react-dom/client")).default;
const hooksPath = process.env.HOOKS_PATH;
if (!hooksPath) throw new Error("HOOKS_PATH must point to the candidate hooks.ts");
const { useAsync, useActionError, useSubmission } = await import(hooksPath);

function deferred<T>() {
  let resolve!: (value: T) => void;
  let reject!: (error: Error) => void;
  const promise = new Promise<T>((res, rej) => {
    resolve = res;
    reject = rej;
  });
  return { promise, resolve, reject };
}

async function settle() {
  for (let i = 0; i < 8; i++) await flush(12);
}

const loaders = new Map<number, () => Promise<string>>();
let latestAsyncState: any;
function AsyncView({ version }: { version: number }) {
  const state = useAsync(() => loaders.get(version)!(), [version]);
  React.useEffect(() => {
    latestAsyncState = state;
  });
  return React.createElement("p", { role: "alert" }, state.error ?? state.data ?? "loading");
}

const asyncRoot = window.document.createElement("div");
const asyncRenderer = ReactDOM.createRoot(asyncRoot);

// The newest reload wins even when an older successful request finishes later.
const oldRequest = deferred<string>();
loaders.set(1, () => oldRequest.promise);
asyncRenderer.render(React.createElement(AsyncView, { version: 1 }));
await settle();
const reload = latestAsyncState.reload;
loaders.set(1, () => Promise.resolve("new result"));
reload();
await settle();
assert.equal(latestAsyncState.data, "new result");
oldRequest.resolve("old result");
await settle();
assert.equal(latestAsyncState.data, "new result");

// A stale rejection cannot overwrite the latest successful result.
const oldError = deferred<string>();
loaders.set(1, () => oldError.promise);
latestAsyncState.reload();
await settle();
loaders.set(1, () => Promise.resolve("latest result"));
latestAsyncState.reload();
await settle();
oldError.reject(new Error("stale failure"));
await settle();
assert.equal(latestAsyncState.data, "latest result");
assert.equal(latestAsyncState.error, null);

// Changing dependencies invalidates completions from the previous request.
const oldDependency = deferred<string>();
loaders.set(2, () => oldDependency.promise);
asyncRenderer.render(React.createElement(AsyncView, { version: 2 }));
await settle();
loaders.set(3, () => Promise.resolve("new dependency"));
asyncRenderer.render(React.createElement(AsyncView, { version: 3 }));
await settle();
oldDependency.reject(new Error("stale dependency"));
await settle();
assert.equal(latestAsyncState.data, "new dependency");
assert.equal(latestAsyncState.error, null);

// Unmounting invalidates outstanding work.
const afterUnmount = deferred<string>();
loaders.set(4, () => afterUnmount.promise);
asyncRenderer.render(React.createElement(AsyncView, { version: 4 }));
await settle();
asyncRenderer.unmount();
afterUnmount.resolve("late result");
await settle();

// The submission lock rejects a duplicate before it can invoke its action.
let submissionState: any;
const busyStates: boolean[] = [];
function SubmissionView() {
  const state = useSubmission();
  React.useEffect(() => {
    submissionState = state;
    busyStates.push(state.busy);
  }, [state.busy]);
  return React.createElement("div", null, state.busy ? "busy" : "idle");
}

const submissionRoot = window.document.createElement("div");
const submissionRenderer = ReactDOM.createRoot(submissionRoot);
submissionRenderer.render(React.createElement(SubmissionView));
await flush(30);
const saveRequest = deferred<string>();
let saveCalls = 0;
const firstSave = submissionState.run(async () => {
  saveCalls++;
  return saveRequest.promise;
});
const duplicateSave = await submissionState.run(async () => {
  saveCalls++;
  return "duplicate";
});
assert.equal(duplicateSave, undefined);
assert.equal(saveCalls, 1);
await settle();
assert.ok(busyStates.includes(true));
saveRequest.resolve("saved");
assert.equal(await firstSave, "saved");
await settle();
assert.equal(submissionState.busy, false);

// The lock is released after both success and failure.
const afterSuccess = await submissionState.run(async () => {
  saveCalls++;
  return "saved again";
});
assert.equal(afterSuccess, "saved again");
let rejected = false;
await submissionState
  .run(async () => {
    throw new Error("save failed");
  })
  .catch(() => {
    rejected = true;
  });
const afterFailure = await submissionState.run(async () => "retry succeeded");
assert.equal(rejected, true);
assert.equal(afterFailure, "retry succeeded");
submissionRenderer.unmount();

// Clearing an action error via the setter must never produce the literal "null".
let actionErrorState: any;
function ActionErrorView() {
  const state = useActionError();
  React.useEffect(() => {
    actionErrorState = state;
  });
  return React.createElement("div", null, state[0] ?? "ok");
}
const actionErrorRoot = window.document.createElement("div");
const actionErrorRenderer = ReactDOM.createRoot(actionErrorRoot);
actionErrorRenderer.render(React.createElement(ActionErrorView));
await flush(30);
actionErrorState[1](new Error("failed"));
await settle();
assert.equal(actionErrorState[0], "failed");
actionErrorState[1](null);
await settle();
assert.equal(actionErrorState[0], null, "setting a null error clears instead of showing 'null'");
actionErrorState[2]();
await settle();
assert.equal(actionErrorState[0], null);
actionErrorRenderer.unmount();

// Keep the one-line product-delete error path covered without importing Wails IPC.
const products = readFileSync(new URL("../../src/pages/Products.tsx", import.meta.url), "utf8");
assert.match(products, /catch \(e\) \{\s*setActionError\(e\);/);
assert.match(
  products,
  /<ErrorBanner>\{actionError\}<\/ErrorBanner>/,
  "product action failures use the shared page-level error banner",
);

// Every insert-capable settings section and the inline category form must use the guard.
const settingsSections = [
  "SettingsPrinters.tsx",
  "SettingsTariffs.tsx",
  "SettingsFilaments.tsx",
  "SettingsSpoolman.tsx",
  "SettingsCostCategories.tsx",
].map((name) => readFileSync(new URL(`../../src/pages/${name}`, import.meta.url), "utf8"));
for (const source of settingsSections) {
  assert.equal(
    (source.match(/const \{ busy, run \} = useSubmission\(\);/g) ?? []).length,
    1,
    "each settings section declares the submission guard once",
  );
  assert.ok(
    (source.match(/await run\(async \(\) => \{/g) ?? []).length >= 1,
    "each settings section submits through the guard",
  );
}
const settings = readFileSync(new URL("../../src/pages/Settings.tsx", import.meta.url), "utf8");
const productForm = readFileSync(new URL("../../src/pages/ProductForm.tsx", import.meta.url), "utf8");
assert.match(productForm, /const \{ busy, run: runExclusive \} = useSubmission\(\);/);
assert.match(productForm, /await runExclusive\(async \(\) => \{/);
assert.match(productForm, /disabled=\{!newCat\.name\.trim\(\) \|\| busy\}/);

// Importing from Spoolman refreshes the independently loaded filament list.
assert.match(settings, /useAsync\(async \(\) => \(await LedgerService\.ListFilaments\(\)\) \?\? \[\], \[\]\)/);
assert.match(settings, /<SpoolmanSection list=\{spoolman\} onImported=\{filaments\.reload\} \/>/);
const spoolman = settingsSections[3];
assert.match(spoolman, /const count = await LedgerService\.ImportSpoolman\(value\.trim\(\)\);\s+onImported\(\);/);

// Search by product name filters from the third typed character on, ignoring
// case and accents; shorter or blank terms keep the full list.
const { filterProductsByName } = await import("../../src/lib/search.ts");
const productNames = [{ name: "Suporte de fone" }, { name: "Vaso Geométrico" }, { name: "Caixa" }];
const names = (term: string) => filterProductsByName(productNames, term).map((q) => q.name);
assert.deepEqual(names(""), ["Suporte de fone", "Vaso Geométrico", "Caixa"]);
assert.equal(names("su").length, 3);
assert.deepEqual(names("sup"), ["Suporte de fone"]);
assert.deepEqual(names("SUP"), ["Suporte de fone"]);
assert.deepEqual(names("geometrico"), ["Vaso Geométrico"]);
assert.deepEqual(names("  vas  "), ["Vaso Geométrico"]);
assert.deepEqual(names("xyz"), []);
assert.match(
  products,
  /import\s*\{[\s\S]*?\bfilterProductsByName\b[\s\S]*?\bsortProducts\b[\s\S]*?type ProductSort[\s\S]*?\}\s*from "\.\.\/lib\/search";/,
);
assert.match(products, /<Input[^>]*type="search"/, "product search uses the shared input component");

// Sorting by name and updated date toggles asc/desc without mutating the list.
const { sortProducts } = await import("../../src/lib/search.ts");
const sortable = [
  { name: "banana", updatedAt: "2026-01-01T10:00:00Z" },
  { name: "Ábaco", updatedAt: "2026-03-01T10:00:00Z" },
  { name: "caixa", updatedAt: "2026-02-01T10:00:00Z" },
];
const sortedNames = (key: "name" | "updated", dir: "asc" | "desc") =>
  sortProducts(sortable, { key, dir }).map((q) => q.name);
assert.deepEqual(sortedNames("name", "asc"), ["Ábaco", "banana", "caixa"]);
assert.deepEqual(sortedNames("name", "desc"), ["caixa", "banana", "Ábaco"]);
assert.deepEqual(sortedNames("updated", "asc"), ["banana", "caixa", "Ábaco"]);
assert.deepEqual(sortedNames("updated", "desc"), ["Ábaco", "caixa", "banana"]);
assert.deepEqual(sortable.map((q) => q.name), ["banana", "Ábaco", "caixa"]);
assert.match(products, /sortProducts\(filtered, sort\)/);
assert.match(products, /onClick=\{\(\) => toggleSort\("name"\)\}/);
assert.match(products, /onClick=\{\(\) => toggleSort\("updated"\)\}/);

console.log("T10 hook and UI regression probes passed.");
