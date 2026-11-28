import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import Login from './Login';
import Register from './Register';

const appSensitiveValues = [
  'private.user@example.test',
  'private-password-123',
  'private.jwt.token'
];

const credentials = {
  email: appSensitiveValues[0],
  password: appSensitiveValues[1],
  token: appSensitiveValues[2]
};

describe('authentication logging', () => {
  afterEach(() => {
    vi.restoreAllMocks();
  });

  it('does not log login credentials, response data, or JWTs', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(global.fetch).mockResolvedValue(new Response(JSON.stringify({
      token: credentials.token,
      user: { id: 'user-id', username: 'Private User', email: credentials.email }
    }), { status: 200, headers: { 'Content-Type': 'application/json' } }));

    render(
      <MemoryRouter>
        <AuthProvider>
          <Login />
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: credentials.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: credentials.password } });
    fireEvent.click(screen.getByRole('button', { name: 'Sign in' }));

    await waitFor(() => expect(localStorage.getItem('token')).toBe(credentials.token));

    const capturedLogs = JSON.stringify([...logSpy.mock.calls, ...errorSpy.mock.calls]);
    for (const value of appSensitiveValues) {
      expect(capturedLogs).not.toContain(value);
    }
  });

  it('does not log registration credentials, response data, or JWTs', async () => {
    const logSpy = vi.spyOn(console, 'log').mockImplementation(() => {});
    const errorSpy = vi.spyOn(console, 'error').mockImplementation(() => {});
    vi.mocked(global.fetch).mockResolvedValue(new Response(JSON.stringify({
      token: credentials.token,
      user: { id: 'user-id', username: 'Private User', email: credentials.email }
    }), { status: 201, headers: { 'Content-Type': 'application/json' } }));

    render(
      <MemoryRouter>
        <AuthProvider>
          <Register />
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.change(screen.getByLabelText('Username'), { target: { value: 'Private User' } });
    fireEvent.change(screen.getByLabelText('Email address'), { target: { value: credentials.email } });
    fireEvent.change(screen.getByLabelText('Password'), { target: { value: credentials.password } });
    fireEvent.change(screen.getByLabelText('Confirm Password'), { target: { value: credentials.password } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    await waitFor(() => expect(localStorage.getItem('token')).toBe(credentials.token));

    const capturedLogs = JSON.stringify([...logSpy.mock.calls, ...errorSpy.mock.calls]);
    for (const value of appSensitiveValues) {
      expect(capturedLogs).not.toContain(value);
    }
  });
});
