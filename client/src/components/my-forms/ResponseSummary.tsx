import { useQuery } from '@tanstack/react-query';
import { format } from 'date-fns';
import dayjs from 'dayjs';
import relativeTime from 'dayjs/plugin/relativeTime';

import LoadingSvg from '@/assets/loading.svg';
import useAxiosPrivate from '../../hooks/useAxiosPrivate';
import Error from '../../pages/Error';

dayjs.extend(relativeTime);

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

const TYPE_LABELS: Record<string, string> = {
  'single-line': 'Short text',
  'multi-line': 'Long text',
  'rich-text': 'Rich text',
  number: 'Number',
  'multi-choice': 'Multiple choice',
  dropdown: 'Dropdown',
  combobox: 'Combobox',
  checklist: 'Checklist',
  checkbox: 'Checkbox',
  switch: 'Switch',
  date: 'Date',
  'date-range': 'Date range',
  time: 'Time',
  'file-upload': 'File upload',
};

const numberFormat = new Intl.NumberFormat('en', { maximumFractionDigits: 2 });
const formatNumber = (value: number) => numberFormat.format(value);
const plural = (count: number, one: string, many = one + 's') =>
  `${formatNumber(count)} ${count === 1 ? one : many}`;
const percent = (count: number, of: number) =>
  of > 0 ? Math.round((count / of) * 100) : 0;

// "2026-12-29" is a calendar day, not a moment: keep it out of time zones.
const dayLabel = (date: string) => {
  const [year, month, day] = date.split('-').map(Number);
  return format(new Date(year, month - 1, day), 'MMM d');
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
        alt="Loading Spinner"
        className="mx-auto my-8 h-20"
      />
    );
  if (isError) return <Error fullScreen={false} />;

  return (
    <div className="space-y-4">
      <dl className="grid grid-cols-3 gap-2 sm:gap-3">
        <Stat label="Responses" value={formatNumber(data.total)} />
        <Stat
          label="First"
          value={
            data.firstResponseAt
              ? format(new Date(data.firstResponseAt), 'MMM d, y')
              : '-'
          }
        />
        <Stat
          label="Latest"
          value={
            data.lastResponseAt ? dayjs(data.lastResponseAt).fromNow() : '-'
          }
        />
      </dl>

      <PerDayChart days={data.perDay} />

      {data.questions.length === 0 ? (
        <p className="text-sm text-muted-foreground">
          No answers to summarise yet.
        </p>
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
          Only the {data.questions.length} most recent questions are shown.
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
  const total = days.reduce((sum, day) => sum + day.count, 0);
  const peak = days.reduce(
    (best, day) => (day.count > best.count ? day : best),
    days[0] ?? { date: '', count: 0 },
  );
  const caption =
    total === 0
      ? `No responses in the last ${days.length} days.`
      : `${plural(total, 'response')} in the last ${days.length} days. Busiest day: ${dayLabel(peak.date)} (${formatNumber(peak.count)}).`;

  return (
    <section
      aria-labelledby="summary-per-day"
      className="rounded-lg border border-border bg-card p-4 text-card-foreground"
    >
      <h3 id="summary-per-day" className="text-sm font-medium">
        Responses per day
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
                title={`${dayLabel(day.date)}: ${plural(day.count, 'response')}`}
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
            <span>Tallest bar: {formatNumber(peak.count)}</span>
            <span>{dayLabel(days[days.length - 1].date)}</span>
          </div>
          {/* The same numbers for screen readers. */}
          <table className="sr-only">
            <caption>Days with responses</caption>
            <thead>
              <tr>
                <th scope="col">Day</th>
                <th scope="col">Responses</th>
              </tr>
            </thead>
            <tbody>
              {days
                .filter(day => day.count > 0)
                .map(day => (
                  <tr key={day.date}>
                    <th scope="row">{dayLabel(day.date)}</th>
                    <td>{day.count}</td>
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

  return (
    <section className="rounded-lg border border-border bg-card p-4 text-card-foreground">
      <h3 className="break-words text-sm font-medium">{question.question}</h3>
      <p className="mt-1 text-xs text-muted-foreground">
        {TYPE_LABELS[type] ?? 'Question'} · {plural(answered, 'answer')}
        {question.inForm ? '' : ' · no longer in the form'}
      </p>

      <div className="mt-3">
        {kind === 'choice' ? (
          <ChoiceBars question={question} />
        ) : answered === 0 ? (
          <p className="text-sm text-muted-foreground">No answers yet.</p>
        ) : kind === 'number' ? (
          question.numbers ? (
            <dl className="grid grid-cols-2 gap-3 sm:grid-cols-4">
              <Stat
                label="Minimum"
                value={formatNumber(question.numbers.min)}
              />
              <Stat
                label="Maximum"
                value={formatNumber(question.numbers.max)}
              />
              <Stat
                label="Average"
                value={formatNumber(question.numbers.average)}
              />
              <Stat
                label="Median"
                value={formatNumber(question.numbers.median)}
              />
            </dl>
          ) : (
            <p className="text-sm text-muted-foreground">
              None of the answers is a number.
            </p>
          )
        ) : kind === 'date' ? (
          question.dates ? (
            <p className="text-sm">
              From{' '}
              <span className="font-medium">
                {format(new Date(question.dates.earliest), 'PPP')}
              </span>{' '}
              to{' '}
              <span className="font-medium">
                {format(new Date(question.dates.latest), 'PPP')}
              </span>
            </p>
          ) : (
            <p className="text-sm text-muted-foreground">
              None of the answers is a date.
            </p>
          )
        ) : kind === 'files' ? (
          <p className="text-sm">
            <span className="font-medium">
              {plural(question.files?.count ?? 0, 'file')}
            </span>{' '}
            in {plural(question.files?.responses ?? 0, 'response')}
          </p>
        ) : (
          <>
            <p className="text-xs text-muted-foreground">Latest answers</p>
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
                    {dayjs(entry.submittedAt).fromNow()}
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
  if (options.length === 0)
    return <p className="text-sm text-muted-foreground">No answers yet.</p>;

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
                  {formatNumber(count)} ({share}%)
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
          And {plural(question.moreOptions, 'other answer')}.
        </p>
      ) : null}
      {question.type === 'checklist' && question.answered > 0 ? (
        <p className="mt-2 text-xs text-muted-foreground">
          Share of the {plural(question.answered, 'response')} that ticked a
          box. People can tick several, so the shares can add up to more than
          100%.
        </p>
      ) : null}
    </>
  );
}
