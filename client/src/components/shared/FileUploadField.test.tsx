import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { Controller, FormProvider, useForm } from 'react-hook-form';
import type { FormElementsType } from '@form-builder/validation/types';

import FileUploadField from './FileUploadField';

const post = vi.hoisted(() => vi.fn());
vi.mock('../../lib/axios', () => ({ default: { post } }));
const toastError = vi.hoisted(() => vi.fn());
vi.mock('react-hot-toast', () => ({ default: { error: toastError } }));

const element: FormElementsType = {
  id: 'el-1',
  label: 'CV',
  type: 'file-upload',
  required: true,
  fileUpload: { kinds: ['images', 'pdf'], maxSizeMb: 1, maxFiles: 2 },
};

const stored = (name: string, id = 'a'.repeat(32)) => ({
  data: {
    data: { file: { id, name, size: 3, type: 'application/pdf' } },
  },
});

const changes = vi.fn();

// A real react-hook-form field, as on the public form page.
function Field({ inForm = true }: { inForm?: boolean }) {
  const form = useForm({ defaultValues: { 'el-1': [] as unknown[] } });
  if (!inForm) return <FileUploadField formElement={element} />;
  return (
    <FormProvider {...form}>
      <Controller
        control={form.control}
        name="el-1"
        render={({ field }) => (
          <FileUploadField
            formElement={element}
            field={{
              ...field,
              onChange: (next: unknown) => {
                changes(next);
                field.onChange(next);
              },
            }}
          />
        )}
      />
      <button type="button" onClick={() => form.reset()}>
        Clear Form
      </button>
    </FormProvider>
  );
}

const renderField = (inForm = true) =>
  render(
    <MemoryRouter initialEntries={['/forms/form-1']}>
      <Routes>
        <Route path="/forms/:id" element={<Field inForm={inForm} />} />
      </Routes>
    </MemoryRouter>,
  );

const input = () => screen.getByTestId('file-input-el-1') as HTMLInputElement;
const choose = (...files: File[]) =>
  fireEvent.change(input(), { target: { files } });
