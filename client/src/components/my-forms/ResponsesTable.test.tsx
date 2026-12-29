import {
  cleanup,
  fireEvent,
  render,
  screen,
  within,
} from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import ResponsesTable from './ResponsesTable';

const request = vi.hoisted(() => vi.fn());
vi.mock('../../hooks/useAxiosPrivate', () => ({ default: () => request }));

const response = (index: number, extra: object[] = []) => ({
  _id: `response-${index}`,
  createdAt: new Date(2026, 11, 1, 10, index).toISOString(),
  response: [
    {
      elementType: 'single-line',
      question: '<p>Your <strong>name</strong></p>',
      answer: `Person ${index}`,
    },
    ...extra,
  ],
});

const pages =
  (total: number) =>
  (_url: string, config: { params: { page: number; pageSize: number } }) => {
    const { page, pageSize } = config.params;
    const all = Array.from({ length: total }, (_unused, i) =>
      response(total - i),
    );
    return Promise.resolve({
      data: {
        data: {
          responses: all.slice(page * pageSize, (page + 1) * pageSize),
          total,
          page,
          pageSize,
        },
      },
    });
  };

const renderTable = () =>
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ResponsesTable formId="form-1" />
    </QueryClientProvider>,
  );

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('ResponsesTable', () => {
  it('shows one row per response and one column per question', async () => {
    request.mockResolvedValue({
      data: {
        data: {
          total: 2,
          responses: [
            response(2, [
              {
                elementType: 'switch',
                question: '<p>Lunch?</p>',
                answer: true,
              },
              {
                elementType: 'checklist',
                question: '<p>Topics</p>',
                answer: ['React', 'Node'],
              },
              {
                elementType: 'date',
                question: '<p>Arrival</p>',
                answer: new Date(2027, 0, 5).toISOString(),
              },
            ]),
            response(1),
          ],
        },
      },
    });
    renderTable();

    const table = await screen.findByRole('table');
    expect(
      within(table)
        .getAllByRole('columnheader')
        .map(header => header.textContent),
    ).toEqual(['Submitted', 'Your name', 'Lunch?', 'Topics', 'Arrival']);

    const rows = within(table).getAllByRole('row').slice(1);
    expect(rows).toHaveLength(2);
    expect(
      within(rows[0])
        .getAllByRole('cell')
        .map(cell => cell.textContent),
    ).toEqual([
      'Dec 1, 2026, 10:02 AM',
      'Person 2',
      'Yes',
      'React; Node',
      'Jan 5, 2027',
    ]);
    // A question this response did not answer.
    expect(
      within(rows[1])
        .getAllByRole('cell')
        .map(cell => cell.textContent),
    ).toEqual(['Dec 1, 2026, 10:01 AM', 'Person 1', '-', '-', '-']);
    expect(screen.getByText('1-2 of 2, newest first')).toBeInTheDocument();
  });

  it('asks the server for one page at a time', async () => {
    request.mockImplementation(pages(45));
    renderTable();

    await screen.findByText('Person 45');
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/forms/form-1/responses', {
      params: { page: 0, pageSize: 20 },
    });
    expect(screen.getAllByRole('row')).toHaveLength(21);
    expect(screen.getByText('Page 1 of 3')).toBeInTheDocument();
    expect(
      screen.getByRole('button', { name: 'Previous page' }),
    ).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Person 25');
    expect(request).toHaveBeenLastCalledWith('/forms/form-1/responses', {
      params: { page: 1, pageSize: 20 },
    });
    expect(screen.getByText('21-40 of 45, newest first')).toBeInTheDocument();

    fireEvent.click(screen.getByRole('button', { name: 'Next page' }));
    await screen.findByText('Person 5');
    expect(screen.getAllByRole('row')).toHaveLength(6);
    expect(screen.getByText('41-45 of 45, newest first')).toBeInTheDocument();
    expect(screen.getByRole('button', { name: 'Next page' })).toBeDisabled();

    fireEvent.click(screen.getByRole('button', { name: 'Previous page' }));
    await screen.findByText('Person 25');
  });

  it('can be scrolled with the keyboard', async () => {
    request.mockImplementation(pages(1));
    renderTable();

    const region = await screen.findByRole('region', {
      name: 'Responses table',
    });
    expect(region).toHaveAttribute('tabindex', '0');
    expect(region.className).toContain('overflow-auto');
  });
});
