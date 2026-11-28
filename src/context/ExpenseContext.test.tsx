import { describe, it, expect, beforeEach, vi, afterEach } from 'vitest';
import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { ExpenseProvider, useExpenses } from '../context/ExpenseContext';
import ExpenseForm from '../components/ExpenseForm';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

// Mock the config
vi.mock('../config', () => ({
  default: {
    API_URL: 'http://localhost:5000'
  }
}));

// Component to test the hook
const TestComponent = () => {
  const { expenses, budgets, addExpense, deleteExpense, clearExpenses, isLoading, isClearing } = useExpenses();
  return (
    <div>
      <div data-testid="loading">{isLoading ? 'loading' : 'loaded'}</div>
      <div data-testid="expense-count">{expenses.length}</div>
      {budgets.map(budget => (
        <div key={budget.category} data-testid={`budget-${budget.category}`}>
          {budget.spent}:{budget.limit}
        </div>
      ))}
      {expenses.map(exp => (
        <div key={exp.id} data-testid={`expense-${exp.id}`}>
          {exp.amount} - {exp.category}
          <button onClick={() => deleteExpense(exp.id)}>Delete</button>
        </div>
      ))}
      <button
        onClick={() => {
          addExpense({
            amount: 100,
            category: 'Food',
            date: '2024-09-14',
            notes: 'Test'
          });
        }}
      >
        Add Expense
      </button>
      <button
        onClick={() => {
          addExpense({
            amount: -50,
            category: 'Food',
            date: '2024-09-14',
            notes: 'Invalid'
          });
        }}
      >
        Add Invalid Expense
      </button>
      <button onClick={() => clearExpenses()} disabled={isClearing}>
        {isClearing ? 'Clearing' : 'Clear Expenses'}
      </button>
    </div>
  );
};

