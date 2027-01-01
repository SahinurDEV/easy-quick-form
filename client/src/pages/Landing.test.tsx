import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { cleanup, render, screen, waitFor } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import PersistLogin from '../components/auth/PersistLogin';
import RequireAuth from '../components/auth/RequireAuth';
import { ThemeProvider } from '../contexts/ThemeContext';
import { initialAuthState, useAuth } from '../contexts/AuthContext';
import axios from '../lib/axios';
import { AppLanguageProvider } from '../i18n';
import Landing from './Landing';

vi.mock('../lib/axios', () => ({ default: { get: vi.fn() } }));
vi.mock('../contexts/AuthContext', async importOriginal => ({
  ...(await importOriginal<typeof import('../contexts/AuthContext')>()),
  useAuth: vi.fn(),
}));

const signedInAs = (auth: Partial<typeof initialAuthState>) =>
  vi.mocked(useAuth).mockReturnValue({
    auth: { ...initialAuthState, ...auth },
    setAuth: vi.fn(),
    persist: true,
    setPersist: vi.fn(),
  });

const renderAt = (path: string) =>
  render(
    <ThemeProvider>
      <AppLanguageProvider>
        <MemoryRouter initialEntries={[path]}>
          <Routes>
            <Route path="/login" element={<p>the sign-in page</p>} />
            <Route element={<PersistLogin />}>
              <Route element={<RequireAuth />}>
                <Route path="/" element={<p>the builder</p>} />
                <Route path="/my-forms" element={<p>my forms</p>} />
              </Route>
            </Route>
          </Routes>
        </MemoryRouter>
      </AppLanguageProvider>
    </ThemeProvider>,
  );

beforeEach(() => {
  localStorage.clear();
  window.matchMedia = vi.fn().mockReturnValue({
    matches: false,
    addEventListener: vi.fn(),
    removeEventListener: vi.fn(),
  });
});
afterEach(() => {
  cleanup();
  vi.clearAllMocks();
});

describe('what "/" shows', () => {
  it('is the landing page for a new visitor, without asking the API', async () => {
    signedInAs({});
    renderAt('/');

    expect(
      await screen.findByRole('heading', { level: 1 }, { timeout: 5000 }),
    ).toHaveTextContent('Build the form. Keep the answers.');
    expect(axios.get).not.toHaveBeenCalled();
  });

  it('is the builder for someone signed in', async () => {
    signedInAs({ accessToken: 'token', email: 'owner@example.com' });
    renderAt('/');

    expect(await screen.findByText('the builder')).toBeInTheDocument();
  });

  it('restores the session of someone who signed in before', async () => {
    vi.mocked(axios.get).mockResolvedValue({ data: { accessToken: 'token' } });
    signedInAs({ email: 'owner@example.com' });
    renderAt('/');

    await waitFor(() => expect(axios.get).toHaveBeenCalledOnce());
  });

  it('leaves the other pages behind the sign-in page', async () => {
    vi.mocked(axios.get).mockRejectedValue(new Error('401'));
    signedInAs({});
    renderAt('/my-forms');

    expect(await screen.findByText('the sign-in page')).toBeInTheDocument();
  });
});

describe('Landing', () => {
  const renderLanding = () =>
    render(
      <ThemeProvider>
        <AppLanguageProvider>
          <MemoryRouter>
            <Landing />
          </MemoryRouter>
        </AppLanguageProvider>
      </ThemeProvider>,
    );

  it('adds and removes questions in the sample builder', async () => {
    const user = userEvent.setup();
    renderLanding();
    await screen.findByText('2 questions');

    await user.click(screen.getByRole('button', { name: 'Date' }));
    expect(screen.getByText('3 questions')).toBeInTheDocument();
    expect(screen.getByLabelText('When will you arrive?')).toBeInTheDocument();

    await user.click(
      screen.getByRole('button', { name: 'Remove “What is your name?”' }),
    );
    expect(screen.getByText('2 questions')).toBeInTheDocument();
  });

  it('stops adding when the sample is full', async () => {
    const user = userEvent.setup();
    renderLanding();
    const date = await screen.findByRole('button', { name: 'Date' });

    for (let i = 0; i < 4; i++) await user.click(date);

    expect(screen.getByText('6 questions')).toBeInTheDocument();
    expect(date).toBeDisabled();
  });

  it('hides the follow-up question when the answer is no', async () => {
    const user = userEvent.setup();
    renderLanding();
    const followUp = 'What is your guest’s name?';
    expect(await screen.findByLabelText(followUp)).toBeInTheDocument();

    await user.click(screen.getByRole('button', { name: 'No' }));

    expect(screen.queryByLabelText(followUp)).not.toBeInTheDocument();
  });
});
