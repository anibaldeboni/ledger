import { prefKeys } from "./prefs.ts";

export const languageOptions = [
  { code: "pt-BR", name: "Português" },
  { code: "en", name: "English" },
  { code: "es", name: "Español" },
] as const;

export type LanguageCode = (typeof languageOptions)[number]["code"];

export const defaultLanguage: LanguageCode = "pt-BR";

export const languageStorageKey = prefKeys.language;

export function parseLanguage(value: string | null | undefined): LanguageCode {
  const option = languageOptions.find(({ code }) => code === value);
  return option ? option.code : defaultLanguage;
}
