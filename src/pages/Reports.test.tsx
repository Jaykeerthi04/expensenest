import { fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { MONTHS } from '../constants';
import { useExpenses } from '../context/ExpenseContext';
import { Expense } from '../types';
import Reports from './Reports';

vi.mock('../context/ExpenseContext', () => ({
  useExpenses: vi.fn()
}));

const stubObjectUrlApi = () => {
  const createObjectUrl = vi.fn<(object: Blob | MediaSource) => string>(() => 'blob:reports-export');
  vi.stubGlobal('URL', { createObjectURL: createObjectUrl, revokeObjectURL: vi.fn() });
  return createObjectUrl;
};

const renderReports = (expenses: Expense[]) => {
  vi.mocked(useExpenses).mockReturnValue({ expenses } as ReturnType<typeof useExpenses>);
  render(<Reports />);
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
});

describe('Reports CSV export', () => {
  it('preserves the report format and neutralizes spreadsheet formulas in text fields', async () => {
    const createObjectUrl = stubObjectUrlApi();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const append = vi.spyOn(document.body, 'appendChild');
    const date = new Date(new Date().getFullYear(), new Date().getMonth(), 15, 12).toISOString();
    renderReports([
      {
        id: 'report-expense-1',
        date,
        category: '=1+1' as Expense['category'],
        amount: 12.5,
        notes: ' \t@SUM("cell")\ncomma, value'
      },
      {
        id: 'report-expense-2',
        date,
        category: 'Food',
        amount: -2.5,
        notes: '\r\n+SUM(A1:A2)'
      }
    ]);

    fireEvent.click(screen.getByRole('button', { name: 'Export CSV' }));

    expect(click).toHaveBeenCalledOnce();
    const link = append.mock.calls
      .map(([element]) => element)
      .find((element): element is HTMLAnchorElement => element instanceof HTMLAnchorElement);
    expect(link).toHaveAttribute(
      'download',
      `expenses-${MONTHS[new Date().getMonth()]}-${new Date().getFullYear()}.csv`
    );
    const blob = createObjectUrl.mock.calls[0][0] as Blob;
    await expect(blob.text()).resolves.toBe(
      `Date,Category,Amount,Notes\n${date},'=1+1,12.5,"' \t@SUM(""cell"")\ncomma, value"\n${date},Food,-2.5,"'\r\n+SUM(A1:A2)"`
    );
  });
});
