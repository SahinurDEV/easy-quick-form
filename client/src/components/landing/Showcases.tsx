import { useId, useState } from 'react';

import { LOCALES, LOCALE_NAMES, useT, type Locale } from '../../i18n';
import { cn } from '../../lib/utils';

const panelClass = 'rounded-2xl border bg-card p-5 shadow-sm sm:p-7';

const choiceClass = (active: boolean) =>
  cn(
    'rounded-md border px-4 py-1.5 text-sm font-medium outline-none transition-colors focus-visible:ring-2 focus-visible:ring-primary focus-visible:ring-offset-2 focus-visible:ring-offset-card',
    active
      ? 'border-primary bg-primary text-primary-foreground'
      : 'hover:border-primary hover:text-primary',
  );

/** Conditional logic: the answer to one question brings up the next. */
export function LogicShowcase() {
  const { t, rich } = useT();
  const [guest, setGuest] = useState(true);
  const labelId = useId();
  const inputId = useId();

  return (
    <div className={panelClass}>
      <p id={labelId} className="text-sm font-semibold">
        {t('landing.logic.question')}
      </p>
      <div role="group" aria-labelledby={labelId} className="mt-3 flex gap-2">
        {[true, false].map(value => (
          <button
            key={String(value)}
            type="button"
            aria-pressed={guest === value}
            onClick={() => setGuest(value)}
            className={choiceClass(guest === value)}
          >
            {t(value ? 'common.yes' : 'common.no')}
          </button>
        ))}
      </div>
      {/* Keeps its height, so the page does not jump when it is hidden. */}
      <div className="mt-6 h-[68px]" aria-live="polite">
        {guest ? (
          <div className="duration-200 animate-in fade-in slide-in-from-top-1 motion-reduce:animate-none">
            <label htmlFor={inputId} className="text-sm font-semibold">
              {t('landing.logic.followUp')}
            </label>
            <input
              id={inputId}
              type="text"
              autoComplete="off"
              className="mt-2 h-9 w-full rounded-md border bg-background px-3 text-sm outline-none focus-visible:ring-2 focus-visible:ring-primary"
            />
          </div>
        ) : (
          <p className="text-sm text-muted-foreground">
            {t('landing.logic.hidden')}
          </p>
        )}
      </div>
      <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">
        {rich('landing.logic.rule', {
          question: (
            <strong key="question" className="font-semibold text-foreground">
              {t('landing.logic.question')}
            </strong>
          ),
          answer: (
            <strong key="answer" className="font-semibold text-foreground">
              {t('common.yes')}
            </strong>
          ),
        })}
      </p>
    </div>
  );
}

const SAMPLE_COUNTS = [
  { label: 'landing.sample.optionA', count: 21 },
  { label: 'landing.sample.optionB', count: 14 },
  { label: 'landing.sample.optionC', count: 7 },
] as const;

/** The summary of a question, drawn from made-up answers (and says so). */
export function SummaryShowcase() {
  const { t, number } = useT();
  const total = SAMPLE_COUNTS.reduce((sum, { count }) => sum + count, 0);

  return (
    <figure className={panelClass}>
      <figcaption className="flex items-baseline justify-between gap-4">
        <span className="text-sm font-semibold">
          {t('landing.sample.checklist')}
        </span>
        <span className="shrink-0 text-sm text-muted-foreground">
          {t('landing.summary.sample')}
        </span>
      </figcaption>
      <dl className="mt-5 space-y-4">
        {SAMPLE_COUNTS.map(({ label, count }) => {
          const share = Math.round((count / total) * 100);
          return (
            <div key={label}>
              <div className="flex justify-between gap-4 text-sm">
                <dt>{t(label)}</dt>
                <dd className="tabular-nums text-muted-foreground">
                  {number(count)} · {number(share)}%
                </dd>
              </div>
              <div className="mt-1.5 h-2.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${share}%` }}
                />
              </div>
            </div>
          );
        })}
      </dl>
      <p className="mt-5 border-t pt-4 text-sm text-muted-foreground">
        {t('summary.answers', { count: total })}
      </p>
    </figure>
  );
}

// What a respondent sees, in each form language. These are samples of a form
// page, so they stay in that language whatever the interface is in.
const STEP_TEXTS: Record<
  Locale,
  { step: string; question: string; answer: string; back: string; next: string }
> = {
  en: {
    step: 'Step 2 of 3',
    question: 'How did you hear about us?',
    answer: 'From a friend',
    back: 'Back',
    next: 'Next',
  },
  bn: {
    step: 'ধাপ ২ / ৩',
    question: 'আমাদের কথা কীভাবে জানলেন?',
    answer: 'বন্ধুর কাছ থেকে',
    back: 'পেছনে',
    next: 'পরের ধাপ',
  },
};

/** A step of a multi-step form, in the form language you pick. */
export function LanguageShowcase() {
  const { t } = useT();
  const [locale, setLocale] = useState<Locale>('bn');
  const texts = STEP_TEXTS[locale];

  return (
    <div className={panelClass}>
      <div
        role="group"
        aria-label={t('formLanguage.title')}
        className="flex gap-2"
      >
        {LOCALES.map(value => (
          <button
            key={value}
            type="button"
            lang={value}
            aria-pressed={locale === value}
            onClick={() => setLocale(value)}
            className={choiceClass(locale === value)}
          >
            {LOCALE_NAMES[value]}
          </button>
        ))}
      </div>
      <div lang={locale} className="mt-6 border-t pt-5">
        <p className="text-sm text-muted-foreground">{texts.step}</p>
        <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
          <div className="h-full w-2/3 rounded-full bg-primary" />
        </div>
        <p className="mt-5 text-sm font-semibold">{texts.question}</p>
        <p className="mt-2 flex h-9 items-center rounded-md border bg-background px-3 text-sm">
          {texts.answer}
        </p>
        <div aria-hidden="true" className="mt-5 flex justify-between text-sm">
          <span className="rounded-md border px-4 py-1.5 font-medium">
            {texts.back}
          </span>
          <span className="rounded-md bg-primary px-4 py-1.5 font-medium text-primary-foreground">
            {texts.next}
          </span>
        </div>
      </div>
    </div>
  );
}
