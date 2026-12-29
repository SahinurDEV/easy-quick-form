import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { QueryClient, QueryClientProvider } from '@tanstack/react-query';

import FileUploadSettings from './FileUploadSettings';
import { useFormPlaygroundStore } from '../../stores/formPlaygroundStore';

const get = vi.hoisted(() => vi.fn());
vi.mock('../../lib/axios', () => ({ default: get }));

const store = () => useFormPlaygroundStore.getState();
const element = () => store().formElements[0];

function Settings() {
  const formElement = useFormPlaygroundStore(state => state.formElements[0]);
  return <FileUploadSettings formElement={formElement} />;
}

const renderSettings = () =>
  render(
    <QueryClientProvider client={new QueryClient()}>
      <Settings />
    </QueryClientProvider>,
  );

beforeEach(() => {
  get.mockResolvedValue({ data: { data: { maxFileSizeMb: 2 } } });
  store().removeAllFormElements();
  store().addFormElement('File Upload', 'file-upload');
});

afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('File Upload element in the builder', () => {
  it('starts with safe defaults', () => {
    expect(element()).toMatchObject({
      type: 'file-upload',
      label: 'File Upload',
      required: false,
      fileUpload: { kinds: ['images', 'pdf'], maxSizeMb: 5, maxFiles: 1 },
    });
    // Other elements get no upload settings.
    store().addFormElement('Single Line', 'single-line');
    expect(store().formElements[1].fileUpload).toBeUndefined();
  });

  it('switches the allowed kinds, from a fixed list', () => {
    renderSettings();
    expect(screen.getAllByRole('checkbox')).toHaveLength(3);
    expect(screen.getByLabelText(/Images/)).toBeChecked();
    expect(screen.getByLabelText(/Documents/)).not.toBeChecked();

    fireEvent.click(screen.getByLabelText(/Documents/));
    expect(element().fileUpload?.kinds).toEqual(['images', 'pdf', 'documents']);

    fireEvent.click(screen.getByLabelText(/Images/));
    expect(element().fileUpload?.kinds).toEqual(['pdf', 'documents']);
  });

  it('keeps at least one kind allowed', () => {
    store().updateFileUpload(element().id, { kinds: ['pdf'] });
    renderSettings();

    expect(screen.getByLabelText('PDF')).toBeDisabled();
    fireEvent.click(screen.getByLabelText('PDF'));
    expect(element().fileUpload?.kinds).toEqual(['pdf']);
  });

  it('shows the size capped at the limit of the server', async () => {
    renderSettings();

    expect(get).toHaveBeenCalledWith('/forms/upload-config');
    // The default is 5 MB, this server allows 2.
    await vi.waitFor(() =>
      expect(
        screen.getByRole('combobox', { name: 'Max size per file' }),
      ).toHaveTextContent('2 MB'),
    );
    expect(
      screen.getByRole('combobox', { name: 'Max number of files' }),
    ).toHaveTextContent('1');
    // ... and the element itself follows, so the preview shows the same.
    expect(element().fileUpload?.maxSizeMb).toBe(2);
  });

  it('updates size and number of files through the store', () => {
    const { id } = element();
    store().updateFileUpload(id, { maxSizeMb: 2 });
    store().updateFileUpload(id, { maxFiles: 4 });
    expect(element().fileUpload).toEqual({
      kinds: ['images', 'pdf'],
      maxSizeMb: 2,
      maxFiles: 4,
    });

    // Only file upload elements have these settings.
    store().addFormElement('Single Line', 'single-line');
    store().updateFileUpload(store().formElements[1].id, { maxFiles: 4 });
    expect(store().formElements[1].fileUpload).toBeUndefined();
  });
});
