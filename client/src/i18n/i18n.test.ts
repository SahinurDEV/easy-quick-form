import { describe, expect, it } from 'vitest';
import { FORM_LANGUAGES as SERVER_FORM_LANGUAGES } from '@form-builder/validation';

import {
  DEFAULT_LOCALE,
  FORM_LANGUAGES,
  LOCALES,
  LOCALE_NAMES,
  matchLocale,
  resolveFormLocale,
  type Locale,
} from './locales';
import { createTranslator, placeholdersOf, type Dictionary } from './translate';
import { loadDictionary, type Namespace } from './resources';
import { FORM_ELEMENT_TYPES } from '../utils/formTemplates';

const NAMESPACES: Namespace[] = ['form', 'app'];
const PLURAL = /^(.+)_(zero|one|two|few|many|other)$/;

const pluralForms = (locale: Locale) =>
  new Intl.PluralRules(locale).resolvedOptions().pluralCategories;

/** The keys a language must have, given the English source. */
const expectedKeys = (source: Dictionary, locale: Locale) => {
  const keys = new Set<string>();
  for (const key of Object.keys(source)) {
    const base = PLURAL.exec(key)?.[1];
    if (base === undefined) keys.add(key);
    else for (const form of pluralForms(locale)) keys.add(`${base}_${form}`);
  }
  return [...keys].sort();
};

/** The English text a key of another language translates. */
const sourceOf = (source: Dictionary, key: string) => {
  if (key in source) return source[key];
  const base = PLURAL.exec(key)?.[1];
  return base === undefined ? undefined : source[`${base}_other`];
};

describe.each(NAMESPACES)('the "%s" texts', namespace => {
  it('are complete in English: every counted text has its plural forms', async () => {
    const en = await loadDictionary(namespace, DEFAULT_LOCALE);

    expect(Object.keys(en).sort()).toEqual(expectedKeys(en, DEFAULT_LOCALE));
  });

  it.each(LOCALES.filter(locale => locale !== DEFAULT_LOCALE))(
    'have exactly the keys of English in %s',
    async locale => {
      const en = await loadDictionary(namespace, DEFAULT_LOCALE);
      const translated = await loadDictionary(namespace, locale);

      const missing = expectedKeys(en, locale).filter(
        key => !(key in translated),
      );
      const extra = Object.keys(translated).filter(
        key => !expectedKeys(en, locale).includes(key),
      );

      expect(missing, 'keys without a translation').toEqual([]);
      expect(extra, 'keys English does not have').toEqual([]);
    },
  );

  it.each(LOCALES.filter(locale => locale !== DEFAULT_LOCALE))(
    'take the same values as English in %s, and none is empty',
    async locale => {
      const en = await loadDictionary(namespace, DEFAULT_LOCALE);
      const translated = await loadDictionary(namespace, locale);

      for (const [key, text] of Object.entries(translated)) {
        expect(text.trim(), `${key} is empty`).not.toBe('');
        expect(placeholdersOf(text), `placeholders of ${key}`).toEqual(
          placeholdersOf(sourceOf(en, key) ?? ''),
        );
      }
    },
  );
});

describe('the two sets of texts', () => {
  it('share no key, so a text has one home', async () => {
    const form = await loadDictionary('form', DEFAULT_LOCALE);
    const app = await loadDictionary('app', DEFAULT_LOCALE);

    expect(Object.keys(form).filter(key => key in app)).toEqual([]);
  });

  it('name every element the builder offers', async () => {
    const app = await loadDictionary('app', DEFAULT_LOCALE);

    for (const type of FORM_ELEMENT_TYPES)
      expect(app, type).toHaveProperty([`builder.element.${type}`]);
  });
});

