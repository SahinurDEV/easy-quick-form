import { cleanup, render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';

import { AppLanguageProvider, useFormT, useT } from '@/i18n';
import { LanguageSwitcher } from './LanguageSwitcher';

// Texts of both sets: the app's own, and those shared with form pages.
function Probe() {
  const { t } = useT();
  const { t: f } = useFormT();
  return (
    <p data-testid="probe">
      {t('nav.myForms')} · {f('form.submit')}
    </p>
  );
}

const renderApp = () =>
  render(
    <AppLanguageProvider fallback={<p>loading</p>}>
      <LanguageSwitcher />
      <Probe />
    </AppLanguageProvider>,
  );

const browserAsksFor = (...languages: string[]) =>
  vi.spyOn(navigator, 'languages', 'get').mockReturnValue(languages);

const choose = async (name: string) => {
  const user = userEvent.setup();
  await user.click(
    screen.getByRole('button', { name: /change language|ভাষা বদলান/i }),
  );
  await user.click(await screen.findByRole('menuitem', { name }));
};

describe('LanguageSwitcher', () => {
  beforeEach(() => {
    localStorage.clear();
    document.documentElement.lang = 'en';
  });

  afterEach(() => {
    cleanup();
    localStorage.clear();
    vi.restoreAllMocks();
  });

  it('starts in English when the browser asks for nothing we have', async () => {
    browserAsksFor('fr-FR', 'de');
    renderApp();

    expect(await screen.findByTestId('probe')).toHaveTextContent(
      'My Forms · Submit Form',
    );
    expect(document.documentElement).toHaveAttribute('lang', 'en');
    expect(localStorage.getItem('language')).toBeNull();
  });

  it('starts in the language of the browser', async () => {
    browserAsksFor('bn-BD', 'en-US');
    renderApp();

    expect(await screen.findByTestId('probe')).toHaveTextContent(
      'আমার ফর্ম · জমা দিন',
    );
    expect(document.documentElement).toHaveAttribute('lang', 'bn');
  });

  it('switches the whole interface and remembers the choice', async () => {
    browserAsksFor('en-US');
    const { unmount } = renderApp();
    await screen.findByText('My Forms · Submit Form');

    await choose('বাংলা');

    expect(await screen.findByText('আমার ফর্ম · জমা দিন')).toBeInTheDocument();
    expect(localStorage.getItem('language')).toBe('bn');
    expect(document.documentElement).toHaveAttribute('lang', 'bn');

    // A later visit, in a browser that still asks for English.
    unmount();
    renderApp();

    expect(await screen.findByTestId('probe')).toHaveTextContent(
      'আমার ফর্ম · জমা দিন',
    );
  });

  it('goes back to English, over a browser that asks for Bangla', async () => {
    browserAsksFor('bn');
    renderApp();
    await screen.findByText('আমার ফর্ম · জমা দিন');

    await choose('English');

    expect(
      await screen.findByText('My Forms · Submit Form'),
    ).toBeInTheDocument();
    expect(localStorage.getItem('language')).toBe('en');
    expect(document.documentElement).toHaveAttribute('lang', 'en');
  });

  it('ignores a stored value that is not a language', async () => {
    localStorage.setItem('language', 'tlh');
    browserAsksFor('en');
    renderApp();

    expect(await screen.findByTestId('probe')).toHaveTextContent('My Forms');
  });
});
