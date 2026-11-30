import { fireEvent, render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { AuthProvider } from '../context/AuthContext';
import Register from './Register';

describe('Register accessibility', () => {
  it('associates every field with its label and announces password validation errors', async () => {
    render(
      <MemoryRouter>
        <AuthProvider>
          <Register />
        </AuthProvider>
      </MemoryRouter>
    );

    const username = screen.getByLabelText('Username');
    const email = screen.getByLabelText('Email address');
    const password = screen.getByLabelText('Password');
    const confirmation = screen.getByLabelText('Confirm Password');
    expect(username).toHaveAttribute('id');
    expect(email).toHaveAttribute('id');

    fireEvent.change(username, { target: { value: 'user' } });
    fireEvent.change(email, { target: { value: 'user@example.com' } });
    fireEvent.change(password, { target: { value: 'first-password' } });
    fireEvent.change(confirmation, { target: { value: 'different-password' } });
    fireEvent.click(screen.getByRole('button', { name: 'Create Account' }));

    const error = await screen.findByRole('alert');
    expect(error).toHaveTextContent('Passwords do not match');
    expect(password).toHaveAttribute('aria-invalid', 'true');
    expect(confirmation).toHaveAttribute('aria-invalid', 'true');
    expect(password).toHaveAttribute('aria-describedby', 'register-error');
    expect(global.fetch).not.toHaveBeenCalled();
  });
});