describe('ExpenseContext', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.clearAllMocks();
  });

  afterEach(() => {
    vi.clearAllMocks();
  });

  it('should fetch expenses on mount and populate the list', async () => {
    const mockExpenses = [
      {
        _id: '1',
        amount: 100,
        category: 'Food',
        date: '2024-09-14',
        notes: 'Lunch'
      }
    ];

    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch).mockResolvedValueOnce(jsonResponse(mockExpenses));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    // Initially loading
    expect(screen.getByTestId('loading')).toHaveTextContent('loading');

    // Wait for expenses to be fetched
    await waitFor(() => {
      expect(screen.getByTestId('expense-count')).toHaveTextContent('1');
    });
    expect(screen.getByTestId('expense-1')).toHaveTextContent('100 - Food');

    expect(screen.getByTestId('loading')).toHaveTextContent('loaded');
    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/expenses',
      expect.objectContaining({
        headers: expect.objectContaining({
          'Authorization': 'Bearer test-token'
        })
      })
    );
  });

  it('should handle no token on mount', async () => {
    localStorage.removeItem('token');

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('loaded');
    });

    expect(screen.getByTestId('expense-count')).toHaveTextContent('0');
    expect(global.fetch).not.toHaveBeenCalled();
  });

  it('should add an expense and update the list', async () => {
    const newExpense = {
      _id: 'new-123',
      amount: 100,
      category: 'Food',
      date: '2024-09-14',
      notes: 'Test'
    };

    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse(newExpense, 201));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('loaded');
    });

    const addButton = screen.getByText('Add Expense');
    addButton.click();

    await waitFor(() => {
      expect(screen.getByTestId('expense-count')).toHaveTextContent('1');
    });

    expect(screen.getByTestId('expense-new-123')).toHaveTextContent('100 - Food');
  });

  it('shows expense creation success only after the backend succeeds', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse({
        _id: 'created-1',
        amount: 100,
        category: 'Food',
        date: '2024-09-14',
        notes: 'Test'
      }, 201));

    render(
      <ExpenseProvider>
        <ExpenseForm />
      </ExpenseProvider>
    );
    await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));

    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '100' } });
    fireEvent.change(screen.getByPlaceholderText('Add notes about this expense'), { target: { value: 'Test' } });
    fireEvent.click(screen.getByRole('button', { name: 'Add Expense' }));

    expect(await screen.findByText('Expense added successfully!')).toBeInTheDocument();
  });

  it('does not add an expense or show success when creation is rejected', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse([]))
      .mockResolvedValueOnce(jsonResponse({ message: 'Expense was rejected' }, 400));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('loaded'));
    screen.getByText('Add Expense').click();

    expect(await screen.findByText('Expense was rejected')).toBeInTheDocument();
    expect(screen.getByTestId('expense-count')).toHaveTextContent('0');
    expect(screen.queryByTestId('expense-new-123')).not.toBeInTheDocument();
  });

  it('does not add an expense or show success when creation has a network error', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse([]))
      .mockRejectedValueOnce(new Error('Network unavailable'));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );
    await waitFor(() => expect(screen.getByTestId('loading')).toHaveTextContent('loaded'));
    screen.getByText('Add Expense').click();

    expect(await screen.findByText('Network unavailable')).toBeInTheDocument();
    expect(screen.getByTestId('expense-count')).toHaveTextContent('0');
  });

  it('should reject adding expense with negative amount before API call', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch).mockResolvedValueOnce(jsonResponse([]));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('loaded');
    });

    const invalidButton = screen.getByText('Add Invalid Expense');
    invalidButton.click();

    // Wait a bit to see if anything happens
    await new Promise(resolve => setTimeout(resolve, 100));

    // Should still have 0 expenses (validation failed before API call)
    expect(screen.getByTestId('expense-count')).toHaveTextContent('0');

    // Should have been called only once (for initial fetch)
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('should delete an expense', async () => {
    const mockExpenses = [
      {
        _id: '1',
        amount: 100,
        category: 'Food',
        date: '2024-09-14',
        notes: 'Lunch'
      }
    ];

    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse(mockExpenses))
      .mockResolvedValueOnce(jsonResponse({ message: 'Deleted' }));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('expense-count')).toHaveTextContent('1');
    });

    const deleteButton = screen.getByText('Delete');
    deleteButton.click();

    await waitFor(() => {
      expect(screen.getByTestId('expense-count')).toHaveTextContent('0');
    });

    expect(global.fetch).toHaveBeenCalledWith(
      'http://localhost:5000/api/expenses/1',
      expect.objectContaining({
        method: 'DELETE'
      })
    );
  });

  it('clears all expenses when every delete request succeeds', async () => {
    const mockExpenses = [
      { _id: '1', amount: 100, category: 'Food', date: '2024-09-14', notes: 'Lunch' },
      { _id: '2', amount: 50, category: 'Travel', date: '2024-09-15', notes: 'Bus' }
    ];
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse(mockExpenses))
      .mockResolvedValueOnce(jsonResponse({ message: 'Deleted' }))
      .mockResolvedValueOnce(jsonResponse({ message: 'Deleted' }));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );
    await waitFor(() => expect(screen.getByTestId('expense-count')).toHaveTextContent('2'));
    screen.getByText('Clear Expenses').click();

    await waitFor(() => expect(screen.getByTestId('expense-count')).toHaveTextContent('0'));
    expect(await screen.findByText('All expenses and budget settings were cleared successfully')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('keeps failed deletions visible when one deletion receives a non-2xx response', async () => {
    const mockExpenses = [
      { _id: '1', amount: 100, category: 'Food', date: '2024-09-14', notes: 'Lunch' },
      { _id: '2', amount: 50, category: 'Travel', date: '2024-09-15', notes: 'Bus' }
    ];
    localStorage.setItem('token', 'test-token');
    localStorage.setItem('budgets', JSON.stringify([
      { category: 'Food', limit: 900, spent: 0 },
      { category: 'Travel', limit: 500, spent: 0 }
    ]));
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse(mockExpenses))
      .mockResolvedValueOnce(jsonResponse({ message: 'Deleted' }))
      .mockResolvedValueOnce(jsonResponse({ message: 'Delete failed' }, 500));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );
    await waitFor(() => expect(screen.getByTestId('expense-count')).toHaveTextContent('2'));
    screen.getByText('Clear Expenses').click();

    await waitFor(() => expect(screen.getByTestId('expense-count')).toHaveTextContent('1'));
    expect(screen.getByTestId('expense-2')).toBeInTheDocument();
    expect(screen.queryByTestId('expense-1')).not.toBeInTheDocument();
    expect(screen.getByTestId('budget-Food')).toHaveTextContent('0:900');
    expect(screen.getByTestId('budget-Travel')).toHaveTextContent('50:500');
    expect(await screen.findByText(/Could not delete 1 expense/)).toBeInTheDocument();
  });

  it('keeps the expense visible when a delete request has a network error', async () => {
    const mockExpenses = [
      { _id: '1', amount: 100, category: 'Food', date: '2024-09-14', notes: 'Lunch' },
      { _id: '2', amount: 50, category: 'Travel', date: '2024-09-15', notes: 'Bus' }
    ];
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockResolvedValueOnce(jsonResponse(mockExpenses))
      .mockResolvedValueOnce(jsonResponse({ message: 'Deleted' }))
      .mockRejectedValueOnce(new Error('Network unavailable'));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );
    await waitFor(() => expect(screen.getByTestId('expense-count')).toHaveTextContent('2'));
    screen.getByText('Clear Expenses').click();

    await waitFor(() => expect(screen.getByTestId('expense-count')).toHaveTextContent('1'));
    expect(screen.getByTestId('expense-2')).toBeInTheDocument();
    expect(await screen.findByText(/Could not delete 1 expense/)).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(3);
  });

  it('should handle API error on fetch without corrupting state', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch).mockResolvedValueOnce(jsonResponse({ message: 'Server error' }, 500));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('loaded');
    });

    // Should have empty list when fetch fails
    expect(screen.getByTestId('expense-count')).toHaveTextContent('0');
  });

  it('should handle network error on fetch', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch).mockRejectedValueOnce(new Error('Network error'));

    render(
      <ExpenseProvider>
        <TestComponent />
      </ExpenseProvider>
    );

    await waitFor(() => {
      expect(screen.getByTestId('loading')).toHaveTextContent('loaded');
    });

    // Should have empty list on network error
    expect(screen.getByTestId('expense-count')).toHaveTextContent('0');
  });
});
