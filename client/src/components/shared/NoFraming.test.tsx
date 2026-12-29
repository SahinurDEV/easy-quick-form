import { cleanup, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MemoryRouter, Route, Routes } from 'react-router-dom';

import NoFraming from './NoFraming';

const embed = vi.hoisted(() => ({ isFramedByAnotherSite: vi.fn() }));
vi.mock('../../utils/embed', () => embed);

const renderPage = () =>
  render(
    <MemoryRouter initialEntries={['/login']}>
      <Routes>
        <Route element={<NoFraming />}>
          <Route path="/login" element={<p>Sign in</p>} />
        </Route>
      </Routes>
    </MemoryRouter>,
  );

afterEach(cleanup);

describe('NoFraming', () => {
  it('shows the page when it is not framed by another site', () => {
    embed.isFramedByAnotherSite.mockReturnValue(false);
    renderPage();

    expect(screen.getByText('Sign in')).toBeInTheDocument();
  });

  it('refuses to show the page inside another site', () => {
    embed.isFramedByAnotherSite.mockReturnValue(true);
    renderPage();

    expect(screen.queryByText('Sign in')).not.toBeInTheDocument();
    expect(
      screen.getByText('This page cannot be shown inside another site.'),
    ).toBeInTheDocument();
    expect(
      screen.getByRole('link', { name: 'Open Easy Quick Form in a new tab' }),
    ).toHaveAttribute('target', '_blank');
  });
});
