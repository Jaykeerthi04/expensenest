import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { MemoryRouter } from 'react-router-dom';
import { describe, expect, it, vi } from 'vitest';
import { ExpenseProvider, useExpenses } from '../context/ExpenseContext';
import Settings from './Settings';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

const existingExpense = {
  _id: 'existing-expense',
  amount: 40,
  category: 'Food',
  date: '2024-09-10T00:00:00.000Z',
  notes: 'Keep existing'
};

const importedExpense = {
  amount: 12.5,
  category: 'Travel',
  date: '2024-09-14',
  notes: 'Imported trip'
};

const ExpenseList = () => {
  const { expenses } = useExpenses();
  return (
    <ul aria-label="Current expenses">
      {expenses.map(expense => (
        <li key={expense.id}>{expense.notes}</li>
      ))}
    </ul>
  );
};

const renderSettings = (postExpense?: (expense: typeof importedExpense) => Promise<Response>, initialExpenses = [existingExpense]) => {
  vi.mocked(global.fetch).mockImplementation(async (_input, init) => {
    if (init?.method === 'POST') {
      const expense = JSON.parse(String(init.body)) as typeof importedExpense;
      return postExpense
        ? postExpense(expense)
        : jsonResponse({ _id: `new-${expense.notes}`, ...expense }, 201);
    }
    return jsonResponse(initialExpenses);
  });

  render(
    <MemoryRouter>
      <ExpenseProvider>
        <Settings />
        <ExpenseList />
      </ExpenseProvider>
    </MemoryRouter>
  );
};

const selectJsonFile = (content: string) => {
  const file = new File([content], 'expenses.json', { type: 'application/json' });
  Object.defineProperty(file, 'text', { value: () => Promise.resolve(content) });
  const input = screen.getByLabelText('Import expense JSON file');
  fireEvent.change(input, { target: { files: [file] } });
  return input as HTMLInputElement;
};

describe('Settings', () => {
  it('imports valid JSON expenses through the context and preserves existing expenses', async () => {
    localStorage.setItem('token', 'test-token');
    renderSettings();

    const input = selectJsonFile(JSON.stringify([importedExpense]));

    expect(await screen.findByText('Imported 1 expense successfully.')).toBeInTheDocument();
    expect(screen.getByText('Keep existing')).toBeInTheDocument();
    expect(screen.getByText('Imported trip')).toBeInTheDocument();
    expect(input.value).toBe('');
    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/expenses',
      expect.objectContaining({
        method: 'POST',
        body: JSON.stringify(importedExpense)
      })
    );
  });

  it('shows a clear error for malformed JSON and resets the file input', async () => {
    localStorage.setItem('token', 'test-token');
    renderSettings();

    const input = selectJsonFile('[invalid');

    expect(await screen.findByRole('alert')).toHaveTextContent('The selected file is not valid JSON.');
    expect(input.value).toBe('');
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('rejects invalid expense fields before importing any records', async () => {
    localStorage.setItem('token', 'test-token');
    renderSettings();

    const input = selectJsonFile(JSON.stringify([{ ...importedExpense, amount: -1 }]));

    expect(await screen.findByRole('alert')).toHaveTextContent('Expense 1 must have an amount greater than zero.');
    expect(input.value).toBe('');
    expect(global.fetch).toHaveBeenCalledTimes(1);
    expect(screen.getByText('Keep existing')).toBeInTheDocument();
  });

  it('reports partial API failures and keeps successfully imported expenses', async () => {
    localStorage.setItem('token', 'test-token');
    renderSettings(expense => expense.notes === 'Rejected'
      ? Promise.resolve(jsonResponse({ message: 'Import rejected' }, 500))
      : Promise.resolve(jsonResponse({ _id: 'imported-success', ...expense }, 201)));

    selectJsonFile(JSON.stringify([
      importedExpense,
      { ...importedExpense, notes: 'Rejected' }
    ]));

    expect(await screen.findByText('Imported 1 of 2 expenses. 1 could not be imported.')).toBeInTheDocument();
    expect(screen.getByText('Keep existing')).toBeInTheDocument();
    expect(screen.getByText('Imported trip')).toBeInTheDocument();
    expect(screen.queryByText('Rejected')).not.toBeInTheDocument();
  });

  it('prevents a second import while the first API request is pending', async () => {
    localStorage.setItem('token', 'test-token');
    let finishRequest!: (response: Response) => void;
    renderSettings(() => new Promise(resolve => {
      finishRequest = resolve;
    }));

    const input = selectJsonFile(JSON.stringify([importedExpense]));
    await waitFor(() => expect(input).toBeDisabled());
    fireEvent.change(input, { target: { files: [new File(['[]'], 'again.json')] } });

    expect(global.fetch).toHaveBeenCalledTimes(2);
    finishRequest(jsonResponse({ _id: 'imported-pending', ...importedExpense }, 201));
    expect(await screen.findByText('Imported 1 expense successfully.')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });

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
