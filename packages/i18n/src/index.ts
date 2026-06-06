import i18next, { type i18n } from "i18next";
import ICU from "i18next-icu";
import { initReactI18next } from "react-i18next";

export const resources = {
  en: {
    common: {
      appName: "Ohonik Care",
      nav: {
        home: "Today",
        intake: "Intake",
        diet: "Diet",
        exercise: "Exercise",
        progress: "Progress",
        community: "Community",
        settings: "Settings",
      },
      actions: {
        save: "Save",
        sync: "Sync",
        generate: "Generate plan",
        upgrade: "Upgrade",
      },
    },
    errors: {
      unknown: "Something went wrong.",
    },
  },
  bn: {
    common: {},
    errors: {},
  },
};

export function createI18n(locale = "en"): i18n {
  const instance = i18next.createInstance();
  instance
    .use(ICU)
    .use(initReactI18next)
    .init({
      resources,
      lng: locale,
      fallbackLng: "en",
      defaultNS: "common",
      interpolation: { escapeValue: false },
      returnEmptyString: false,
      react: { useSuspense: false },
    });
  return instance;
}

export function resolveInitialLocale() {
  return localStorage.getItem("ohonik.locale") ?? navigator.language?.split("-")[0] ?? "en";
}

export function applyLocaleFonts(locale: string) {
  document.documentElement.dataset.locale = locale;
}

export function formatBDT(value: number, locale = "en") {
  return new Intl.NumberFormat(locale === "bn" ? "bn-BD" : "en-BD", {
    style: "currency",
    currency: "BDT",
    maximumFractionDigits: 0,
  }).format(value);
}
