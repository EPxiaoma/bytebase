import i18next from "i18next";
import { initReactI18next } from "react-i18next";
import zhCNDynamic from "@/locales/dynamic/zh-CN.json";
import zhCNSQLReview from "@/locales/sql-review/zh-CN.json";
import zhCN from "@/locales/zh-CN.json";

function buildTranslation({
  main,
  dynamic,
  sqlReview,
}: {
  main: Record<string, unknown>;
  dynamic: Record<string, unknown>;
  sqlReview: Record<string, unknown>;
}) {
  return { dynamic, "sql-review": sqlReview, ...main };
}

// Internal edition uses Simplified Chinese only.
const resources = {
  "zh-CN": {
    translation: buildTranslation({
      main: zhCN,
      dynamic: zhCNDynamic,
      sqlReview: zhCNSQLReview,
    }),
  },
};

const i18n: import("i18next").i18n = i18next.createInstance();

export const i18nReady = i18n.use(initReactI18next).init({
  resources,
  lng: "zh-CN",
  fallbackLng: "zh-CN",
  interpolation: {
    escapeValue: false,
  },
  initAsync: false,
});

export default i18n;
