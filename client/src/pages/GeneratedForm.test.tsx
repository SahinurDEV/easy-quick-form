import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import GeneratedForm from './GeneratedForm';

const axios = vi.hoisted(() => Object.assign(vi.fn(), { post: vi.fn() }));
vi.mock('../lib/axios', () => ({ default: axios }));
const toast = vi.hoisted(() => ({ error: vi.fn(), success: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));
vi.mock('../components/header/ThemeToggle', () => ({
  ThemeToggle: () => null,
}));

const fileId = 'a'.repeat(32);
const form = {
  _id: 'form-1',
  name: 'Job application',
  isActive: true,
  elements: [
    { id: 'name', type: 'single-line', label: '<p>Name</p>', required: false },
    {
      id: 'cv',
      type: 'file-upload',
      label: '<p>Your CV</p>',
      required: true,
      fileUpload: { kinds: ['pdf'], maxSizeMb: 1, maxFiles: 1 },
    },
  ],
};

const renderForm = async () => {
  axios.mockResolvedValue({ data: { data: { form } } });
  render(
    <QueryClientProvider
      client={
        new QueryClient({ defaultOptions: { queries: { retry: false } } })
      }
    >
      <MemoryRouter initialEntries={['/forms/form-1']}>
        <Routes>
          <Route path="/forms/:id" element={<GeneratedForm />} />
        </Routes>
      </MemoryRouter>
    </QueryClientProvider>,
  );
  await screen.findByText('Job application');
};

const submit = () =>
  fireEvent.click(screen.getAllByRole('button', { name: 'Submit Form' })[0]);
const chooseCv = () =>
  fireEvent.change(screen.getByTestId('file-input-cv'), {
    target: { files: [new File(['%PDF-1.7'], 'cv.pdf')] },
  });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('public form with a file upload question', () => {
  it('does not submit a required file question without a file', async () => {
    await renderForm();

    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please fill all required fields',
      ),
    );
    expect(axios.post).not.toHaveBeenCalled();
  });

  it('waits for uploads that are still running', async () => {
    axios.post.mockReturnValue(new Promise(() => {}));
    await renderForm();

    chooseCv();
    await screen.findByText('Uploading…');
    submit();

    await vi.waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith(
        'Please wait until your files are uploaded',
      ),
    );
    expect(axios.post).toHaveBeenCalledTimes(1);
  });

  it('submits the ids of the uploaded files and then clears them', async () => {
    axios.post.mockImplementation((url: string) =>
      Promise.resolve(
        url.includes('/uploads/')
          ? {
              data: {
                data: {
                  file: {
                    id: fileId,
                    name: 'cv.pdf',
                    size: 8,
                    type: 'application/pdf',
                  },
                },
              },
            }
          : { data: { status: 'success' } },
      ),
    );
    await renderForm();

    chooseCv();
    await screen.findByText('8 B');
    expect(axios.post).toHaveBeenCalledWith(
      '/forms/form-1/uploads/cv',
      expect.any(FormData),
    );
    submit();

    await vi.waitFor(() =>
      expect(axios.post).toHaveBeenCalledWith('/forms/form-1/responses', {
        response: [
          {
            elementId: 'name',
            elementType: 'single-line',
            question: '<p>Name</p>',
            answer: null,
          },
          {
            elementId: 'cv',
            elementType: 'file-upload',
            question: '<p>Your CV</p>',
            // Only the id: the server looks up everything else.
            answer: [fileId],
          },
        ],
      }),
    );
    await vi.waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith('Form submitted successfully'),
    );
    await vi.waitFor(() =>
      expect(screen.queryByText('cv.pdf')).not.toBeInTheDocument(),
    );
  });
});
