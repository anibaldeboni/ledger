import { prefKeys, prefStorage, readPref, writePref } from "./prefs.ts";

// "system" segue o SO até a primeira escolha explícita; index.html aplica a
// mesma regra antes do React para não piscar o tema errado.
export type Theme = "light" | "dark" | "system";
export type ResolvedTheme = "light" | "dark";

export const themeStorageKey = prefKeys.theme;

export const defaultTheme: Theme = "system";

export function parseTheme(value: string | null | undefined): Theme {
  return value === "light" || value === "dark" || value === "system"
    ? value
    : defaultTheme;
}

export function readTheme(
  storage: Pick<Storage, "getItem"> | null = prefStorage(),
): Theme {
  return readPref(storage, themeStorageKey, parseTheme, defaultTheme);
}

export function saveTheme(
  theme: Theme,
  storage: Pick<Storage, "setItem"> | null = prefStorage(),
): void {
  writePref(storage, themeStorageKey, theme);
}

export function resolveTheme(
  theme: Theme,
  prefersDark: boolean,
): ResolvedTheme {
  return theme === "system" ? (prefersDark ? "dark" : "light") : theme;
}

export function applyTheme(theme: ResolvedTheme): void {
  document.documentElement.classList.toggle("dark", theme === "dark");
}
