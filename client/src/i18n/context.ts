import { createContext, useContext } from 'react';

import { DEFAULT_LOCALE, type Locale } from './locales';
import {
  getDictionary,
  type AppKey,
  type FormKey,
  type Namespace,
} from './resources';
import {
  createTranslator,
  type Dictionary,
  type Translator,
} from './translate';

export const FormI18nContext = createContext<Translator<FormKey> | null>(null);
export const AppI18nContext = createContext<Translator<AppKey> | null>(null);

export interface LanguageChoice {
  /** The interface language the owner chose (or the browser asked for). */
  locale: Locale;
  setLocale: (locale: Locale) => void;
}

export const LanguageContext = createContext<LanguageChoice | null>(null);

// Outside a provider (a component rendered on its own, as tests do) the texts
// are the English ones, when they are loaded.
const fallbacks = new Map<
  Namespace,
  { dictionary: Dictionary | undefined; translator: Translator }
>();

const fallbackTranslator = (namespace: Namespace) => {
  const dictionary = getDictionary(namespace, DEFAULT_LOCALE);
  const known = fallbacks.get(namespace);
  if (known && known.dictionary === dictionary) return known.translator;

  const translator = createTranslator(DEFAULT_LOCALE, dictionary);
  fallbacks.set(namespace, { dictionary, translator });
  return translator;
};

/**
 * The texts a public form page can show, in the language of the form (on the
 * form page) or of the interface (everywhere else).
 */
export const useFormT = (): Translator<FormKey> =>
  useContext(FormI18nContext) ?? fallbackTranslator('form');

/** The texts of the app itself, in the interface language of the owner. */
export const useT = (): Translator<AppKey> =>
  useContext(AppI18nContext) ?? fallbackTranslator('app');

const noChoice: LanguageChoice = {
  locale: DEFAULT_LOCALE,
  setLocale: () => {},
};

export const useLanguage = () => useContext(LanguageContext) ?? noChoice;

let currentAppTranslator: Translator<AppKey> | null = null;

export const setCurrentAppTranslator = (
  translator: Translator<AppKey> | null,
) => {
  currentAppTranslator = translator;
};

/** For code outside components (stores): the app texts in use right now. */
export const appTranslator = (): Translator<AppKey> =>
  currentAppTranslator ?? fallbackTranslator('app');
