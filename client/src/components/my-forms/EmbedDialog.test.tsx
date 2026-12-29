import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, describe, expect, it, vi } from 'vitest';

import EmbedDialog from './EmbedDialog';
import { embedSnippet } from '../../utils/embed';

const toast = vi.hoisted(() => ({ success: vi.fn(), error: vi.fn() }));
vi.mock('react-hot-toast', () => ({ default: toast }));

const FORM_ID = '65f1c0ffee65f1c0ffee65f1';
const closeHandler = vi.fn();

const openDialog = async () => {
  const user = userEvent.setup();
  const writeText = vi
    .spyOn(navigator.clipboard, 'writeText')
    .mockResolvedValue();
  render(
    <EmbedDialog formId={FORM_ID} closeHandler={closeHandler}>
      <button type="button">Embed</button>
    </EmbedDialog>,
  );
  await user.click(screen.getByRole('button', { name: 'Embed' }));
  await screen.findByRole('dialog');
  return { user, writeText };
};

afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
  vi.clearAllMocks();
});

describe('EmbedDialog', () => {
  it('shows the embed code and the direct link of the form', async () => {
    await openDialog();

    const code = screen.getByLabelText('Embed code') as HTMLTextAreaElement;
    expect(code).toHaveAttribute('readonly');
    expect(code.value).toBe(embedSnippet(window.location.origin, FORM_ID));
    expect(code.value).toContain(
      `src="${window.location.origin}/forms/${FORM_ID}?embed=1"`,
    );
    expect(screen.getByLabelText('Direct link')).toHaveValue(
      `${window.location.origin}/forms/${FORM_ID}`,
    );
  });

  it('copies the code', async () => {
    const { user, writeText } = await openDialog();

    await user.click(screen.getByRole('button', { name: 'Copy code' }));

    expect(writeText).toHaveBeenCalledWith(
      embedSnippet(window.location.origin, FORM_ID),
    );
    await waitFor(() =>
      expect(toast.success).toHaveBeenCalledWith(
        'Embed code copied to clipboard',
      ),
    );
  });

  it('copies the link, and says so when the browser refuses', async () => {
    const { user, writeText } = await openDialog();

    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    expect(writeText).toHaveBeenCalledWith(
      `${window.location.origin}/forms/${FORM_ID}`,
    );

    writeText.mockRejectedValue(new Error('denied'));
    await user.click(screen.getByRole('button', { name: 'Copy link' }));
    await waitFor(() =>
      expect(toast.error).toHaveBeenCalledWith('Error copying the form link'),
    );
  });

  it('tells the menu when it closes', async () => {
    const { user } = await openDialog();

    await user.keyboard('{Escape}');

    await waitFor(() => expect(closeHandler).toHaveBeenCalled());
  });
});
