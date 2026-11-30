import { afterEach, describe, expect, it, vi } from 'vitest';
import { Expense } from '../types';
import { downloadCsv, getExpensesCsvFilename, serializeExpensesToCsv } from './csv';

const createExpense = (overrides: Partial<Expense> = {}): Expense => ({
  id: 'expense-1',
  amount: 12.5,
  category: 'Food',
  date: '2024-09-14',
  notes: 'Lunch',
  ...overrides
});

const stubObjectUrlApi = () => {
  const createObjectUrl = vi.fn<(object: Blob | MediaSource) => string>(() => 'blob:expense-export');
  const revokeObjectUrl = vi.fn<(url: string) => void>();
  vi.stubGlobal('URL', { createObjectURL: createObjectUrl, revokeObjectURL: revokeObjectUrl });
  return { createObjectUrl, revokeObjectUrl };
};

afterEach(() => {
  vi.restoreAllMocks();
  vi.unstubAllGlobals();
  vi.useRealTimers();
});

describe('CSV expense utilities', () => {
  it('serializes the expected headers and normalized expense values with a UTF-8 BOM', () => {
    const csv = serializeExpensesToCsv([createExpense()]);

    expect(csv).toBe('\uFEFFDate,Category,Amount,Notes\r\n2024-09-14,Food,12.5,Lunch');
  });

  it.each([
    ['comma', 'Lunch, with a friend', '"Lunch, with a friend"'],
    ['double quote', 'Lunch "special"', '"Lunch ""special"""'],
    ['line feed', 'Lunch\nwith a friend', '"Lunch\nwith a friend"'],
    ['CRLF', 'Lunch\r\nwith a friend', '"Lunch\r\nwith a friend"']
  ])('escapes a notes value containing a %s', (_label, notes, escapedNotes) => {
    const csv = serializeExpensesToCsv([createExpense({ notes })]);

    expect(csv).toContain(`,${escapedNotes}`);
  });

  it.each([
    '=1+1',
    '+SUM(A1:A2)',
    '-2+3',
    '@SUM(A1:A2)',
    ' \t=1+1',
    '\r\n+1+1'
  ])('neutralizes spreadsheet formulas in notes beginning with %s', notes => {
    const csv = serializeExpensesToCsv([createExpense({ notes })]);

    expect(csv).toContain(`'${notes}`);
  });

  it('neutralizes formula-like category text but leaves numeric amounts numeric', () => {
    const csv = serializeExpensesToCsv([createExpense({
      category: '=SUM(A1:A2)' as Expense['category'],
      amount: -12.5
    })]);

    expect(csv).toContain(",'=SUM(A1:A2),-12.5,");
  });

  it('generates scope-specific filenames using the provided date', () => {
    const date = new Date('2024-09-14T23:59:59.000Z');

    expect(getExpensesCsvFilename('all', date)).toBe('expenses-all-2024-09-14.csv');
    expect(getExpensesCsvFilename('filtered', date)).toBe('expenses-filtered-2024-09-14.csv');
  });

  it('creates, clicks, removes the temporary link, then revokes the object URL', () => {
    vi.useFakeTimers();
    const { createObjectUrl, revokeObjectUrl } = stubObjectUrlApi();
    const click = vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => undefined);
    const append = vi.spyOn(document.body, 'appendChild');
    const remove = vi.spyOn(HTMLAnchorElement.prototype, 'remove');

    downloadCsv('Date,Category,Amount,Notes', 'expenses-all-2024-09-14.csv');

    expect(createObjectUrl).toHaveBeenCalledWith(expect.any(Blob));
    expect(click).toHaveBeenCalledOnce();
    expect(append).toHaveBeenCalledWith(expect.objectContaining({
      download: 'expenses-all-2024-09-14.csv',
      href: 'blob:expense-export'
    }));
    expect(remove).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).not.toHaveBeenCalled();

    vi.runAllTimers();
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:expense-export');
    vi.useRealTimers();
  });

  it('removes the link and revokes the URL if clicking the link fails', () => {
    const { createObjectUrl, revokeObjectUrl } = stubObjectUrlApi();
    createObjectUrl.mockReturnValue('blob:expense-export');
    vi.spyOn(HTMLAnchorElement.prototype, 'click').mockImplementation(() => {
      throw new Error('Download failed');
    });
    const remove = vi.spyOn(HTMLAnchorElement.prototype, 'remove');

    expect(() => downloadCsv('csv', 'expenses-all-2024-09-14.csv')).toThrow('Download failed');
    expect(remove).toHaveBeenCalledOnce();
    expect(revokeObjectUrl).toHaveBeenCalledWith('blob:expense-export');
  });
});
