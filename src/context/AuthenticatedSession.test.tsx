import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, useLocation } from 'react-router-dom';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider, useAuth } from './AuthContext';
import { ExpenseProvider } from './ExpenseContext';

const jsonResponse = (status: number, body: unknown = { message: 'Request failed' }): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

const SessionProbe = () => {
  const { isAuthenticated, logout } = useAuth();
  const location = useLocation();

  return (
    <>
      <div data-testid="auth-status">{isAuthenticated ? 'authenticated' : 'unauthenticated'}</div>
      <div data-testid="current-path">{location.pathname}</div>
      <button onClick={logout}>Logout</button>
    </>
  );
};

const renderSession = () => render(
  <MemoryRouter initialEntries={['/dashboard']}>
    <AuthProvider>
      <ExpenseProvider>
        <SessionProbe />
      </ExpenseProvider>
    </AuthProvider>
  </MemoryRouter>
);

describe('authenticated session lifecycle', () => {
  beforeEach(() => {
    localStorage.setItem('token', 'valid-session-token');
    localStorage.setItem('user', JSON.stringify({ email: 'user@example.test' }));
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('clears persisted and in-memory session state and redirects on a protected request 401', async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce(jsonResponse(401));

    renderSession();

    await waitFor(() => {
      expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
      expect(screen.getByTestId('current-path')).toHaveTextContent('/login');
    });

    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });

  it.each([403, 404, 429, 500])(
    'preserves authentication when a protected request returns %s',
    async status => {
      vi.mocked(global.fetch).mockResolvedValueOnce(jsonResponse(status));

      renderSession();

      await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'));
      expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard');
      expect(localStorage.getItem('token')).toBe('valid-session-token');
      expect(localStorage.getItem('user')).not.toBeNull();
    }
  );

  it('preserves authentication on a network failure', async () => {
    vi.mocked(global.fetch).mockRejectedValueOnce(new Error('Network unavailable'));

    renderSession();

    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'));
    expect(screen.getByTestId('current-path')).toHaveTextContent('/dashboard');
    expect(localStorage.getItem('token')).toBe('valid-session-token');
    expect(localStorage.getItem('user')).not.toBeNull();
  });

  it('clears both persisted credentials and in-memory state on explicit logout', async () => {
    vi.mocked(global.fetch).mockResolvedValueOnce(jsonResponse(200, []));

    renderSession();

    await waitFor(() => expect(screen.getByTestId('auth-status')).toHaveTextContent('authenticated'));
    fireEvent.click(screen.getByRole('button', { name: 'Logout' }));

    expect(screen.getByTestId('auth-status')).toHaveTextContent('unauthenticated');
    expect(localStorage.getItem('token')).toBeNull();
    expect(localStorage.getItem('user')).toBeNull();
  });
});
