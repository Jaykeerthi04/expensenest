import { cleanup, fireEvent, render, screen, waitFor, within } from '@testing-library/react';
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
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

const discoveryExpenses = [
  expense,
  {
    _id: 'dashboard-expense-2',
    amount: 50,
    category: 'Travel',
    date: '2024-09-12T00:00:00.000Z',
    notes: 'Coffee'
  },
  {
    _id: 'dashboard-expense-3',
    amount: 200,
    category: 'Food',
    date: '2024-09-14T00:00:00.000Z',
    notes: 'Groceries'
  }
];

const stubObjectUrlApi = () => {
  const createObjectUrl = vi.fn<(object: Blob | MediaSource) => string>(() => 'blob:expense-export');
  const revokeObjectUrl = vi.fn<(url: string) => void>();
  vi.stubGlobal('URL', { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl });
  return { createObjectUrl, revokeObjectUrl };
};

const renderDashboard = async (
  updateResponse?: Response | Promise<Response>,
  expenses = [expense]
) => {
  localStorage.setItem('token', 'test-token');
  vi.mocked(global.fetch).mockImplementation((_input, init) => {
    const method = init?.method ?? 'GET';
    if (method === 'PUT') {
      return Promise.resolve(updateResponse ?? jsonResponse({
        ...expense,
        amount: 150,
        category: 'Travel',
        date: '2024-09-16T00:00:00.000Z',
        notes: 'Taxi'
      }));
    }
    if (method === 'DELETE') return Promise.resolve(jsonResponse({ message: 'Deleted' }));
    return Promise.resolve(jsonResponse(expenses));
  });

  render(
    <ExpenseProvider>
      <Dashboard />
    </ExpenseProvider>
  );
  if (expenses.length > 0) {
    await waitFor(() => expect(screen.getByText(expenses[0].notes)).toBeInTheDocument());
  } else {
    await waitFor(() => expect(screen.getByText('No expenses yet. Add your first expense!')).toBeInTheDocument());
  }
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

const getDisplayedNotes = () => Array.from(
  screen.getByRole('table').querySelectorAll('tbody tr')
).map(row => row.children[3].textContent);

const setSelectValue = (label: string, value: string) => {
  fireEvent.change(screen.getByLabelText(label), { target: { value } });
};

describe('Dashboard loading states', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  it('shows loading feedback before displaying a successful empty state', async () => {
    let resolveFetch!: (response: Response) => void;
    const pendingFetch = new Promise<Response>(resolve => {
      resolveFetch = resolve;
    });
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch).mockReturnValue(pendingFetch);

    render(
      <ExpenseProvider>
        <Dashboard />
      </ExpenseProvider>
    );

    expect(screen.getByRole('status')).toHaveTextContent('Loading your expenses...');
    expect(screen.queryByText('No expenses yet. Add your first expense!')).not.toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /expense breakdown chart/i })).not.toBeInTheDocument();

    resolveFetch(jsonResponse([]));
    expect(await screen.findByText('No expenses yet. Add your first expense!')).toBeInTheDocument();
    expect(screen.getByText('Add expenses to see your spending breakdown.')).toBeInTheDocument();
    expect(screen.queryByRole('img', { name: /expense breakdown chart/i })).not.toBeInTheDocument();
  });

  it('shows a fetch failure and retries successfully', async () => {
    localStorage.setItem('token', 'test-token');
    vi.mocked(global.fetch)
      .mockRejectedValueOnce(new Error('Network unavailable'))
      .mockResolvedValueOnce(jsonResponse([]));

    render(
      <ExpenseProvider>
        <Dashboard />
      </ExpenseProvider>
    );

    expect(await screen.findByRole('heading', { name: 'Unable to load expenses' })).toBeInTheDocument();
    expect(screen.getAllByRole('alert').some(alert => alert.textContent?.includes('Failed to load expenses.'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Try again' }));
    expect(await screen.findByText('No expenses yet. Add your first expense!')).toBeInTheDocument();
    expect(global.fetch).toHaveBeenCalledTimes(2);
  });
});

describe('Dashboard expense editing', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  it('opens the selected expense in the edit form and closes on cancel', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));

    const dialog = screen.getByRole('dialog', { name: 'Edit Expense' });
    expect(dialog).toBeInTheDocument();
    expect(dialog.contains(document.activeElement)).toBe(true);
    expect(screen.getByPlaceholderText('0.00')).toHaveValue(125);
    expect(screen.getByPlaceholderText('Add notes about this expense')).toHaveValue('Lunch');

    const editButton = screen.getByRole('button', { name: /Edit Food expense/ });
    fireEvent.click(screen.getByRole('button', { name: 'Cancel' }));
    expect(screen.queryByRole('dialog')).not.toBeInTheDocument();
    expect(document.activeElement).toBe(editButton);
    expect(global.fetch).toHaveBeenCalledTimes(1);
  });

  it('closes on Escape when no update is in progress', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));

    fireEvent.keyDown(document, { key: 'Escape' });

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
  });

  it('closes on backdrop click when no update is in progress', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));
    const dialog = screen.getByRole('dialog');
    fireEvent.change(within(dialog).getByPlaceholderText('0.00'), { target: { value: '175' } });
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    expect(await within(dialog).findByText('Could not update expense. Please try again.')).toBeInTheDocument();
    expect(screen.getByRole('dialog')).toBeInTheDocument();
    expect(within(dialog).getByPlaceholderText('0.00')).toHaveValue(175);
  });

  it('traps keyboard focus within the dialog', async () => {
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));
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
    fireEvent.click(screen.getByRole('button', { name: /Edit Food expense/ }));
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

