import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import { Window } from "@wailsio/runtime";
import {
  defaultLanguage,
  languageOptions,
  languageStorageKey,
  parseLanguage,
  type LanguageCode,
} from "./lib/language.ts";
import { prefStorage, readPref, writePref } from "./lib/prefs.ts";
import en from "./i18n/locales/en/translation.json";
import es from "./i18n/locales/es/translation.json";
import ptBR from "./i18n/locales/pt-BR/translation.json";

export { languageOptions } from "./lib/language.ts";

const resources = {
  "pt-BR": { translation: ptBR },
  en: { translation: en },
  es: { translation: es },
};

function readStoredLanguage(): LanguageCode {
  return readPref(
    prefStorage(),
    languageStorageKey,
    parseLanguage,
    defaultLanguage,
  );
}

function updateDocumentLanguage() {
  if (typeof document === "undefined") return;
  document.documentElement.lang = i18n.resolvedLanguage ?? i18n.language;
  const title = i18n.t("app.title");
  document.title = title;
  if ("runtime" in window) void Window.SetTitle(title);
  writePref(
    prefStorage(),
    languageStorageKey,
    i18n.resolvedLanguage ?? i18n.language,
  );
}

i18n.on("languageChanged", updateDocumentLanguage);
void i18n.use(initReactI18next).init({
  resources,
  lng: readStoredLanguage(),
  fallbackLng: defaultLanguage,
  supportedLngs: languageOptions.map(({ code }) => code),
  interpolation: { escapeValue: false },
}).then(updateDocumentLanguage);

export default i18n;
