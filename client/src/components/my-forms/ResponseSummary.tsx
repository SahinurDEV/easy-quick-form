import { useQuery } from '@tanstack/react-query';

import LoadingSvg from '@/assets/loading.svg';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import Error from '../../pages/Error';
import { useT, type AppKey } from '../../i18n';

export type QuestionSummary = {
  key: string;
  elementId: string | null;
  type: string;
  kind: 'choice' | 'number' | 'date' | 'text' | 'files';
  question: string;
  inForm: boolean;
  answered: number;
  options?: { label: string; count: number }[];
  moreOptions?: number;
  numbers?: {
    count: number;
    min: number;
    max: number;
    average: number;
    median: number;
  } | null;
  dates?: { earliest: string; latest: string } | null;
  latest?: { answer: string; submittedAt: string }[];
  files?: { count: number; responses: number };
};

export type ResponseSummaryData = {
  total: number;
  firstResponseAt: string | null;
  lastResponseAt: string | null;
  timeZone: string;
  perDay: { date: string; count: number }[];
  questions: QuestionSummary[];
  questionsTruncated: boolean;
};

const TYPE_LABELS: Record<string, AppKey> = {
  'single-line': 'summary.type.single-line',
  'multi-line': 'summary.type.multi-line',
  'rich-text': 'summary.type.rich-text',
  number: 'summary.type.number',
  'multi-choice': 'summary.type.multi-choice',
  dropdown: 'summary.type.dropdown',
  combobox: 'summary.type.combobox',
  checklist: 'summary.type.checklist',
  checkbox: 'summary.type.checkbox',
  switch: 'summary.type.switch',
  date: 'summary.type.date',
  'date-range': 'summary.type.date-range',
  time: 'summary.type.time',
  'file-upload': 'summary.type.file-upload',
};

const FRACTION: Intl.NumberFormatOptions = { maximumFractionDigits: 2 };

const percent = (count: number, of: number) =>
  of > 0 ? Math.round((count / of) * 100) : 0;

// "2026-12-29" is a calendar day, not a moment: keep it out of time zones.
const useDayLabel = () => {
  const { date: formatDate } = useT();
  return (date: string) => {
    const [year, month, day] = date.split('-').map(Number);
    return formatDate(new Date(year, month - 1, day), {
      month: 'short',
      day: 'numeric',
    });
  };
};

const browserTimeZone = () => {
  try {
    return Intl.DateTimeFormat().resolvedOptions().timeZone || 'UTC';
  } catch {
    return 'UTC';
  }
};

export default function ResponseSummary({ formId }: { formId: string }) {
  const axiosPrivate = useAxiosPrivate();
  const timeZone = browserTimeZone();
  const { t, number, date, relativeTime } = useT();

  const { data, isPending, isError } = useQuery<ResponseSummaryData>({
    queryKey: ['forms', formId, 'responses', 'summary', timeZone],
    queryFn: () =>
      axiosPrivate('/forms/' + formId + '/responses/summary', {
        params: { tz: timeZone },
      }).then(res => res.data.data.summary),
  });

  if (isPending)
    return (
      <img
        src={LoadingSvg}
        alt={t('common.loading')}
        className="mx-auto my-8 h-20"
      />
    );
  if (isError) return <Error fullScreen={false} />;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat
          label={t('myForms.responses')}
          value={number(data.total, FRACTION)}
        />
        <Stat
          label={t('summary.first')}
          value={data.firstResponseAt ? date(data.firstResponseAt) : '-'}
        />
        <Stat
          label={t('summary.latest')}
          value={data.lastResponseAt ? relativeTime(data.lastResponseAt) : '-'}
        />
      </dl>

      <PerDayChart days={data.perDay} />

      {data.questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">{t('summary.empty')}</p>
      ) : (
        <ol className="space-y-4">
          {data.questions.map(question => (
            <li key={question.key}>
              <QuestionCard question={question} />
            </li>
          ))}
        </ol>
      )}
      {data.questionsTruncated ? (
        <p className="text-sm text-muted-foreground">
          {t('summary.truncated', { number: data.questions.length })}
        </p>
      ) : null}
    </div>
  );
}

function Stat({ label, value }: { label: string; value: string }) {
  return (
    <div className="rounded-lg border border-border bg-card px-3 py-2 text-card-foreground">
      <dt className="text-xs text-muted-foreground">{label}</dt>
      <dd className="break-words text-base font-semibold sm:text-lg">
        {value}
      </dd>
    </div>
  );
}