describe('Dashboard expense discovery', () => {
  beforeEach(() => {
    localStorage.clear();
    vi.resetAllMocks();
  });

  it('searches notes case-insensitively and trims surrounding whitespace', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: '  cOfFeE  ' } });

    expect(getDisplayedNotes()).toEqual(['Coffee']);
  });

  it('filters by category and populates categories from existing expenses', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    const categoryFilter = screen.getByLabelText('Category');

    expect(within(categoryFilter).getByRole('option', { name: 'All Categories' })).toBeInTheDocument();
    expect(within(categoryFilter).getByRole('option', { name: 'Food' })).toBeInTheDocument();
    expect(within(categoryFilter).getByRole('option', { name: 'Travel' })).toBeInTheDocument();

    fireEvent.change(categoryFilter, { target: { value: 'Food' } });
    expect(getDisplayedNotes()).toEqual(['Lunch', 'Groceries']);
  });

  it('includes both selected date boundaries', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2024-09-14' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-09-14' } });

    expect(getDisplayedNotes()).toEqual(['Lunch', 'Groceries']);
  });

  it.each([
    ['Start date', '2024-09-14', ['Lunch', 'Groceries']],
    ['End date', '2024-09-12', ['Coffee']]
  ])('supports the %s boundary independently', async (label, value, expectedNotes) => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText(label), { target: { value } });

    expect(getDisplayedNotes()).toEqual(expectedNotes);
  });

  it('combines notes, category, and date filters', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'lunch' } });
    setSelectValue('Category', 'Food');
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2024-09-14' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-09-14' } });

    expect(getDisplayedNotes()).toEqual(['Lunch']);
  });

  it.each([
    ['Date', 'asc', ['Coffee', 'Lunch', 'Groceries']],
    ['Date', 'desc', ['Lunch', 'Groceries', 'Coffee']],
    ['Amount', 'asc', ['Coffee', 'Lunch', 'Groceries']],
    ['Amount', 'desc', ['Groceries', 'Lunch', 'Coffee']],
    ['Notes', 'asc', ['Coffee', 'Groceries', 'Lunch']],
    ['Notes', 'desc', ['Lunch', 'Groceries', 'Coffee']]
  ])('sorts by %s %s', async (sortField, direction, expectedNotes) => {
    await renderDashboard(undefined, discoveryExpenses);
    setSelectValue('Sort by', sortField.toLowerCase());
    setSelectValue('Sort direction', direction);

    expect(getDisplayedNotes()).toEqual(expectedNotes);
  });

  it('defaults to date descending without mutating or changing the expense collection', async () => {
    await renderDashboard(undefined, discoveryExpenses);

    expect(getDisplayedNotes()).toEqual(['Lunch', 'Groceries', 'Coffee']);
    expect(screen.getByLabelText('Sort by')).toHaveValue('date');
    expect(screen.getByLabelText('Sort direction')).toHaveValue('desc');
  });

  it('gives each row contextual edit and delete action names', async () => {
    await renderDashboard(undefined, discoveryExpenses);

    const editNames = screen.getAllByRole('button', { name: /^Edit / }).map(button => button.getAttribute('aria-label'));
    const deleteNames = screen.getAllByRole('button', { name: /^Delete / }).map(button => button.getAttribute('aria-label'));
    expect(editNames).toHaveLength(3);
    expect(deleteNames).toHaveLength(3);
    expect(new Set(editNames).size).toBe(3);
    expect(new Set(deleteNames).size).toBe(3);
    expect(editNames.some(name => name?.includes('Travel expense'))).toBe(true);
  });

  it('clears filters and restores all expenses', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'no match' } });
    expect(screen.getAllByRole('status').some(status => status.textContent?.includes('No expenses match your search or filters.'))).toBe(true);

    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(getDisplayedNotes()).toEqual(['Lunch', 'Groceries', 'Coffee']);
    expect(screen.getByLabelText('Search notes')).toHaveValue('');
  });

  it('reports an invalid date range and shows no misleading results', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Start date'), { target: { value: '2024-09-15' } });
    fireEvent.change(screen.getByLabelText('End date'), { target: { value: '2024-09-13' } });

    expect(screen.getByRole('alert')).toHaveTextContent('Start date must be on or before end date.');
    expect(screen.getByRole('status')).toHaveTextContent('No expenses match your search or filters.');
    expect(screen.getByLabelText('Start date')).toHaveAttribute('aria-describedby', 'expense-date-range-error');
    expect(screen.getByLabelText('End date')).toHaveAttribute('aria-describedby', 'expense-date-range-error');
  });

  it('distinguishes no expenses from a filter with no matches', async () => {
    await renderDashboard(undefined, []);
    expect(screen.getByText('No expenses yet. Add your first expense!')).toBeInTheDocument();
    expect(screen.queryByRole('table')).not.toBeInTheDocument();

    cleanup();
    vi.resetAllMocks();
    localStorage.clear();
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'missing' } });
    expect(screen.getByRole('status')).toHaveTextContent('No expenses match your search or filters.');
  });

  it('keeps dashboard category totals and chart data independent of list filters', async () => {
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'lunch' } });

    const progressSection = screen.getByText('Category Progress').parentElement;
    expect(progressSection).not.toBeNull();
    expect(within(progressSection!).getByText('₹325.00')).toBeInTheDocument();
    expect(within(progressSection!).getByText('₹50.00')).toBeInTheDocument();

    const chartSection = screen.getByText('Expense Breakdown').parentElement;
    expect(chartSection).not.toBeNull();
    expect(within(chartSection!).getByText('Food')).toBeInTheDocument();
    expect(within(chartSection!).getByText('Travel')).toBeInTheDocument();
    expect(within(chartSection!).getByText('₹325.00')).toBeInTheDocument();
    expect(within(chartSection!).getByText('₹50.00')).toBeInTheDocument();
  });

  it('edits the selected expense from the filtered list', async () => {
    const selectedExpense = discoveryExpenses[1];
    await renderDashboard(jsonResponse({
      ...selectedExpense,
      amount: 75,
      date: '2024-09-13T00:00:00.000Z',
      notes: 'Updated coffee'
    }), discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'coffee' } });
    fireEvent.click(screen.getByRole('button', { name: /Edit Travel expense/ }));

    const dialog = screen.getByRole('dialog', { name: 'Edit Expense' });
    expect(within(dialog).getByPlaceholderText('0.00')).toHaveValue(50);
    fireEvent.click(within(dialog).getByRole('button', { name: 'Save Changes' }));

    await waitFor(() => expect(screen.queryByRole('dialog')).not.toBeInTheDocument());
    expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/api/expenses/${selectedExpense._id}`),
      expect.objectContaining({ method: 'PUT' })
    );
    expect(screen.getByText('Updated coffee')).toBeInTheDocument();
  });

  it('deletes the correct expense from the filtered list', async () => {
    const selectedExpense = discoveryExpenses[1];
    await renderDashboard(undefined, discoveryExpenses);
    setSelectValue('Category', 'Travel');
    const row = screen.getByRole('row', { name: /Coffee/ });
    fireEvent.click(within(row).getByRole('button', { name: /Delete Travel expense/ }));

    await waitFor(() => expect(global.fetch).toHaveBeenCalledWith(
      expect.stringContaining(`/api/expenses/${selectedExpense._id}`),
      expect.objectContaining({ method: 'DELETE' })
    ));
    expect(screen.getAllByRole('status').some(status => status.textContent?.includes('No expenses match your search or filters.'))).toBe(true);
    fireEvent.click(screen.getByRole('button', { name: 'Clear filters' }));
    expect(screen.getByText('Lunch')).toBeInTheDocument();
  });

  it('exports all expenses regardless of active filters in date-descending order', async () => {
    const { createObjectUrl } = stubObjectUrlApi();
    createObjectUrl.mockReturnValue('blob:all-export');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const append = vi.spyOn(document.body, 'appendChild');
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'coffee' } });

    fireEvent.click(screen.getByRole('button', { name: 'Export all expenses' }));

    const link = append.mock.calls.map(([element]) => element)
      .find((element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement);
    expect(link?.download).toMatch(/^expenses-all-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(createObjectUrl).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledOnce();

    const blob = createObjectUrl.mock.calls[0][0] as Blob;
    await expect(blob.text()).resolves.toContain(
      '2024-09-14,Food,125,Lunch\r\n2024-09-14,Food,200,Groceries\r\n2024-09-12,Travel,50,Coffee'
    );
    expect(screen.getByText('All expenses exported successfully.')).toBeInTheDocument();
  });

  it('exports exactly the filtered visible expenses in displayed order', async () => {
    const { createObjectUrl } = stubObjectUrlApi();
    createObjectUrl.mockReturnValue('blob:filtered-export');
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const append = vi.spyOn(document.body, 'appendChild');
    await renderDashboard(undefined, discoveryExpenses);
    setSelectValue('Sort by', 'amount');
    setSelectValue('Sort direction', 'desc');
    fireEvent.change(screen.getByLabelText('Category'), { target: { value: 'Food' } });

    fireEvent.click(screen.getByRole('button', { name: 'Export filtered expenses' }));

    const link = append.mock.calls.map(([element]) => element)
      .find((element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement);
    expect(link?.download).toMatch(/^expenses-filtered-\d{4}-\d{2}-\d{2}\.csv$/);
    expect(click).toHaveBeenCalledOnce();
    const blob = createObjectUrl.mock.calls[0][0] as Blob;
    await expect(blob.text()).resolves.toContain(
      '2024-09-14,Food,200,Groceries\r\n2024-09-14,Food,125,Lunch'
    );
    await expect(blob.text()).resolves.not.toContain('Coffee');
    expect(screen.getByText('Filtered expenses exported successfully.')).toBeInTheDocument();
  });

  it('disables export for an empty collection and reports that no expenses are available', async () => {
    await renderDashboard(undefined, []);

    expect(screen.getByRole('button', { name: 'Export all expenses' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Export filtered expenses' })).toBeDisabled();
    expect(screen.getByText('No expenses are available to export yet.')).toBeInTheDocument();
  });

  it('disables filtered export when active filters return no matches', async () => {
    const { createObjectUrl } = stubObjectUrlApi();
    await renderDashboard(undefined, discoveryExpenses);
    fireEvent.change(screen.getByLabelText('Search notes'), { target: { value: 'no match' } });

    expect(screen.getByRole('button', { name: 'Export filtered expenses' })).toBeDisabled();
    expect(screen.getByRole('button', { name: 'Export all expenses' })).toBeEnabled();
    fireEvent.click(screen.getByRole('button', { name: 'Export all expenses' }));
    expect(createObjectUrl).toHaveBeenCalledOnce();
    expect(screen.getByText('All expenses exported successfully.')).toBeInTheDocument();
  });

  it('reports a download failure without announcing success', async () => {
    const { createObjectUrl } = stubObjectUrlApi();
    createObjectUrl.mockImplementation(() => {
      throw new Error('Download unavailable');
    });
    await renderDashboard();
    fireEvent.click(screen.getByRole('button', { name: 'Export all expenses' }));

    expect(await screen.findByRole('alert')).toHaveTextContent('Could not export expenses. Please try again.');
    expect(screen.queryByText('All expenses exported successfully.')).not.toBeInTheDocument();
  });
});
