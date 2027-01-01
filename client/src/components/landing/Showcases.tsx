import { useId, useState } from 'react';

import { useFormT, useT, type AppKey } from '../../i18n';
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

const STEPS = [
  { question: 'landing.steps.q1', answer: 'landing.steps.a1' },
  { question: 'landing.steps.q2', answer: 'landing.steps.a2' },
  { question: 'landing.steps.q3', answer: 'landing.steps.a3' },
] as const satisfies readonly { question: AppKey; answer: AppKey }[];

/** A multi-step form: go back and forth between its steps. */
export function StepsShowcase() {
  const { t } = useT();
  const { t: f } = useFormT();
  const [step, setStep] = useState(1);
  const { question, answer } = STEPS[step];
  const last = step === STEPS.length - 1;

  return (
    <div className={panelClass}>
      <p aria-live="polite" className="text-sm text-muted-foreground">
        {f('form.step', { current: step + 1, total: STEPS.length })}
      </p>
      <div className="mt-2 h-1.5 overflow-hidden rounded-full bg-muted">
        <div
          className="h-full rounded-full bg-primary transition-[width] motion-reduce:transition-none"
          style={{ width: `${((step + 1) / STEPS.length) * 100}%` }}
        />
      </div>
      <p className="mt-5 text-sm font-semibold">{t(question)}</p>
      <p className="mt-2 flex h-9 items-center rounded-md border bg-background px-3 text-sm">
        {t(answer)}
      </p>
      <div className="mt-5 flex justify-between">
        <button
          type="button"
          disabled={step === 0}
          onClick={() => setStep(step - 1)}
          className={cn(choiceClass(false), 'disabled:invisible')}
        >
          {f('form.back')}
        </button>
        <button
          type="button"
          disabled={last}
          onClick={() => setStep(step + 1)}
          className={cn(choiceClass(true), 'disabled:invisible')}
        >
          {f('form.next')}
        </button>
      </div>
    </div>
  );
}
