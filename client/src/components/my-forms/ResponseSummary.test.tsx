import { cleanup, render, screen, within } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { createMemoryRouter, RouterProvider } from 'react-router-dom';

import ResponseSummary, {
  type QuestionSummary,
  type ResponseSummaryData,
} from './ResponseSummary';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useAxiosPrivate', () => ({ default: () => request }));

const days = (counts: Record<string, number> = {}) =>
  Array.from({ length: 30 }, (_unused, index) => {
    const date = new Date(Date.UTC(2026, 10, 30 + index))
      .toISOString()
      .slice(0, 10);
    return { date, count: counts[date] ?? 0 };
  });

const question = (overrides: Partial<QuestionSummary>): QuestionSummary => ({
  key: overrides.elementId ?? 'q',
  elementId: 'q',
  type: 'single-line',
  kind: 'text',
  question: 'Question',
  inForm: true,
  answered: 0,
  ...overrides,
});

const summary = (
  overrides: Partial<ResponseSummaryData> = {},
): ResponseSummaryData => ({
  total: 0,
  firstResponseAt: null,
  lastResponseAt: null,
  timeZone: 'UTC',
  perDay: days(),
  questions: [],
  questionsTruncated: false,
  ...overrides,
});

const renderSummary = async (data: ResponseSummaryData) => {
  request.mockResolvedValue({ data: { data: { summary: data } } });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ResponseSummary formId="form-1" />
    </QueryClientProvider>,
  );
  await screen.findByText('Responses per day');
};

