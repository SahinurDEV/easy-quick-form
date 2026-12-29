import {
  useCallback,
  useContext,
  useEffect,
  useMemo,
  useState,
  type ReactNode,
} from 'react';

import {
  AppI18nContext,
  FormI18nContext,
  LanguageContext,
  setCurrentAppTranslator,
} from './context';
import {
  DEFAULT_LOCALE,
  preferredLocale,
  storeLocale,
  type Locale,
} from './locales';
import {
  getDictionary,
  hasDictionaries,
  loadDictionaries,
  type AppKey,
  type FormKey,
  type Namespace,
} from './resources';
import { createTranslator } from './translate';

const FORM_ONLY: readonly Namespace[] = ['form'];
const FORM_AND_APP: readonly Namespace[] = ['form', 'app'];

/**
 * Loads the texts of `target` and says which language can be shown right
 * now: the old one stays on screen while a new one is on its way, and English
 * steps in when a language cannot be loaded. `null` until anything is there;
 * `failed` when not even English could be loaded.
 */
const useLoadedLocale = (target: Locale, namespaces: readonly Namespace[]) => {
  const [loaded, setLoaded] = useState<Locale | null>(() =>
    hasDictionaries(namespaces, target) ? target : null,
  );
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    let cancelled = false;
    const show = (locale: Locale) => {
      if (!cancelled) setLoaded(locale);
    };

    loadDictionaries(namespaces, target)
      .then(() => show(target))
      .catch(() =>
        loadDictionaries(namespaces, DEFAULT_LOCALE)
          .then(() => show(DEFAULT_LOCALE))
          .catch(() => {
            if (!cancelled) setFailed(true);
          }),
      );

    return () => {
      cancelled = true;
    };
  }, [target, namespaces]);

  const locale = hasDictionaries(namespaces, target) ? target : loaded;

  // The page says which language it is in: screen readers, fonts, hyphenation.
  useEffect(() => {
    if (locale) document.documentElement.lang = locale;
  }, [locale]);

  return { locale, failed };
};

// Shown when the texts themselves could not be loaded, so it cannot be one.
const LoadFailed = () => (
  <p role="alert" className="p-6 text-center text-sm">
    This page could not be loaded. Please check your connection and reload.
  </p>
);

interface FormLanguageProviderProps {
  /** The language of the form's own texts. */
  locale: Locale;
  children: ReactNode;
  /** Shown while the texts are loading. */
  fallback?: ReactNode;
}

/** A public form page: only the texts of a form, in one language. */
export function FormLanguageProvider({
  locale: target,
  children,
  fallback = null,
}: FormLanguageProviderProps) {
  const { locale, failed } = useLoadedLocale(target, FORM_ONLY);

  const translator = useMemo(
    () =>
      locale
        ? createTranslator<FormKey>(locale, getDictionary('form', locale))
        : null,
    [locale],
  );

  if (!translator) return failed ? <LoadFailed /> : fallback;

  return (
    <FormI18nContext.Provider value={translator}>
      {children}
    </FormI18nContext.Provider>
  );
}

/**
 * For pages that can end up outside of every provider (the error page): uses
 * the language around it, or loads the form texts in the visitor's language.
 */
export function EnsureFormLanguage({
  children,
  fallback,
}: {
  children: ReactNode;
  fallback?: ReactNode;
}) {
  const [locale] = useState(preferredLocale);
  if (useContext(FormI18nContext)) return children;

  return (
    <FormLanguageProvider locale={locale} fallback={fallback}>
      {children}
    </FormLanguageProvider>
  );
}

interface AppLanguageProviderProps {
  children: ReactNode;
  fallback?: ReactNode;
}

/**
 * The app of the signed-in owner (and the sign-in page): all texts, in the
 * interface language. That is the language chosen in the header, remembered
 * in this browser; without a choice the browser's language, else English.
 */
export function AppLanguageProvider({
  children,
  fallback = null,
}: AppLanguageProviderProps) {
  const [choice, setChoice] = useState<Locale>(preferredLocale);
  const { locale, failed } = useLoadedLocale(choice, FORM_AND_APP);

  const setLocale = useCallback((next: Locale) => {
    storeLocale(next);
    setChoice(next);
  }, []);
  const language = useMemo(
    () => ({ locale: choice, setLocale }),
    [choice, setLocale],
  );

  const translators = useMemo(
    () =>
      locale
        ? {
            form: createTranslator<FormKey>(
              locale,
              getDictionary('form', locale),
            ),
            app: createTranslator<AppKey>(locale, getDictionary('app', locale)),
          }
        : null,
    [locale],
  );

  useEffect(() => {
    setCurrentAppTranslator(translators?.app ?? null);
    return () => setCurrentAppTranslator(null);
  }, [translators]);

  if (!translators) return failed ? <LoadFailed /> : fallback;

  return (
    <LanguageContext.Provider value={language}>
      <FormI18nContext.Provider value={translators.form}>
        <AppI18nContext.Provider value={translators.app}>
          {children}
        </AppI18nContext.Provider>
      </FormI18nContext.Provider>
    </LanguageContext.Provider>
  );
}
