import { render, screen } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it } from 'vitest';
import { ExpenseProvider } from '../context/ExpenseContext';
import Settings from './Settings';

describe('Settings', () => {
  it('does not present nonfunctional placeholder account settings', () => {
    render(
      <MemoryRouter>
        <ExpenseProvider>
          <Settings />
        </ExpenseProvider>
      </MemoryRouter>
    );

    expect(screen.getByRole('heading', { name: 'Budget Settings' })).toBeInTheDocument();
    expect(screen.queryByText('Account Settings')).not.toBeInTheDocument();
    expect(screen.queryByRole('button', { name: 'Save Account Settings' })).not.toBeInTheDocument();
    expect(screen.queryByDisplayValue('user@example.com')).not.toBeInTheDocument();
  });
});