const card = (title: string) =>
  screen.getByRole('heading', { name: title }).closest('section')!;

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ResponseSummary', () => {
  it('asks the server for the summary in the browser’s time zone', async () => {
    await renderSummary(summary());

    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/forms/form-1/responses/summary', {
      params: { tz: Intl.DateTimeFormat().resolvedOptions().timeZone },
    });
  });

  it('shows the total and when the first and latest responses came in', async () => {
    await renderSummary(
      summary({
        total: 1234,
        firstResponseAt: '2026-11-03T10:00:00.000Z',
        lastResponseAt: new Date(Date.now() - 2 * 3_600_000).toISOString(),
      }),
    );

    expect(screen.getByText('1,234')).toBeInTheDocument();
    expect(screen.getByText('Nov 3, 2026')).toBeInTheDocument();
    expect(screen.getByText('2 hours ago')).toBeInTheDocument();
  });

  it('draws one bar per day with responses and says the numbers in words', async () => {
    await renderSummary(
      summary({
        total: 7,
        perDay: days({ '2026-12-10': 2, '2026-12-12': 4, '2026-12-29': 1 }),
      }),
    );

    const text = '7 responses in the last 30 days. Busiest day: Dec 12 (4).';
    expect(screen.getByText(text)).toBeInTheDocument();
    const chart = screen.getByRole('img', { name: text });
    expect(chart.children).toHaveLength(30);
    expect(chart.querySelectorAll('.bg-primary')).toHaveLength(3);
    expect(
      screen.getByTitle('Dec 12: 4 responses').firstElementChild,
    ).toHaveStyle({ height: '100%' });
    expect(
      screen.getByTitle('Dec 10: 2 responses').firstElementChild,
    ).toHaveStyle({ height: '50%' });
    expect(
      screen.getByTitle('Dec 11: 0 responses').firstElementChild,
    ).toBeNull();
    // The same numbers as a table for screen readers.
    const table = screen.getByRole('table', { name: 'Days with responses' });
    expect(within(table).getAllByRole('row')).toHaveLength(4);
    expect(
      within(table).getByRole('row', { name: 'Dec 29 1' }),
    ).toBeInTheDocument();
  });

  it('has no chart when nothing came in for 30 days', async () => {
    await renderSummary(summary({ total: 3 }));

    expect(
      screen.getByText('No responses in the last 30 days.'),
    ).toBeInTheDocument();
    expect(screen.queryByRole('img')).not.toBeInTheDocument();
  });

  it('shows counts and percentages of a choice question as text and as bars', async () => {
    await renderSummary(
      summary({
        total: 8,
        questions: [
          question({
            elementId: 'session',
            type: 'multi-choice',
            kind: 'choice',
            question: 'Which session?',
            answered: 8,
            options: [
              { label: 'Morning', count: 6 },
              { label: 'Afternoon', count: 2 },
              { label: 'Evening', count: 0 },
            ],
            moreOptions: 0,
          }),
        ],
      }),
    );

    const section = within(card('Which session?'));
    expect(
      section.getByText('Multiple choice · 8 answers'),
    ).toBeInTheDocument();
    const rows = section.getAllByRole('listitem');
    expect(rows.map(row => row.textContent)).toEqual([
      'Morning6 (75%)',
      'Afternoon2 (25%)',
      'Evening0 (0%)',
    ]);
    const widths = rows.map(
      row => row.querySelector<HTMLElement>('.bg-primary')!.style.width,
    );
    expect(widths).toEqual(['75%', '25%', '0%']);
  });

  it('explains why checklist shares can pass 100% and mentions answers it left out', async () => {
    await renderSummary(
      summary({
        questions: [
          question({
            type: 'checklist',
            kind: 'choice',
            question: 'Topics',
            answered: 4,
            options: [
              { label: 'React', count: 4 },
              { label: 'Node', count: 3 },
            ],
            moreOptions: 12,
          }),
        ],
      }),
    );

    const section = within(card('Topics'));
    expect(section.getByText('4 (100%)')).toBeInTheDocument();
    expect(section.getByText('3 (75%)')).toBeInTheDocument();
    expect(section.getByText(/more than\s+100%/)).toBeInTheDocument();
    expect(section.getByText('And 12 other answers.')).toBeInTheDocument();
  });

  it('shows min, max, average and median of a number question', async () => {
    await renderSummary(
      summary({
        questions: [
          question({
            type: 'number',
            kind: 'number',
            question: 'Age',
            answered: 5,
            numbers: {
              count: 5,
              min: 18,
              max: 1040,
              average: 27.123,
              median: 25.5,
            },
          }),
        ],
      }),
    );

    const section = within(card('Age'));
    const value = (label: string) =>
      section.getByText(label).nextElementSibling!.textContent;
    expect(value('Minimum')).toBe('18');
    expect(value('Maximum')).toBe('1,040');
    expect(value('Average')).toBe('27.12');
    expect(value('Median')).toBe('25.5');
  });

  it('shows the range of a date question', async () => {
    await renderSummary(
      summary({
        questions: [
          question({
            type: 'date',
            kind: 'date',
            question: 'Arrival',
            answered: 3,
            dates: {
              earliest: new Date(2027, 0, 5).toISOString(),
              latest: new Date(2027, 2, 10).toISOString(),
            },
          }),
        ],
      }),
    );

    expect(card('Arrival')).toHaveTextContent(
      'From January 5th, 2027 to March 10th, 2027',
    );
  });

  it('shows the count and the latest answers of a text question', async () => {
    await renderSummary(
      summary({
        questions: [
          question({
            question: 'Your name',
            answered: 12,
            latest: [
              {
                answer: 'Grace <b>Hopper</b>',
                submittedAt: new Date(Date.now() - 60_000).toISOString(),
              },
              {
                answer: 'Ada',
                submittedAt: new Date(Date.now() - 86_400_000).toISOString(),
              },
            ],
          }),
        ],
      }),
    );

    const section = within(card('Your name'));
    expect(section.getByText('Short text · 12 answers')).toBeInTheDocument();
    // Shown as text, never as markup.
    expect(section.getByText('Grace <b>Hopper</b>')).toBeInTheDocument();
    expect(section.getByText('Ada')).toBeInTheDocument();
    expect(section.getByText('a minute ago')).toBeInTheDocument();
    expect(section.getByText('a day ago')).toBeInTheDocument();
  });

  it('shows how many files a file question received', async () => {
    await renderSummary(
      summary({
        questions: [
          question({
            type: 'file-upload',
            kind: 'files',
            question: 'Your CV',
            answered: 2,
            files: { count: 3, responses: 2 },
          }),
        ],
      }),
    );

    expect(card('Your CV')).toHaveTextContent('3 files in 2 responses');
  });

  it('marks questions that were removed and says when nothing was answered', async () => {
    await renderSummary(
      summary({
        questions: [
          question({
            key: 'a',
            type: 'number',
            kind: 'number',
            question: 'Old question',
            inForm: false,
            answered: 0,
            numbers: null,
          }),
          question({
            key: 'b',
            type: 'number',
            kind: 'number',
            question: 'Badly answered',
            answered: 1,
            numbers: null,
          }),
        ],
        questionsTruncated: true,
      }),
    );

    expect(card('Old question')).toHaveTextContent(
      'Number · 0 answers · no longer in the form',
    );
    expect(card('Old question')).toHaveTextContent('No answers yet.');
    expect(card('Badly answered')).toHaveTextContent('Number · 1 answer');
    expect(card('Badly answered')).toHaveTextContent(
      'None of the answers is a number.',
    );
    expect(
      screen.getByText('Only the 2 most recent questions are shown.'),
    ).toBeInTheDocument();
  });

  it('shows an error when the summary cannot be loaded', async () => {
    request.mockRejectedValue(new Error('500'));
    // The shared error message reads the route error, so it needs a router.
    const router = createMemoryRouter([
      { path: '/', element: <ResponseSummary formId="form-1" /> },
    ]);
    render(
      <QueryClientProvider
        client={
          new QueryClient({ defaultOptions: { queries: { retry: false } } })
        }
      >
        <RouterProvider router={router} />
      </QueryClientProvider>,
    );

    expect(await screen.findByAltText('Error')).toBeInTheDocument();
  });
});