const file = (name: string, type = '', size = 3) =>
  new File(['x'.repeat(size)], name, { type });

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('FileUploadField', () => {
  it('describes what can be uploaded and filters the file picker', () => {
    renderField();

    expect(
      screen.getByText(
        'JPG, PNG, GIF, WebP, PDF · up to 1 MB each · at most 2 files',
      ),
    ).toBeInTheDocument();
    expect(input()).toHaveAttribute(
      'accept',
      '.jpg,.jpeg,.png,.gif,.webp,.pdf',
    );
    expect(input().multiple).toBe(true);
  });

  it('uploads a chosen file to the element of the form', async () => {
    post.mockResolvedValue(stored('cv.pdf'));
    renderField();

    choose(file('cv.pdf'));

    expect(post).toHaveBeenCalledTimes(1);
    const [url, body] = post.mock.calls[0] as [string, FormData];
    expect(url).toBe('/forms/form-1/uploads/el-1');
    const sent = body.get('file') as File;
    expect(sent.name).toBe('cv.pdf');
    expect(sent.type).toBe('application/pdf');

    // While it is on its way the field holds a placeholder without an id.
    expect(changes.mock.calls[0][0]).toEqual([
      { key: expect.any(String), name: 'cv.pdf', size: 3, uploading: true },
    ]);
    expect(await screen.findByText('3 B')).toBeInTheDocument();
    expect(changes).toHaveBeenLastCalledWith([
      { id: 'a'.repeat(32), name: 'cv.pdf', size: 3, type: 'application/pdf' },
    ]);
  });

  it('does not send files that are not allowed', () => {
    renderField();

    choose(file('page.html', 'text/html'));
    choose(file('logo.svg', 'image/svg+xml'));
    choose(file('setup.exe'));
    choose(file('cv.docx'));
    choose(file('big.pdf', 'application/pdf', 1024 * 1024 + 1));

    expect(post).not.toHaveBeenCalled();
    expect(changes).not.toHaveBeenCalled();
    expect(toastError).toHaveBeenCalledTimes(5);
    expect(toastError).toHaveBeenLastCalledWith(
      '"big.pdf" is larger than 1 MB',
    );
  });

  it('stops at the maximum number of files', async () => {
    post
      .mockResolvedValueOnce(stored('a.pdf', 'a'.repeat(32)))
      .mockResolvedValueOnce(stored('b.pdf', 'b'.repeat(32)));
    renderField();

    choose(file('a.pdf'), file('b.pdf'), file('c.pdf'));

    expect(post).toHaveBeenCalledTimes(2);
    expect(toastError).toHaveBeenCalledWith(
      'You can attach at most 2 files here',
    );
    await vi.waitFor(() =>
      expect(screen.queryByText('Uploading…')).not.toBeInTheDocument(),
    );
    expect(screen.getByText('a.pdf')).toBeInTheDocument();
    expect(screen.getByText('b.pdf')).toBeInTheDocument();
    expect(screen.queryByText('c.pdf')).not.toBeInTheDocument();
    await vi.waitFor(() =>
      expect(
        screen.getByRole('button', { name: 'Choose files' }),
      ).toBeDisabled(),
    );
  });

  it('keeps every file when uploads finish in a different order', async () => {
    let finishFirst: (value: unknown) => void = () => {};
    post
      .mockReturnValueOnce(new Promise(resolve => (finishFirst = resolve)))
      .mockResolvedValueOnce(stored('b.pdf', 'b'.repeat(32)));
    renderField();

    choose(file('a.pdf'), file('b.pdf'));
    await vi.waitFor(() =>
      expect(changes).toHaveBeenLastCalledWith([
        expect.objectContaining({ name: 'a.pdf', uploading: true }),
        expect.objectContaining({ id: 'b'.repeat(32) }),
      ]),
    );

    finishFirst(stored('a.pdf', 'a'.repeat(32)));
    await vi.waitFor(() =>
      expect(changes).toHaveBeenLastCalledWith([
        expect.objectContaining({ id: 'a'.repeat(32) }),
        expect.objectContaining({ id: 'b'.repeat(32) }),
      ]),
    );
    expect(screen.queryByText('Uploading…')).not.toBeInTheDocument();
  });

  it('forgets an upload that finishes after the form was cleared', async () => {
    let finish: (value: unknown) => void = () => {};
    post.mockReturnValueOnce(new Promise(resolve => (finish = resolve)));
    renderField();

    choose(file('a.pdf'));
    expect(await screen.findByText('Uploading…')).toBeInTheDocument();
    fireEvent.click(screen.getByRole('button', { name: 'Clear Form' }));
    finish(stored('a.pdf'));

    await vi.waitFor(() => expect(changes).toHaveBeenLastCalledWith([]));
    expect(screen.queryByText('a.pdf')).not.toBeInTheDocument();
  });

  it('removes a file from the answer', async () => {
    post.mockResolvedValue(stored('cv.pdf'));
    renderField();
    choose(file('cv.pdf'));
    await screen.findByText('3 B');

    fireEvent.click(screen.getByRole('button', { name: 'Remove cv.pdf' }));

    expect(changes).toHaveBeenLastCalledWith([]);
    expect(screen.queryByText('cv.pdf')).not.toBeInTheDocument();
  });

  it('shows why the server refused a file and drops it', async () => {
    post.mockRejectedValue({
      isAxiosError: true,
      response: {
        status: 415,
        data: {
          message: 'The file content does not match its type',
          code: 'UPLOAD_TYPE_NOT_ALLOWED',
        },
      },
    });
    renderField();

    choose(file('fake.pdf'));

    await vi.waitFor(() =>
      expect(toastError).toHaveBeenCalledWith(
        'Could not upload "fake.pdf". This type of file is not allowed here.',
      ),
    );
    expect(changes).toHaveBeenLastCalledWith([]);
    expect(screen.queryByText('fake.pdf')).not.toBeInTheDocument();
  });

  it('is switched off in the builder preview', () => {
    renderField(false);

    expect(screen.getByRole('button', { name: 'Choose files' })).toBeDisabled();
    expect(input()).toBeDisabled();
  });
});
