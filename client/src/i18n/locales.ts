/**
 * The languages of the interface. `en` is the source: every other language
 * has exactly the same keys (checked by the compiler and by `i18n.test.ts`).
 * To add one, see "Adding a language" in CONTRIBUTING.md.
 */
export const LOCALES = ['en'] as const;

export type Locale = (typeof LOCALES)[number];

export const DEFAULT_LOCALE: Locale = 'en';

export const isLocale = (value: unknown): value is Locale =>
  typeof value === 'string' && (LOCALES as readonly string[]).includes(value);

/** The first supported language among BCP 47 tags: "en-GB" matches `en`. */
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
