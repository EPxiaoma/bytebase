import i18n from "@/lib/i18n";
import { STORAGE_KEY_LANGUAGE } from "@/utils/storage-keys";
import { emitStorageChangedEvent } from "@/utils/util";

export type HeaderLocaleOption = {
  label: string;
  value: string;
};

export const HEADER_LANGUAGE_OPTIONS: HeaderLocaleOption[] = [
  { label: "简体中文", value: "zh-CN" },
];

export function setAppLocale(_lang: string) {
  void i18n.changeLanguage("zh-CN");
  localStorage.setItem(STORAGE_KEY_LANGUAGE, "zh-CN");
  emitStorageChangedEvent();
}
