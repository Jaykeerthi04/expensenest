import { Expense } from '../types';

export type ExpenseExportScope = 'all' | 'filtered';

const escapeSpreadsheetFormula = (value: string): string => {
  let index = 0;
  while (index < value.length) {
    const character = value[index];
    const code = value.charCodeAt(index);
    if (!/\s/.test(character) && code > 0x1f && (code < 0x7f || code > 0x9f)) break;
    index += 1;
  }

  return index < value.length && '=+-@'.includes(value[index]) ? `'${value}` : value;
};

const escapeCsvValue = (value: string | number): string => {
  const safeValue = typeof value === 'string' ? escapeSpreadsheetFormula(value) : value;
  const stringValue = String(safeValue);
  return /[",\r\n]/.test(stringValue)
    ? `"${stringValue.replace(/"/g, '""')}"`
    : stringValue;
};

export const serializeCsvRows = (
  rows: (string | number)[][],
  options: { lineEnding?: '\n' | '\r\n'; includeBom?: boolean } = {}
): string => {
  const lineEnding = options.lineEnding ?? '\r\n';
  const csv = rows.map(row => row.map(escapeCsvValue).join(',')).join(lineEnding);
  return options.includeBom === false ? csv : `\uFEFF${csv}`;
};

export const serializeExpensesToCsv = (expenses: Expense[]): string => {
  const rows: (string | number)[][] = [
    ['Date', 'Category', 'Amount', 'Notes'],
    ...expenses.map(expense => [
      expense.date.slice(0, 10),
      expense.category,
      expense.amount,
      expense.notes
    ])
  ];

  return serializeCsvRows(rows);
};

export const getExpensesCsvFilename = (
  scope: ExpenseExportScope,
  date: Date = new Date()
): string => `expenses-${scope}-${date.toISOString().slice(0, 10)}.csv`;

export const downloadCsv = (csv: string, filename: string): void => {
  const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
  const objectUrl = URL.createObjectURL(blob);
  const revokeObjectUrl = URL.revokeObjectURL.bind(URL);
  const link = document.createElement('a');

  let revokeAfterInitiation = false;
  try {
    link.href = objectUrl;
    link.download = filename;
    document.body.appendChild(link);
    link.click();
    window.setTimeout(() => revokeObjectUrl(objectUrl), 0);
    revokeAfterInitiation = true;
  } finally {
    link.remove();
    if (!revokeAfterInitiation) {
      revokeObjectUrl(objectUrl);
    }
  }
};
