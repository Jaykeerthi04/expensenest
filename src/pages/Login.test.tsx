import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter, Route, Routes } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import Login from './Login';
import Register from './Register';

describe('Login accessibility', () => {
  it('navigates to the registration page from the visible create-account control', () => {
    render(
      <MemoryRouter initialEntries={['/login']}>
        <AuthProvider>
          <Routes>
            <Route path="/login" element={<Login />} />
            <Route path="/register" element={<Register />} />
          </Routes>
        </AuthProvider>
      </MemoryRouter>
    );

    fireEvent.click(screen.getByRole('button', { name: 'Create an account' }));

    expect(screen.getByRole('heading', { name: 'Create your account' })).toBeInTheDocument();
  });

  it('associates labels, announces errors, and exposes loading feedback', async () => {
    let resolveLogin!: (response: Response) => void;
    const pendingLogin = new Promise<Response>(resolve => {
      resolveLogin = resolve;
    });
    vi.mocked(global.fetch).mockReturnValue(pendingLogin);

    render(
      <MemoryRouter>
        <AuthProvider>
          <Login />
        </AuthProvider>
      </MemoryRouter>
    );

    const email = screen.getByLabelText('Email address');
    const password = screen.getByLabelText('Password');
    expect(email).toHaveAttribute('id', 'login-email');
    expect(password).toHaveAttribute('id', 'login-password');
    fireEvent.change(email, { target: { value: 'user@example.com' } });
    fireEvent.change(password, { target: { value: 'wrong-password' } });
    fireEvent.submit(email.closest('form')!);

    const loadingButton = screen.getByRole('button', { name: 'Signing in...' });
    expect(loadingButton).toBeDisabled();
    expect(loadingButton).toHaveAttribute('aria-busy', 'true');

    resolveLogin(new Response(JSON.stringify({ message: 'Invalid credentials' }), {
      status: 401,
      headers: { 'Content-Type': 'application/json' }
    }));

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('Invalid credentials');
    await waitFor(() => {
      expect(email).toHaveAttribute('aria-invalid', 'true');
      expect(password).toHaveAttribute('aria-invalid', 'true');
      expect(email).toHaveAttribute('aria-describedby', 'login-error');
      expect(password).toHaveAttribute('aria-describedby', 'login-error');
    });
  });
});