function PerDayChart({ days }: { days: ResponseSummaryData['perDay'] }) {
  const { t, number } = useT();
  const dayLabel = useDayLabel();
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const peak = days.reduce(
    (best, day) => (day.count > best.count ? day : best),
    days[0] ?? { date: '', count: 0 },
  );
  const caption =
    total === 0
      ? t('summary.perDayNone', { days: days.length })
      : t('summary.perDayCaption', {
          count: total,
          days: days.length,
          day: dayLabel(peak.date),
          peak: peak.count,
        });

  return (
    <section
      aria-labelledby="summary-per-day"
      className="rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h3 id="summary-per-day" className="text-sm font-medium">
        {t('summary.perDay')}
      </h3>
      <p className="mt-1 text-sm text-muted-foreground">{caption}</p>
      {total > 0 ? (
        <>
          <div
            role="img"
            aria-label={caption}
            className="mt-3 flex h-20 items-end gap-0.5 border-b border-border"
          >
            {days.map(day => (
              <div
                key={day.date}
                title={t('summary.dayCount', {
                  day: dayLabel(day.date),
                  count: day.count,
                })}
                className="flex h-full min-w-0 flex-1 items-end"
              >
                {day.count > 0 ? (
                  <div
                    className="w-full rounded-t-sm bg-primary"
                    style={{
                      height: `${Math.max(4, (day.count / peak.count) * 100)}%`,
                    }}
                  />
                ) : null}
              </div>
            ))}
          </div>
          <div
            aria-hidden="true"
            className="mt-1 flex justify-between text-xs text-muted-foreground"
          >
            <span>{dayLabel(days[0].date)}</span>
            <span>{t('summary.tallest', { number: peak.count })}</span>
            <span>{dayLabel(days[days.length - 1].date)}</span>
          </div>
          {/* The same numbers for screen readers. */}
          <table className="sr-only">
            <caption>{t('summary.daysTable')}</caption>
            <thead>
              <tr>
                <th scope="col">{t('summary.day')}</th>
                <th scope="col">{t('myForms.responses')}</th>
              </tr>
            </thead>
            <tbody>
              {days
                .filter(day => day.count > 0)
                .map(day => (
                  <tr key={day.date}>
                    <th scope="row">{dayLabel(day.date)}</th>
                    <td>{number(day.count)}</td>
                  </tr>
                ))}
            </tbody>
          </table>
        </>
      ) : null}
    </section>
  );
}

function QuestionCard({ question }: { question: QuestionSummary }) {
  const { kind, type, answered } = question;
  const { t, rich, number, date, relativeTime } = useT();

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
      <h3 className="break-words text-sm font-medium">{question.question}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {[
          t(TYPE_LABELS[type] ?? 'summary.type.other'),
          t('summary.answers', { count: answered }),
          ...(question.inForm ? [] : [t('summary.notInForm')]),
        ].join(' · ')}
      </p>

      <div className="mt-3">
        {kind === 'choice' ? (
          <ChoiceBars question={question} />
        ) : answered === 0 ? (
          <p className="text-sm text-muted-foreground">
            {t('summary.noAnswers')}
          </p>
        ) : kind === 'number' ? (
          question.numbers ? (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat
                label={t('summary.minimum')}
                value={number(question.numbers.min, FRACTION)}
              />
              <Stat
                label={t('summary.maximum')}
                value={number(question.numbers.max, FRACTION)}
              />
              <Stat
                label={t('summary.average')}
                value={number(question.numbers.average, FRACTION)}
              />
              <Stat
                label={t('summary.median')}
                value={number(question.numbers.median, FRACTION)}
              />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('summary.noNumbers')}
            </p>
          )
        ) : kind === 'date' ? (
          question.dates ? (
            <p className="text-sm">
              {rich('summary.dateRange', {
                from: (
                  <span key="from" className="font-medium">
                    {date(question.dates.earliest, { dateStyle: 'long' })}
                  </span>
                ),
                to: (
                  <span key="to" className="font-medium">
                    {date(question.dates.latest, { dateStyle: 'long' })}
                  </span>
                ),
              })}
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              {t('summary.noDates')}
            </p>
          )
        ) : kind === 'files' ? (
          <p className="text-sm">
            {rich('summary.files', {
              files: (
                <span key="files" className="font-medium">
                  {t('summary.fileCount', {
                    count: question.files?.count ?? 0,
                  })}
                </span>
              ),
              responses: t('summary.responseCount', {
                count: question.files?.responses ?? 0,
              }),
            })}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">
              {t('summary.latestAnswers')}
            </p>
            <ul className="mt-1 space-y-2">
              {(question.latest ?? []).map((entry, index) => (
                <li
                  key={index}
                  className="rounded-md border border-border px-2 py-1 text-sm"
                >
                  <p className="whitespace-pre-line break-words">
                    {entry.answer}
                  </p>
                  <p className="text-xs text-muted-foreground">
                    {relativeTime(entry.submittedAt)}
                  </p>
                </li>
              ))}
            </ul>
          </>
        )}
      </div>
    </section>
  );
}

function ChoiceBars({ question }: { question: QuestionSummary }) {
  const options = question.options ?? [];
  const { t, number } = useT();
  if (options.length === 0)
    return (
      <p className="text-sm text-muted-foreground">{t('summary.noAnswers')}</p>
    );

  return (
    <>
      <ul className="space-y-2">
        {options.map(({ label, count }) => {
          const share = percent(count, question.answered);
          return (
            <li key={label}>
              <div className="flex items-baseline justify-between gap-3 text-sm">
                <span className="min-w-0 break-words">{label}</span>
                <span className="shrink-0 tabular-nums text-muted-foreground">
                  {number(count)} ({number(share)}%)
                </span>
              </div>
              <div
                aria-hidden="true"
                className="mt-1 h-2 overflow-hidden rounded-full bg-muted"
              >
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${Math.min(100, share)}%` }}
                />
              </div>
            </li>
          );
        })}
      </ul>
      {question.moreOptions ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t('summary.moreOptions', { count: question.moreOptions })}
        </p>
      ) : null}
      {question.type === 'checklist' && question.answered > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          {t('summary.checklistNote', { count: question.answered })}
        </p>
      ) : null}
    </>
  );
}
