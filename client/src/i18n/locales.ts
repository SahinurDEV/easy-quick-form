/**
 * The languages of the interface. `en` is the source: every other language
 * has exactly the same keys (checked by the compiler and by `i18n.test.ts`).
 * To add one, see "Adding a language" in CONTRIBUTING.md.
 */
export const LOCALES = ['en', 'bn'] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

/** Each language in its own words, for the language menus. */
export const LOCALE_NAMES: Record<Locale, string> = {
  en: 'English',
  bn: 'বাংলা',
};

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

/** The first supported language among BCP 47 tags: "bn-BD" matches `bn`. */
export const matchLocale = (tags: readonly unknown[]): Locale | null => {
  for (const tag of tags) {
    if (typeof tag !== 'string') continue;
    const base = tag.toLowerCase().split(/[-_]/)[0];
    if (isLocale(base)) return base;
  }
  return null;
};

/** The language the browser asks for, or English. */
export const browserLocale = (): Locale => {
  try {
    return (
      matchLocale(navigator.languages ?? [navigator.language]) ?? DEFAULT_LOCALE
    );
  } catch {
    return DEFAULT_LOCALE;
  }
};

const STORAGE_KEY = 'language';

/** The interface language the signed-in owner chose, if any. */
export const storedLocale = (): Locale | null => {
  try {
    const value = localStorage.getItem(STORAGE_KEY);
    return isLocale(value) ? value : null;
  } catch {
    return null;
  }
};

export const storeLocale = (locale: Locale) => {
  try {
    localStorage.setItem(STORAGE_KEY, locale);
  } catch {
    // Private browsing or a full storage: the choice lasts for this visit.
  }
};

/** The interface language: the stored choice, else the browser's, else English. */
export const preferredLocale = (): Locale => storedLocale() ?? browserLocale();

/**
 * What a form's "Form language" setting can be: one language, or `auto` for
 * the respondent's browser language. The server validates the same list (see
 * `FORM_LANGUAGES` in `packages/validation`).
 */
export const FORM_LANGUAGES = ['auto', ...LOCALES] as const;
export type FormLanguage = (typeof FORM_LANGUAGES)[number];

/**
 * The language of a public form's own texts (buttons, messages): `?lang=` of
 * an embedded form, else the form's setting, else the respondent's browser.
 */
export const resolveFormLocale = (
  setting: unknown,
  override?: string | null,
): Locale => {
  if (isLocale(override)) return override;
  if (isLocale(setting)) return setting;
  return browserLocale();
};

/**
 * The CSS counter style of numbered lists, for languages that do not count
 * in 0-9. Without an entry, a list keeps the style of its class.
 */
export const LIST_NUMBERS: Partial<Record<Locale, string>> = {
  bn: 'bengali',
};
