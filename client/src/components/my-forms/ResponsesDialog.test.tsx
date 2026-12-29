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
