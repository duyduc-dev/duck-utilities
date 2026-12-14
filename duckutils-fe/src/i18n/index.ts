import i18n, { type ParseKeys } from "i18next";
import LanguageDetector from "i18next-browser-languagedetector";
import HttpBackend from "i18next-http-backend";
import { initReactI18next, useTranslation } from "react-i18next";

export const Language = { VI: "vi", EN: "en" } as const;
export type Language = (typeof Language)[keyof typeof Language];

export const NAMESPACES = [
  "common",
  "errors",
  "auth",
  "nav",
  "chat",
  "dashboard",
  "jobs",
  "artifacts",
  "editor",
  "admin",
  "settings",
] as const;

/** Where the language the user picked is kept. Nothing is kept until they pick one. */
const STORAGE_KEY = "duckutils-language";
const VIETNAM_TIME_ZONES = ["Asia/Ho_Chi_Minh", "Asia/Saigon"];

/** The language of a device that has made no choice: Vietnamese in Vietnam, English anywhere else. */
function languageOfTimeZone(): Language {
  try {
    const { timeZone } = Intl.DateTimeFormat().resolvedOptions();
    return VIETNAM_TIME_ZONES.includes(timeZone) ? Language.VI : Language.EN;
  } catch {
    return Language.EN;
  }
}

const detector = new LanguageDetector();
detector.addDetector({ name: "timeZone", lookup: languageOfTimeZone });

i18n.on("languageChanged", (language) => {
  document.documentElement.lang = language;
});

/** Resolves once every namespace is loaded, so nothing is ever rendered as a key. */
export const i18nReady = i18n
  .use(HttpBackend)
  .use(detector)
  .use(initReactI18next)
  .init({
    fallbackLng: Language.EN,
    supportedLngs: [Language.VI, Language.EN],
    defaultNS: "common",
    ns: [...NAMESPACES],
    detection: {
      order: ["localStorage", "timeZone"],
      lookupLocalStorage: STORAGE_KEY,
      // the detector would also store what it guessed: only a pick is kept, by setLanguage
      caches: [],
    },
    backend: { loadPath: "/locales/{{lng}}/{{ns}}.json" },
    interpolation: { escapeValue: false },
    react: { useSuspense: false },
  });

/** The user's own choice: applied, and kept for the next visit. */
export function setLanguage(language: Language) {
  try {
    localStorage.setItem(STORAGE_KEY, language);
  } catch {
    // storage can be blocked: the choice then lasts until the page is left
  }
  void i18n.changeLanguage(language);
}

/**
 * The translator of every namespace (`t("chat:send")`; a key without one is in `common`) and the language
 * for dates and numbers. Both change with the language, so the React Compiler renders again: do not call
 * `i18n.t` during render, which it would keep from the first time.
 */
export function useT() {
  const { t, i18n: instance } = useTranslation(NAMESPACES);
  return { t, language: instance.language };
}

export type Translate = ReturnType<typeof useT>["t"];
export type TextKey = ParseKeys<typeof NAMESPACES>;

export default i18n;
