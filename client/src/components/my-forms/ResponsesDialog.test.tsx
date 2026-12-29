import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import ResponsesDialog from './ResponsesDialog';

const request = vi.hoisted(() => Object.assign(vi.fn(), { get: vi.fn() }));
vi.mock('../../hooks/useAxiosPrivate', () => ({ default: () => request }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock('react-hot-toast', () => ({ default: { error: toastError } }));

const fileId = 'a'.repeat(32);
const responses = [
  {
    _id: 'response-1',
    form: 'form-1',
    createdAt: '2026-12-01T10:00:00.000Z',
    updatedAt: '2026-12-01T10:00:00.000Z',
    response: [
      {
        _id: 'entry-1',
        elementType: 'file-upload',
        question: '<p>Your CV</p>',
        answer: [
          {
            id: fileId,
            name: 'My CV.pdf',
            size: 2048,
            type: 'application/pdf',
          },
          // Not a stored file: must not get a download button.
          { name: 'forged.exe' },
        ],
      },
      {
        _id: 'entry-2',
        elementType: 'file-upload',
        question: '<p>Photo</p>',
        answer: [],
      },
    ],
  },
];

const openDialog = async () => {
  request.mockResolvedValue({ data: { data: { responses } } });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <ResponsesDialog formId="form-1" closeHandler={() => {}}>
        Responses
      </ResponsesDialog>
    </QueryClientProvider>,
  );
  fireEvent.click(screen.getByText('Responses'));
  await screen.findByText('1 Responses');
};

const createObjectURL = vi.fn(() => 'blob:mock');
const revokeObjectURL = vi.fn();

beforeEach(() => {
  Object.assign(URL, { createObjectURL, revokeObjectURL });
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
  vi.restoreAllMocks();
});

describe('ResponsesDialog with attached files', () => {
  it('lists the files of an answer with their size', async () => {
    await openDialog();

    expect(screen.getByText('My CV.pdf')).toBeInTheDocument();
    expect(screen.getByText('2 KB')).toBeInTheDocument();
    expect(screen.queryByText('forged.exe')).not.toBeInTheDocument();
    expect(
      screen.getAllByRole('button', { name: /^Download (?!CSV)/ }),
    ).toHaveLength(1);
    // There is no link to the file anywhere: it has no public URL.
    expect(document.querySelector(`a[href*="${fileId}"]`)).toBeNull();
  });

  it("downloads a file through the owner's session and saves it", async () => {
    const blob = new Blob(['%PDF-1.7'], { type: 'application/pdf' });
    request.get.mockResolvedValue({ data: blob });
    const click = vi
      .spyOn(HTMLAnchorElement.prototype, 'click')
      .mockImplementation(function (this: HTMLAnchorElement) {
        expect(this.download).toBe('My CV.pdf');
        expect(this.href).toBe('blob:mock');
      });
    await openDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Download My CV.pdf' }));

    await vi.waitFor(() => expect(click).toHaveBeenCalledTimes(1));
    expect(request.get).toHaveBeenCalledWith(
      `/forms/form-1/responses/response-1/files/${fileId}`,
      { responseType: 'blob' },
    );
    // Saved as a generic download, whatever type the file has.
    const saved = createObjectURL.mock.calls[0] as unknown as [Blob];
    expect(saved[0].type).toBe('application/octet-stream');
    expect(revokeObjectURL).toHaveBeenCalledWith('blob:mock');
  });

  it('tells the owner when a download fails', async () => {
    request.get.mockRejectedValue(new Error('404'));
    await openDialog();

    fireEvent.click(screen.getByRole('button', { name: 'Download My CV.pdf' }));

    await vi.waitFor(() =>
      expect(toastError).toHaveBeenCalledWith('Could not download "My CV.pdf"'),
    );
    expect(createObjectURL).not.toHaveBeenCalled();
  });
});

describe('ResponsesDialog views', () => {
  const tab = (name: string) => screen.getByRole('tab', { name });
  const summary = {
    total: 1,
    firstResponseAt: responses[0].createdAt,
    lastResponseAt: responses[0].createdAt,
    timeZone: 'UTC',
    perDay: [],
    questions: [],
    questionsTruncated: false,
  };
  const serve = () =>
    request.mockImplementation(
      (url: string, config?: { params?: { page?: number } }) =>
        Promise.resolve({
          data: {
            data: url.endsWith('/summary')
              ? { summary }
              : config?.params?.page !== undefined
                ? { responses, total: 1 }
                : { responses },
          },
        }),
    );

  it('opens on the one-by-one view without loading the summary or the table', async () => {
    await openDialog();

    expect(tab('One by one')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Summary')).toHaveAttribute('aria-selected', 'false');
    expect(tab('Table')).toHaveAttribute('aria-selected', 'false');
    expect(screen.getByText('My CV.pdf')).toBeVisible();
    expect(request).toHaveBeenCalledTimes(1);
    expect(request).toHaveBeenCalledWith('/forms/form-1/responses');
  });

  it('loads the summary when its tab is chosen', async () => {
    await openDialog();
    serve();

    fireEvent.click(tab('Summary'));

    expect(await screen.findByText('Responses per day')).toBeInTheDocument();
    expect(tab('Summary')).toHaveAttribute('aria-selected', 'true');
    expect(request).toHaveBeenCalledWith(
      '/forms/form-1/responses/summary',
      expect.objectContaining({ params: expect.any(Object) }),
    );
    expect(screen.getByRole('tabpanel')).toHaveAttribute(
      'aria-labelledby',
      'responses-tab-summary',
    );
    // The CSV download stays available in every view.
    expect(
      screen.getByRole('button', { name: 'Download CSV' }),
    ).toBeInTheDocument();
  });

  it('loads a page of the table when its tab is chosen', async () => {
    await openDialog();
    serve();

    fireEvent.click(tab('Table'));

    expect(await screen.findByRole('table')).toBeInTheDocument();
    expect(request).toHaveBeenCalledWith('/forms/form-1/responses', {
      params: { page: 0, pageSize: 20 },
    });
    expect(
      screen.getByRole('columnheader', { name: 'Your CV' }),
    ).toBeInTheDocument();
  });

  it('moves between the tabs with the arrow keys', async () => {
    await openDialog();
    serve();

    fireEvent.keyDown(tab('One by one'), { key: 'ArrowRight' });
    expect(tab('Summary')).toHaveAttribute('aria-selected', 'true');
    expect(tab('Summary')).toHaveFocus();
    expect(tab('One by one')).toHaveAttribute('tabindex', '-1');

    fireEvent.keyDown(tab('Summary'), { key: 'ArrowLeft' });
    fireEvent.keyDown(tab('One by one'), { key: 'ArrowLeft' });
    expect(tab('Table')).toHaveAttribute('aria-selected', 'true');
  });

  it('comes back to the response it was showing', async () => {
    await openDialog();
    serve();

    fireEvent.click(tab('Summary'));
    await screen.findByText('Responses per day');
    fireEvent.click(tab('One by one'));

    expect(screen.getByText('My CV.pdf')).toBeVisible();
    expect(screen.queryByText('Responses per day')).not.toBeInTheDocument();
  });
});
