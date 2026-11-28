import { fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { ExpenseProvider } from '../context/ExpenseContext';
import Dashboard from './Dashboard';

const jsonResponse = (body: unknown, status = 200): Response =>
  new Response(JSON.stringify(body), {
    status,
    headers: { 'Content-Type': 'application/json' }
  });

const expense = {
  _id: 'dashboard-expense-1',
  amount: 125,
  category: 'Food',
  date: '2024-09-14T00:00:00.000Z',
  notes: 'Lunch'
};

const renderDashboard = async (updateResponse?: Response | Promise<Response>) => {
  localStorage.setItem('token', 'test-token');
  vi.mocked(global.fetch)
    .mockResolvedValueOnce(jsonResponse([expense]))
    .mockImplementationOnce(() => Promise.resolve(updateResponse ?? jsonResponse({
      ...expense,
      amount: 150,
      category: 'Travel',
      date: '2024-09-16T00:00:00.000Z',
      notes: 'Taxi'
    })));

  render(
    <ExpenseProvider>
      <Dashboard />
    </ExpenseProvider>
  );
  await waitFor(() => expect(screen.getByText('Lunch')).toBeInTheDocument());
};

describe('Dashboard expense editing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  it('opens the selected expense in the edit form and closes on cancel', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));

    const dialog = screen.getByRole('dialog', { name: 'Edit Expense' });
    expect(dialog).toBeInTheDocument();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByPlaceholderText('0.00')).toHaveValue(125);
    expect(screen.getByPlaceholderText('Add notes about this expense')).toHaveValue('Lunch');

    const editButton = screen.getByRole('button', { name: 'Edit expense' });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(editButton);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape when no update is in progress', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes on backdrop click when no update is in progress', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    const dialog = screen.getByRole('dialog');
    const backdrop = dialog.parentElement;
    expect(backdrop).not.toBeNull();

    fireEvent.mouseDown(backdrop!);

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it.each([
    ['Escape', (dialog: HTMLElement) => {
      fireEvent.keyDown(dialog, { key: 'Escape' });
    }],
    ['backdrop click', (dialog: HTMLElement) => {
      fireEvent.mouseDown(dialog.parentElement!);
    }]
  ])('does not dismiss on %s while an update is pending', async (_label, dismiss) => {
    let resolveUpdate!: (response: Response) => void;
    const pendingUpdate = new Promise<Response>(resolve => {
      resolveUpdate = resolve;
    });
    await renderDashboard(pendingUpdate);
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(within(dialog).getByRole('button', { name: 'Saving Changes...' })).toBeDisabled());
    dismiss(dialog);
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByRole('button', { name: 'Cancel' })).toBeDisabled();
    expect(within(dialog).getByRole('button', { name: 'Close edit expense dialog' })).toBeDisabled();

    resolveUpdate(jsonResponse({
      ...expense,
      amount: 150,
      category: 'Travel',
      date: '2024-09-16T00:00:00.000Z',
      notes: 'Taxi'
    }));
    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('keeps the dialog open and preserves form values after an update failure', async () => {
    await renderDashboard(jsonResponse({ message: 'Update rejected' }, 500));
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('0.00'), { target: { value: '175' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(await within(dialog).findByText('Could not update expense. Please try again.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText('0.00')).toHaveValue(175);
  });

  it('traps keyboard focus within the dialog', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    const dialog = screen.getByRole('dialog');
    const closeButton = within(dialog).getByRole('button', { name: 'Close edit expense dialog' });
    const cancelButton = within(dialog).getByRole('button', { name: 'Cancel' });

    cancelButton.focus();
    fireEvent.keyDown(document, { key: 'Tab' });
    expect(document.activeElement).toBe(closeButton);

    closeButton.focus();
    fireEvent.keyDown(document, { key: 'Tab', shiftKey: true });
    expect(document.activeElement).toBe(cancelButton);
  });

  it('includes the tabindex wrapper and excludes hidden controls from focus wrapping', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    const dialog = screen.getByRole('dialog');
    const submitButton = within(dialog).getByRole('button', { name: 'Save Changes' });
    const cancelButton = within(dialog).getByRole('button', { name: 'Cancel' });
    const focusableWrapper = submitButton.parentElement;

    expect(focusableWrapper).toHaveAttribute('tabindex', '0');
    expect(focusableWrapper).not.toBeNull();
    submitButton.hidden = true;
    cancelButton.hidden = true;
    focusableWrapper?.focus();
    fireEvent.keyDown(document, { key: 'Tab' });

    expect(document.activeElement).toBe(within(dialog).getByRole('button', { name: 'Close edit expense dialog' }));
  });

  it('closes the dialog after a successful update and reflects the updated expense', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Edit expense' }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('0.00'), { target: { value: '150' } });
    fireEvent.change(within(dialog).getByRole('combobox'), { target: { value: 'Travel' } });
    fireEvent.change(within(dialog).getByDisplayValue('2024-09-14'), { target: { value: '2024-09-16' } });
    fireEvent.change(within(dialog).getByPlaceholderText('Add notes about this expense'), { target: { value: 'Taxi' } });
    fireEvent.click(screen.getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(screen.getAllByText('₹150.00').length).toBeGreaterThan(0);
    expect(screen.getAllByText('Travel').length).toBeGreaterThan(0);
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});
