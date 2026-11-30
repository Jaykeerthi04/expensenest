import { fireEvent, render, screen, waitFor } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpenseProvider } from '../context/ExpenseContext';
import { Expense } from '../types';
import ExpenseForm from './ExpenseForm';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

const existingExpense: Expense = {
  id: 'expense-edit-1',
  amount: 125,
  category: 'Food',
  date: '2024-09-14',
  notes: 'Lunch'
};

const existingApiExpense = {
  _id: existingExpense.id,
  amount: existingExpense.amount,
  category: existingExpense.category,
  date: `${existingExpense.date}T00:00:00.000Z`,
  notes: existingExpense.notes
};

const renderEditForm = async (
  onCancel = vi.fn(),
  onSuccess = vi.fn(),
  updateResponse: Promise<Response> | Response = jsonResponse({
    ...existingApiExpense,
    amount: 150,
    category: 'Travel',
    date: '2024-09-16T00:00:00.000Z',
    notes: 'Taxi'
  })
) => {
  localStorage.setItem('token', 'test-token');
  vi.mocked(global.fetch)
    .mockResolvedValueOnce(jsonResponse([existingApiExpense]))
    .mockImplementationOnce(() => Promise.resolve(updateResponse));

  const view = render(
    <ExpenseProvider>
      <ExpenseForm expense={existingExpense} onCancel={onCancel} onSuccess={onSuccess} />
    </ExpenseProvider>
  );
  await waitFor(() => expect(global.fetch).toHaveBeenCalledTimes(1));
  return { ...view, onCancel, onSuccess };
};

describe('ExpenseForm edit mode', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  it('populates all edit fields from the selected expense', async () => {
    await renderEditForm();

    expect(screen.getByLabelText('Amount')).toBeInTheDocument();
    expect(screen.getByLabelText('Category')).toBeInTheDocument();
    expect(screen.getByLabelText('Date')).toBeInTheDocument();
    expect(screen.getByLabelText('Notes (Optional)')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('0.00')).toHaveValue(125);
    expect(screen.getByRole('combobox')).toHaveValue('Food');
    expect(screen.getByDisplayValue('2024-09-14')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('Add notes about this expense')).toHaveValue('Lunch');
    expect(screen.getByRole('button', { name: 'Save Changes' })).toBeInTheDocument();
  });

  it('submits the edited expense and calls onSuccess after confirmation', async () => {
    const { onSuccess } = await renderEditForm();
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '150' } });
    fireEvent.change(screen.getByRole('combobox'), { target: { value: 'Travel' } });
    fireEvent.change(screen.getByDisplayValue('2024-09-14'), { target: { value: '2024-09-16' } });
    fireEvent.change(screen.getByPlaceholderText('Add notes about this expense'), { target: { value: 'Taxi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
    expect(global.fetch).toHaveBeenLastCalledWith(
      'http://localhost:5000/api/expenses/expense-edit-1',
      expect.objectContaining({
        method: 'PUT',
        body: JSON.stringify({
          ...existingExpense,
          amount: 150,
          category: 'Travel',
          date: '2024-09-16',
          notes: 'Taxi'
        })
      })
    );
  });

  it('keeps entered values and shows an error when the update fails', async () => {
    await renderEditForm(
      vi.fn(),
      vi.fn(),
      jsonResponse({ message: 'Update rejected' }, 500)
    );
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '175' } });
    fireEvent.change(screen.getByPlaceholderText('Add notes about this expense'), { target: { value: 'New note' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    expect(await screen.findByText('Could not update expense. Please try again.')).toBeInTheDocument();
    expect(screen.getByPlaceholderText('0.00')).toHaveValue(175);
    expect(screen.getByPlaceholderText('Add notes about this expense')).toHaveValue('New note');
  });

  it('calls onCancel without submitting changes', async () => {
    const { onCancel } = await renderEditForm();
    fireEvent.change(screen.getByPlaceholderText('0.00'), { target: { value: '200' } });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));

    expect(onCancel).toHaveBeenCalledOnce();
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('prevents duplicate update submissions while a request is pending', async () => {
    let resolveUpdate!: (response: Response) => void;
    const pendingUpdate = new Promise<Response>(resolve => {
      resolveUpdate = resolve;
    });
    const { onSuccess } = await renderEditForm(vi.fn(), vi.fn(), pendingUpdate);
    const saveButton = screen.getByRole('button', { name: 'Save Changes' });

    fireEvent.click(saveButton);
    fireEvent.click(saveButton);

    expect(global.fetch).toHaveBeenCalledTimes(2);
    resolveUpdate(jsonResponse({
      ...existingApiExpense,
      amount: 150,
      category: 'Travel',
      date: '2024-09-16T00:00:00.000Z',
      notes: 'Taxi'
    }));
    await waitFor(() => expect(onSuccess).toHaveBeenCalledOnce());
  });
});
