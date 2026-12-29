import type { Locale } from './locales';
import type { Dictionary, KeyOf } from './translate';
import type enApp from './locales/en/app';
import type enForm from './locales/en/form';

/**
 * The texts come in two sets, each in its own file per language, loaded only
 * when needed:
 *
 * - `form`: everything a public form page can show (buttons, messages, the
 *   widgets of the questions). This is all a respondent ever downloads, in
 *   one language.
 * - `app`: the rest, for the signed-in owner (builder, My Forms, settings).
 */
export type Namespace = 'form' | 'app';

export type FormKey = KeyOf<typeof enForm>;
export type AppKey = KeyOf<typeof enApp>;

type Loader = () => Promise<{ default: Dictionary }>;

const loaders: Record<Namespace, Record<Locale, Loader>> = {
  form: {
    en: () => import('./locales/en/form'),
    bn: () => import('./locales/bn/form'),
  },
  app: {
    en: () => import('./locales/en/app'),
    bn: () => import('./locales/bn/app'),
  },
};

const cache = new Map<string, Dictionary>();
const pending = new Map<string, Promise<Dictionary>>();

const cacheKey = (namespace: Namespace, locale: Locale) =>
  `${namespace}:${locale}`;

/** The texts of a set, if they were loaded already. */
export const getDictionary = (namespace: Namespace, locale: Locale) =>
  cache.get(cacheKey(namespace, locale));

/** Makes a set available without loading it (tests do this for English). */
export const setDictionary = (
  namespace: Namespace,
  locale: Locale,
  dictionary: Dictionary,
) => {
  cache.set(cacheKey(namespace, locale), dictionary);
};

export const loadDictionary = (namespace: Namespace, locale: Locale) => {
  const key = cacheKey(namespace, locale);
  const loaded = cache.get(key);
  if (loaded) return Promise.resolve(loaded);

  let promise = pending.get(key);
  if (!promise) {
    promise = loaders[namespace][locale]()
      .then(module => {
        cache.set(key, module.default);
        return module.default;
      })
      .finally(() => pending.delete(key));
    pending.set(key, promise);
  }
  return promise;
};

export const hasDictionaries = (
  namespaces: readonly Namespace[],
  locale: Locale,
) => namespaces.every(namespace => cache.has(cacheKey(namespace, locale)));

export const loadDictionaries = (
  namespaces: readonly Namespace[],
  locale: Locale,
) =>
  Promise.all(namespaces.map(namespace => loadDictionary(namespace, locale)));
