// Type definitions for the ExpenseNest app

export type { Budget, Category, CategoryTotal, Expense, NewExpense, Period } from '../types';

export interface ChartData {
  labels: string[];
  datasets: {
    data: number[];
    backgroundColor: string[];
    borderColor: string[];
    borderWidth: number;
  }[];
}