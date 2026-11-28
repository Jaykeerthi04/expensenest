import React, { useEffect, useMemo, useRef, useState } from 'react';
import { useExpenses } from '../context/ExpenseContext';
import { CategoryTotal, Category, Expense } from '../types';
import { CATEGORY_COLORS } from '../constants';
import { X } from 'lucide-react';
import { Link } from 'react-router-dom';
import Card, { CardTitle, CardContent } from '../components/ui/Card';
import ExpenseChart from '../components/ExpenseChart';
import ExpenseForm from '../components/ExpenseForm';
import ExpenseList from '../components/ExpenseList';
import BudgetTracker from '../components/BudgetTracker';
import PeriodSelector from '../components/PeriodSelector';
import { downloadCsv, getExpensesCsvFilename, serializeExpensesToCsv } from '../utils/csv';

const Dashboard: React.FC = () => {
  const { expenses, totalExpenses, budgets, isLoading, loadError, retryLoadingExpenses } = useExpenses();
  const [activeTab, setActiveTab] = useState<'expenses' | 'budgets'>('expenses');
  const [searchQuery, setSearchQuery] = useState('');
  const [selectedCategory, setSelectedCategory] = useState<Category | ''>('');
  const [startDate, setStartDate] = useState('');
  const [endDate, setEndDate] = useState('');
  const [sortField, setSortField] = useState<'date' | 'amount' | 'notes'>('date');
  const [sortDirection, setSortDirection] = useState<'asc' | 'desc'>('desc');
  const [exportFeedback, setExportFeedback] = useState<{ type: 'success' | 'error'; message: string } | null>(null);
  const [expenseToEdit, setExpenseToEdit] = useState<Expense | null>(null);
  const [isEditSubmitting, setIsEditSubmitting] = useState(false);
  const dialogRef = useRef<HTMLDivElement>(null);
  const editTriggerRef = useRef<HTMLElement | null>(null);
  const dialogWasOpenRef = useRef(false);
  const isEditSubmittingRef = useRef(false);

  useEffect(() => {
    if (!expenseToEdit) {
      if (dialogWasOpenRef.current) {
        dialogWasOpenRef.current = false;
        editTriggerRef.current?.focus();
      }
      return;
    }

    dialogWasOpenRef.current = true;
    dialogRef.current?.focus();

    const handleEscape = (event: KeyboardEvent) => {
      if (event.key === 'Escape' && !isEditSubmittingRef.current) {
        setExpenseToEdit(null);
        return;
      }

      if (event.key === 'Tab') {
        const dialog = dialogRef.current;
        if (!dialog) return;

        const focusableElements = Array.from(
          dialog.querySelectorAll<HTMLElement>(
            'a[href], area[href], button, input, select, textarea, iframe, object, embed, [contenteditable="true"], [tabindex]'
          )
        ).filter(element => {
          if (element.tabIndex < 0 || element.matches(':disabled')) {
            return false;
          }

          let ancestor: HTMLElement | null = element;
          while (ancestor && dialog.contains(ancestor)) {
            if (
              ancestor.hidden ||
              ancestor.hasAttribute('inert') ||
              ancestor.getAttribute('aria-hidden') === 'true'
            ) {
              return false;
            }

            const styles = window.getComputedStyle(ancestor);
            if (styles.display === 'none' || styles.visibility === 'hidden' || styles.visibility === 'collapse') {
              return false;
            }
            ancestor = ancestor.parentElement;
          }

          return true;
        });
        if (focusableElements.length === 0) {
          event.preventDefault();
          dialog.focus();
          return;
        }

        const firstElement = focusableElements[0];
        const lastElement = focusableElements[focusableElements.length - 1];
        if (event.shiftKey && (document.activeElement === firstElement || !dialog.contains(document.activeElement))) {
          event.preventDefault();
          lastElement.focus();
        } else if (!event.shiftKey && (document.activeElement === lastElement || !dialog.contains(document.activeElement))) {
          event.preventDefault();
          firstElement.focus();
        }
      }
    };

    document.addEventListener('keydown', handleEscape);
    return () => document.removeEventListener('keydown', handleEscape);
  }, [expenseToEdit]);

  const openExpenseEditor = (expense: Expense, trigger: HTMLButtonElement) => {
    editTriggerRef.current = trigger;
    setExpenseToEdit(expense);
  };

  const closeExpenseEditor = () => {
    if (!isEditSubmittingRef.current) {
      setExpenseToEdit(null);
    }
  };

  const handleEditSubmittingChange = (isSubmitting: boolean) => {
    isEditSubmittingRef.current = isSubmitting;
    setIsEditSubmitting(isSubmitting);
  };

  const categories = useMemo(
    () => Array.from(new Set(expenses.map(expense => expense.category))).sort((a, b) => a.localeCompare(b)),
    [expenses]
  );
  const hasInvalidDateRange = Boolean(startDate && endDate && startDate > endDate);
  const hasActiveFilters = Boolean(searchQuery.trim() || selectedCategory || startDate || endDate);

  const visibleExpenses = useMemo(() => {
    if (hasInvalidDateRange) return [];

    const normalizedQuery = searchQuery.trim().toLowerCase();
    const matchingExpenses = expenses.filter(expense => {
      if (normalizedQuery && !expense.notes.toLowerCase().includes(normalizedQuery)) return false;
      if (selectedCategory && expense.category !== selectedCategory) return false;

      const expenseDate = expense.date.slice(0, 10);
      if (startDate && expenseDate < startDate) return false;
      if (endDate && expenseDate > endDate) return false;
      return true;
    });

    return matchingExpenses
      .map((expense, index) => ({ expense, index }))
      .sort((left, right) => {
        let comparison = 0;
        if (sortField === 'date') {
          comparison = left.expense.date.slice(0, 10).localeCompare(right.expense.date.slice(0, 10));
        } else if (sortField === 'amount') {
          comparison = left.expense.amount - right.expense.amount;
        } else {
          comparison = left.expense.notes.toLowerCase().localeCompare(right.expense.notes.toLowerCase());
        }

        if (comparison === 0) return left.index - right.index;
        return sortDirection === 'asc' ? comparison : -comparison;
      })
      .map(({ expense }) => expense);
  }, [endDate, expenses, hasInvalidDateRange, searchQuery, selectedCategory, sortDirection, sortField, startDate]);

  const clearFilters = () => {
    setSearchQuery('');
    setSelectedCategory('');
    setStartDate('');
    setEndDate('');
  };

  const exportExpenses = (scope: 'all' | 'filtered') => {
    const expensesToExport = scope === 'all'
      ? [...expenses].sort((a, b) => b.date.slice(0, 10).localeCompare(a.date.slice(0, 10)))
      : visibleExpenses;

    if (expensesToExport.length === 0) {
      setExportFeedback({
        type: 'error',
        message: scope === 'all' ? 'There are no expenses to export.' : 'There are no matching expenses to export.'
      });
      return;
    }

    try {
      downloadCsv(
        serializeExpensesToCsv(expensesToExport),
        getExpensesCsvFilename(scope)
      );
      setExportFeedback({
        type: 'success',
        message: `${scope === 'all' ? 'All' : 'Filtered'} expenses exported successfully.`
      });
    } catch (error) {
      console.error('Expense CSV export failed:', error);
      setExportFeedback({
        type: 'error',
        message: 'Could not export expenses. Please try again.'
      });
    }
  };

  // Calculate category totals for the chart
  const categoryTotals = useMemo(() => {
    const totals: Record<string, number> = {};
    
    expenses.forEach((expense) => {
      if (totals[expense.category]) {
        totals[expense.category] += expense.amount;
      } else {
        totals[expense.category] = expense.amount;
      }
    });
    
    const result: CategoryTotal[] = Object.keys(totals).map((category) => ({
      category: category as Category,
      amount: totals[category],
      color: CATEGORY_COLORS[category as keyof typeof CATEGORY_COLORS]
    }));
    
    return result;
  }, [expenses]);

  // Calculate month-over-month comparison
  const monthComparison = useMemo(() => {
    const now = new Date();
    const currentMonth = now.getMonth();
    const currentYear = now.getFullYear();
    
    const currentMonthExpenses = expenses
      .filter(exp => {
        const expDate = new Date(exp.date);
        return expDate.getMonth() === currentMonth && expDate.getFullYear() === currentYear;
      })
      .reduce((sum, exp) => sum + exp.amount, 0);
    
    const previousMonthExpenses = expenses
      .filter(exp => {
        const expDate = new Date(exp.date);
        const prevMonth = currentMonth === 0 ? 11 : currentMonth - 1;
        const prevYear = currentMonth === 0 ? currentYear - 1 : currentYear;
        return expDate.getMonth() === prevMonth && expDate.getFullYear() === prevYear;
      })
      .reduce((sum, exp) => sum + exp.amount, 0);
    
    if (previousMonthExpenses === 0) return null;
    
    const percentChange = ((currentMonthExpenses - previousMonthExpenses) / previousMonthExpenses) * 100;
    return {
      percentChange,
      isIncrease: percentChange > 0
    };
  }, [expenses]);

  if (isLoading || loadError) {
    return (
      <main className="container mx-auto px-4 py-8">
        {isLoading ? (
          <p role="status" aria-live="polite" className="py-12 text-center text-gray-600">
            Loading your expenses...
          </p>
        ) : (
          <section role="alert" className="mx-auto max-w-xl rounded-xl border border-red-200 bg-red-50 p-6 text-center">
            <h1 className="text-lg font-semibold text-red-900">Unable to load expenses</h1>
            <p className="mt-2 text-sm text-red-800">{loadError?.message}</p>
            {loadError?.retryable ? (
              <button
                type="button"
                onClick={retryLoadingExpenses}
                className="mt-4 rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                Try again
              </button>
            ) : (
              <Link
                to="/login"
                className="mt-4 inline-block rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 focus-visible:ring-offset-2"
              >
                Sign in
              </Link>
            )}
          </section>
        )}
      </main>
    );
  }

  return (
    <div className="container mx-auto px-4 py-8">
      <div className="flex flex-col space-y-6">
        {/* Summary */}
        <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
          {/* Total Expenses Card */}
          <Card className="rounded-2xl shadow-lg hover:shadow-xl transition-all duration-200">
            <CardContent className="p-6">
              <div className="flex flex-col space-y-2">
                <h2 className="text-xl font-bold text-gray-900">Summary</h2>
                <PeriodSelector />
                <div className="mt-6">
                  <p className="text-sm text-gray-500 font-medium">Total Expenses</p>
                  <p className="text-5xl font-bold text-gray-900 mt-2">
                    ₹{totalExpenses.toFixed(2)}
                  </p>
                  {monthComparison && (
                    <div className={`mt-3 text-sm font-medium flex items-center ${monthComparison.isIncrease ? 'text-red-500' : 'text-green-500'}`}>
                      <span>{monthComparison.isIncrease ? '↑' : '↓'} {Math.abs(monthComparison.percentChange).toFixed(1)}%</span>
                      <span className="text-gray-500 ml-2">from last month</span>
                    </div>
                  )}
                </div>
              </div>
            </CardContent>
          </Card>

          {/* Chart Card */}
          <Card className="rounded-2xl shadow-lg hover:shadow-xl transition-all duration-200">
            <CardContent className="p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-4">Expense Breakdown</h2>
              {categoryTotals.length > 0 ? (
                <ExpenseChart data={categoryTotals} />
              ) : (
                <p role="status" className="py-8 text-center text-sm text-gray-500">
                  Add expenses to see your spending breakdown.
                </p>
              )}
            </CardContent>
          </Card>
        </div>

        {/* Budget Progress Bars */}
        {categoryTotals.length > 0 && (
          <Card className="rounded-2xl shadow-lg hover:shadow-xl transition-all duration-200">
            <CardContent className="p-6">
              <h2 className="text-xl font-bold text-gray-900 mb-6">Category Progress</h2>
              <div className="space-y-6">
                {categoryTotals.map((item) => {
                  const percentage = (item.amount / totalExpenses) * 100;
                  return (
                    <div key={item.category} className="space-y-2">
                      <div className="flex items-center justify-between">
                        <div className="flex items-center space-x-2">
                          <div 
                            className="w-3 h-3 rounded-full" 
                            style={{ backgroundColor: item.color }}
                          />
                          <span className="text-sm font-medium text-gray-700">{item.category}</span>
                        </div>
                        <div className="flex items-center space-x-3">
                          <span className="text-sm font-semibold text-gray-900">₹{item.amount.toFixed(2)}</span>
                          <span className="text-sm text-gray-500 w-8 text-right">{percentage.toFixed(1)}%</span>
                        </div>
                      </div>
                      <div className="w-full bg-gray-200 rounded-full h-2.5 overflow-hidden">
                        <div 
                          className="h-full rounded-full transition-all duration-300" 
                          style={{ 
                            width: `${percentage}%`,
                            backgroundColor: item.color 
                          }}
                        />
                      </div>
                    </div>
                  );
                })}
              </div>
            </CardContent>
          </Card>
        )}

        {/* Tabs */}
        <div className="border-b border-gray-200">
          <div className="flex space-x-8">
            <button
              className={`py-3 px-1 border-b-2 font-medium text-sm transition-all duration-200 ${
                activeTab === 'expenses'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
              onClick={() => setActiveTab('expenses')}
            >
              Recent Expenses
            </button>
            <button
              className={`py-3 px-1 border-b-2 font-medium text-sm transition-all duration-200 ${
                activeTab === 'budgets'
                  ? 'border-blue-500 text-blue-600'
                  : 'border-transparent text-gray-500 hover:text-gray-700 hover:border-gray-300'
              }`}
              onClick={() => setActiveTab('budgets')}
            >
              Budget Tracker
            </button>
          </div>
        </div>

        {/* Tab Content */}
        <div>
          {activeTab === 'expenses' ? (
            <Card className="rounded-2xl shadow-lg hover:shadow-xl transition-all duration-200 overflow-hidden">
              <CardTitle className="font-bold text-lg px-6 pt-6">Recent Expenses</CardTitle>
              <CardContent className="p-6">
                <div className="mb-6 grid grid-cols-1 gap-4 sm:grid-cols-2 lg:grid-cols-3">
                  <div className="sm:col-span-2 lg:col-span-1">
                    <label htmlFor="expense-search" className="mb-1 block text-sm font-medium text-gray-700">
                      Search notes
                    </label>
                    <input
                      id="expense-search"
                      type="search"
                      value={searchQuery}
                      onChange={event => setSearchQuery(event.target.value)}
                      placeholder="Search expense notes"
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="expense-category-filter" className="mb-1 block text-sm font-medium text-gray-700">
                      Category
                    </label>
                    <select
                      id="expense-category-filter"
                      value={selectedCategory}
                      onChange={event => setSelectedCategory(event.target.value as Category | '')}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="">All Categories</option>
                      {categories.map(category => <option key={category} value={category}>{category}</option>)}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="expense-start-date" className="mb-1 block text-sm font-medium text-gray-700">
                      Start date
                    </label>
                    <input
                      id="expense-start-date"
                      type="date"
                      value={startDate}
                      onChange={event => setStartDate(event.target.value)}
                      aria-describedby={hasInvalidDateRange ? 'expense-date-range-error' : undefined}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="expense-end-date" className="mb-1 block text-sm font-medium text-gray-700">
                      End date
                    </label>
                    <input
                      id="expense-end-date"
                      type="date"
                      value={endDate}
                      onChange={event => setEndDate(event.target.value)}
                      aria-describedby={hasInvalidDateRange ? 'expense-date-range-error' : undefined}
                      className="w-full rounded-lg border border-gray-300 px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    />
                  </div>
                  <div>
                    <label htmlFor="expense-sort-field" className="mb-1 block text-sm font-medium text-gray-700">
                      Sort by
                    </label>
                    <select
                      id="expense-sort-field"
                      value={sortField}
                      onChange={event => setSortField(event.target.value as typeof sortField)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="date">Date</option>
                      <option value="amount">Amount</option>
                      <option value="notes">Notes</option>
                    </select>
                  </div>
                  <div>
                    <label htmlFor="expense-sort-direction" className="mb-1 block text-sm font-medium text-gray-700">
                      Sort direction
                    </label>
                    <select
                      id="expense-sort-direction"
                      value={sortDirection}
                      onChange={event => setSortDirection(event.target.value as typeof sortDirection)}
                      className="w-full rounded-lg border border-gray-300 bg-white px-3 py-2 text-sm text-gray-900 focus:outline-none focus:ring-2 focus:ring-blue-500 focus:border-blue-500"
                    >
                      <option value="asc">Ascending</option>
                      <option value="desc">Descending</option>
                    </select>
                  </div>
                </div>
                {hasInvalidDateRange && (
                  <p id="expense-date-range-error" role="alert" className="mb-4 text-sm text-red-700">
                    Start date must be on or before end date.
                  </p>
                )}
                <div className="mb-4 flex flex-col gap-3 sm:flex-row sm:items-center sm:justify-between">
                  <button
                    type="button"
                    onClick={clearFilters}
                    disabled={!hasActiveFilters}
                    className="self-start rounded-lg px-3 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:text-gray-400 disabled:hover:bg-transparent"
                  >
                    Clear filters
                  </button>
                  <div className="flex flex-col gap-2 sm:flex-row">
                    <button
                      type="button"
                      onClick={() => exportExpenses('all')}
                      disabled={expenses.length === 0}
                      className="rounded-lg border border-blue-600 px-4 py-2 text-sm font-medium text-blue-700 hover:bg-blue-50 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:border-gray-300 disabled:text-gray-400"
                    >
                      Export all expenses
                    </button>
                    <button
                      type="button"
                      onClick={() => exportExpenses('filtered')}
                      disabled={visibleExpenses.length === 0}
                      className="rounded-lg bg-blue-600 px-4 py-2 text-sm font-medium text-white hover:bg-blue-700 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-blue-500 disabled:cursor-not-allowed disabled:bg-gray-300"
                    >
                      Export filtered expenses
                    </button>
                  </div>
                </div>
                {expenses.length === 0 && (
                  <p className="mb-4 text-sm text-gray-500" role="status">
                    No expenses are available to export yet.
                  </p>
                )}
                {exportFeedback && (
                  <p
                    className={`mb-4 text-sm ${exportFeedback.type === 'success' ? 'text-green-700' : 'text-red-700'}`}
                    role={exportFeedback.type === 'error' ? 'alert' : 'status'}
                    aria-live="polite"
                  >
                    {exportFeedback.message}
                  </p>
                )}
                <ExpenseList
                  expenses={visibleExpenses}
                  hasExpenses={expenses.length > 0}
                  onEdit={openExpenseEditor}
                />
              </CardContent>
            </Card>
          ) : (
            <div className="hover:shadow-xl transition-all duration-200">
              <BudgetTracker budgets={budgets} />
            </div>
          )}
        </div>
      </div>
      {expenseToEdit && (
        <div
          className="fixed inset-0 z-50 flex items-center justify-center bg-gray-900/50 p-4"
          onMouseDown={event => {
            if (!isEditSubmittingRef.current && event.target === event.currentTarget) {
              setExpenseToEdit(null);
            }
          }}
        >
          <div
            role="dialog"
            aria-modal="true"
            aria-labelledby="edit-expense-title"
            tabIndex={-1}
            ref={dialogRef}
            className="max-h-[90vh] w-full max-w-2xl overflow-y-auto rounded-2xl bg-white p-6 shadow-2xl sm:p-8"
          >
            <div className="mb-6 flex items-center justify-between">
              <h2 id="edit-expense-title" className="text-xl font-bold text-gray-900">
                Edit Expense
              </h2>
              <button
                type="button"
                aria-label="Close edit expense dialog"
                disabled={isEditSubmitting}
                onClick={closeExpenseEditor}
                className="rounded-lg p-2 text-gray-500 transition-colors hover:bg-gray-100 hover:text-gray-800"
              >
                <X size={20} />
              </button>
            </div>
            <ExpenseForm
              key={expenseToEdit.id}
              expense={expenseToEdit}
              onCancel={closeExpenseEditor}
              onSuccess={() => setExpenseToEdit(null)}
              onSubmittingChange={handleEditSubmittingChange}
            />
          </div>
        </div>
      )}
    </div>
  );
};

export default Dashboard;