describe('languages', () => {
  it('each have a name of their own', () => {
    expect(Object.keys(LOCALE_NAMES).sort()).toEqual([...LOCALES].sort());
    expect(LOCALE_NAMES.bn).toBe('বাংলা');
  });

  it('are the ones a form can be set to on the server', () => {
    expect([...FORM_LANGUAGES]).toEqual([...SERVER_FORM_LANGUAGES]);
  });

  it('are matched from what a browser asks for', () => {
    expect(matchLocale(['bn-BD', 'en'])).toBe('bn');
    expect(matchLocale(['fr-FR', 'BN'])).toBe('bn');
    expect(matchLocale(['en-GB'])).toBe('en');
    expect(matchLocale(['fr', 'de'])).toBeNull();
    expect(matchLocale([undefined, 42, ''])).toBeNull();
  });

  it('of a form page: ?lang= first, then the setting, then the browser', () => {
    expect(resolveFormLocale('bn')).toBe('bn');
    expect(resolveFormLocale('en', 'bn')).toBe('bn');
    expect(resolveFormLocale('bn', 'xx')).toBe('bn');
    expect(resolveFormLocale('bn', null)).toBe('bn');
    // jsdom's browser asks for English.
    expect(resolveFormLocale('auto')).toBe('en');
    expect(resolveFormLocale(undefined)).toBe('en');
    expect(resolveFormLocale('<script>')).toBe('en');
  });
});

describe('createTranslator', () => {
  const dictionary = {
    plain: 'Save',
    hello: 'Hello {{name}}, step {{current}} of {{total}}',
    files_one: '{{count}} file',
    files_other: '{{count}} files',
  };

  it('fills in values and leaves unknown ones visible', () => {
    const { t } = createTranslator('en', dictionary);

    expect(t('plain')).toBe('Save');
    expect(t('hello', { name: 'Rahim', current: 2, total: 4 })).toBe(
      'Hello Rahim, step 2 of 4',
    );
    expect(t('hello', { name: '{{total}}' })).toBe(
      'Hello {{total}}, step {{current}} of {{total}}',
    );
  });

  it('picks the plural form of the language', () => {
    const { t } = createTranslator('en', dictionary);

    expect(t('files', { count: 1 })).toBe('1 file');
    expect(t('files', { count: 2 })).toBe('2 files');
    expect(t('files', { count: 0 })).toBe('0 files');
  });

  it('writes numbers and dates the way the language does', () => {
    const bn = createTranslator('bn', {
      step: 'ধাপ {{current}} / {{total}}',
      files_one: '{{count}}টি ফাইল',
      files_other: '{{count}}টি ফাইল',
    });

    expect(bn.t('step', { current: 2, total: 14 })).toBe('ধাপ ২ / ১৪');
    expect(bn.t('files', { count: 5 })).toBe('৫টি ফাইল');
    expect(bn.number(1234.5)).toBe('১,২৩৪.৫');
    expect(bn.date(new Date(2026, 11, 29), { dateStyle: 'long' })).toBe(
      '২৯ ডিসেম্বর, ২০২৬',
    );
    // A value that is text stays as it is (a file name, an HTTP status).
    expect(bn.t('step', { current: '2', total: '4' })).toBe('ধাপ 2 / 4');
  });

  it('tells how long ago something was', () => {
    const now = new Date('2026-12-29T12:00:00Z');
    const en = createTranslator('en', {});

    expect(en.relativeTime('2026-12-29T11:59:50Z', now)).toBe('this minute');
    expect(en.relativeTime('2026-12-29T10:00:00Z', now)).toBe('2 hours ago');
    expect(en.relativeTime('2026-12-26T12:00:00Z', now)).toBe('3 days ago');
    expect(
      createTranslator('bn', {}).relativeTime('2026-12-26T12:00:00Z', now),
    ).toBe('৩ দিন আগে');
    expect(en.relativeTime('not a date', now)).toBe('');
  });

  it('keeps elements whole in rich texts', () => {
    const { rich } = createTranslator('en', { to: 'Going to {{host}}…' });

    expect(rich('to', { host: 'example.com' })).toEqual([
      'Going to ',
      'example.com',
      '…',
    ]);
  });

  it('shows the key when a text is missing', () => {
    expect(createTranslator('en', {}).t('nope')).toBe('nope');
    expect(createTranslator('en', undefined).t('nope')).toBe('nope');
  });
});
