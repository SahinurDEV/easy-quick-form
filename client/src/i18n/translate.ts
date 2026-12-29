import type { ReactNode } from 'react';

import type { Locale } from './locales';

/** A flat list of texts; `{{name}}` marks a value that is filled in. */
export type Dictionary = Record<string, string>;

type PluralCategory = 'zero' | 'one' | 'two' | 'few' | 'many' | 'other';

/**
 * A text that depends on a number has one key per plural form of the
 * language, `files_one` and `files_other`, and is asked for as `files` with
 * a `count`. Which forms exist is the language's business (`Intl.PluralRules`).
 */
type BaseKey<K> = K extends `${infer Base}_${PluralCategory}` ? Base : K;

export type KeyOf<D> = BaseKey<keyof D & string>;

/**
 * What a translation must look like: every key of the English source, and
 * nothing else but the plural forms English does not have.
 */
type PluralBase<Source> = keyof Source extends infer K
  ? K extends `${infer Base}_other`
    ? Base
    : never
  : never;

export type TranslationOf<Source> = Record<keyof Source, string> &
  Partial<
    Record<
      `${PluralBase<Source>}_${Exclude<PluralCategory, 'one' | 'other'>}`,
      string
    >
  >;

export type Params = Record<string, string | number>;

export interface Translator<Key extends string = string> {
  locale: Locale;
  /** The text of a key, with its values filled in. Numbers are localized. */
  t: (key: Key, params?: Params) => string;
  /** Like `t`, for values that are elements (a link, a highlighted name). */
  rich: (key: Key, params: Record<string, ReactNode>) => ReactNode[];
  /** A number in the digits of the language. */
  number: (value: number, options?: Intl.NumberFormatOptions) => string;
  /** A date in the words and order of the language. */
  date: (
    value: Date | string | number,
    options?: Intl.DateTimeFormatOptions,
  ) => string;
  /** "3 days ago", "in 2 hours". */
  relativeTime: (value: Date | string | number, now?: Date) => string;
}

const PLACEHOLDER = /\{\{\s*(\w+)\s*\}\}/g;

/** The names of the values a text takes, sorted. */
export const placeholdersOf = (text: string) =>
  [...new Set([...text.matchAll(PLACEHOLDER)].map(match => match[1]))].sort();

const RELATIVE_UNITS: [Intl.RelativeTimeFormatUnit, number][] = [
  ['year', 365 * 24 * 60 * 60 * 1000],
  ['month', 30 * 24 * 60 * 60 * 1000],
  ['day', 24 * 60 * 60 * 1000],
  ['hour', 60 * 60 * 1000],
  ['minute', 60 * 1000],
];

export const createTranslator = <Key extends string = string>(
  locale: Locale,
  dictionary: Dictionary | undefined,
): Translator<Key> => {
  const numberFormat = new Intl.NumberFormat(locale);
  const pluralRules = new Intl.PluralRules(locale);

  const template = (key: string, count: unknown): string => {
    if (!dictionary) return key;
    if (typeof count === 'number') {
      const text =
        dictionary[`${key}_${pluralRules.select(count)}`] ??
        dictionary[`${key}_other`];
      if (text !== undefined) return text;
    }
    return dictionary[key] ?? key;
  };

  const show = (value: string | number) =>
    typeof value === 'number' ? numberFormat.format(value) : value;

  const toDate = (value: Date | string | number) =>
    value instanceof Date ? value : new Date(value);

  return {
    locale,
    t: (key, params) =>
      template(key, params?.count).replace(PLACEHOLDER, (match, name) =>
        params && name in params ? show(params[name]) : match,
      ),
    rich: (key, params) =>
      template(key, params.count)
        .split(/(\{\{\s*\w+\s*\}\})/)
        .map(part => {
          const name = /^\{\{\s*(\w+)\s*\}\}$/.exec(part)?.[1];
          if (name === undefined || !(name in params)) return part;
          const value = params[name];
          return typeof value === 'number' ? numberFormat.format(value) : value;
        }),
    number: (value, options) =>
      options
        ? new Intl.NumberFormat(locale, options).format(value)
        : numberFormat.format(value),
    date: (value, options = { dateStyle: 'medium' }) => {
      const date = toDate(value);
      return Number.isNaN(date.getTime())
        ? ''
        : new Intl.DateTimeFormat(locale, options).format(date);
    },
    relativeTime: (value, now = new Date()) => {
      const diff = toDate(value).getTime() - now.getTime();
      if (Number.isNaN(diff)) return '';
      const format = new Intl.RelativeTimeFormat(locale, { numeric: 'auto' });
      for (const [unit, ms] of RELATIVE_UNITS)
        if (Math.abs(diff) >= ms)
          return format.format(Math.round(diff / ms), unit);
      return format.format(0, 'minute');
    },
  };
};
