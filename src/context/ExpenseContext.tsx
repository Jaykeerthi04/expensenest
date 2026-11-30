import React, { createContext, useContext, useState, useEffect, ReactNode } from 'react';
import { Expense, NewExpense, Category, Budget, Period } from '../types';
import { CATEGORY_COLORS, DEFAULT_BUDGETS } from '../constants';
import Toast from '../components/ui/Toast';
import config from '../config';
import { expireSession, SESSION_AUTHENTICATED_EVENT } from '../utils/session';

interface ExpenseContextType {
  expenses: Expense[];
  addExpense: (expense: NewExpense) => Promise<boolean>;
  deleteExpense: (id: string) => void;
  updateExpense: (expense: Expense) => Promise<boolean>;
  clearExpenses: () => Promise<boolean>;
  totalExpenses: number;
  selectedPeriod: Period;
  setSelectedPeriod: (period: Period) => void;
  budgets: Budget[];
  setBudgets: React.Dispatch<React.SetStateAction<Budget[]>>;
  isLoading: boolean;
  loadError: { message: string; retryable: boolean } | null;
  retryLoadingExpenses: () => void;
  isClearing: boolean;
}

interface ToastMessage {
  message: string;
  type: 'success' | 'warning' | 'error';
}

interface ExpenseApiResponse {
  _id: string;
  amount: number;
  category: Category;
  date: string;
  notes?: string;
}

const isCategory = (value: unknown): value is Category =>
  typeof value === 'string' && Object.prototype.hasOwnProperty.call(CATEGORY_COLORS, value);

const toExpense = (value: unknown): Expense => {
  if (
    typeof value !== 'object' ||
    value === null ||
    !('_id' in value) ||
    !('amount' in value) ||
    !('category' in value) ||
    !('date' in value) ||
    typeof value._id !== 'string' ||
    typeof value.amount !== 'number' ||
    !isCategory(value.category) ||
    typeof value.date !== 'string' ||
    ('notes' in value && typeof value.notes !== 'undefined' && typeof value.notes !== 'string')
  ) {
    throw new Error('Invalid expense response');
  }

  const apiExpense: ExpenseApiResponse = {
    _id: value._id,
    amount: value.amount,
    category: value.category,
    date: value.date,
    notes: 'notes' in value && typeof value.notes === 'string' ? value.notes : ''
  };

  return {
    id: apiExpense._id,
    amount: apiExpense.amount,
    category: apiExpense.category,
    date: apiExpense.date ? new Date(apiExpense.date).toISOString().split('T')[0] : '',
    notes: apiExpense.notes ?? ''
  };
};

const ExpenseContext = createContext<ExpenseContextType | undefined>(undefined);

export const useExpenses = () => {
  const context = useContext(ExpenseContext);
  if (!context) {
    throw new Error('useExpenses must be used within an ExpenseProvider');
  }
  return context;
};

interface ExpenseProviderProps {
  children: ReactNode;
}

export const ExpenseProvider = ({ children }: ExpenseProviderProps) => {
  const [expenses, setExpenses] = useState<Expense[]>([]);
  const [selectedPeriod, setSelectedPeriod] = useState<Period>('Monthly');
  const [toast, setToast] = useState<ToastMessage | null>(null);
  const [isLoading, setIsLoading] = useState(true);
  const [loadError, setLoadError] = useState<{ message: string; retryable: boolean } | null>(null);
  const [loadAttempt, setLoadAttempt] = useState(0);
  const [isClearing, setIsClearing] = useState(false);
  const clearingRef = React.useRef(false);
  
  // Calculate spent amounts for each category based on current expenses
  const calculateSpentAmounts = (currentExpenses: Expense[], budgetLimits: Budget[]) => {
    const spentByCategory = {} as Record<Category, number>;
    
    // Initialize spent amounts to 0
    budgetLimits.forEach(budget => {
      spentByCategory[budget.category] = 0;
    });
    
    // Calculate total spent for each category
    currentExpenses.forEach(expense => {
      spentByCategory[expense.category] = (spentByCategory[expense.category] || 0) + expense.amount;
    });
    
    // Update budgets with calculated spent amounts
    return budgetLimits.map(budget => ({
      ...budget,
      spent: spentByCategory[budget.category] || 0
    }));
  };

  const [budgets, setBudgets] = useState<Budget[]>(() => {
    try {
      const savedBudgets = localStorage.getItem('budgets');
      const loadedBudgets = savedBudgets ? JSON.parse(savedBudgets) : DEFAULT_BUDGETS;
      
      // Calculate actual spent amounts based on current expenses
      return calculateSpentAmounts(expenses, loadedBudgets);
    } catch (error) {
      console.error('Error loading budgets:', error);
      return calculateSpentAmounts(expenses, DEFAULT_BUDGETS);
    }
  });

  // Fetch expenses from backend on mount
  useEffect(() => {
    const fetchExpenses = async () => {
      try {
        setIsLoading(true);
        setLoadError(null);
        const token = localStorage.getItem('token');
        
        if (!token) {
          // User not logged in, start with empty expenses
          setExpenses([]);
          return;
        }

        const response = await fetch(`${config.API_URL}/api/expenses`, {
          method: 'GET',
          headers: {
            'Authorization': `Bearer ${token}`,
            'Content-Type': 'application/json'
          }
        });

        if (!response.ok) {
          if (response.status === 401) {
            expireSession();
            setExpenses([]);
            setLoadError(null);
            return;
          }
          throw new Error('Failed to fetch expenses');
        }

        const data: unknown = await response.json();
        if (!Array.isArray(data)) {
          throw new Error('Invalid expenses response');
        }
        const formattedExpenses = data.map(toExpense);
        setExpenses(formattedExpenses);
      } catch (error) {
        console.error('Error fetching expenses:', error);
        setLoadError({ message: 'Failed to load expenses. Please try again.', retryable: true });
        setToast({
          message: 'Failed to load expenses. Please try again.',
          type: 'error'
        });
        setExpenses([]);
      } finally {
        setIsLoading(false);
      }
    };

    fetchExpenses();
  }, [loadAttempt]);

  useEffect(() => {
    const handleSessionAuthenticated = () => setLoadAttempt(attempt => attempt + 1);
    window.addEventListener(SESSION_AUTHENTICATED_EVENT, handleSessionAuthenticated);
    return () => window.removeEventListener(SESSION_AUTHENTICATED_EVENT, handleSessionAuthenticated);
  }, []);

  const retryLoadingExpenses = () => setLoadAttempt(attempt => attempt + 1);

  // Save budgets to localStorage whenever they change
  useEffect(() => {
    try {
      localStorage.setItem('budgets', JSON.stringify(budgets));
    } catch (error) {
      console.error('Error saving budgets:', error);
    }
  }, [budgets]);

  // Recalculate budget spent amounts when expenses change
  useEffect(() => {
    setBudgets(currentBudgets => calculateSpentAmounts(expenses, currentBudgets));
  }, [expenses]);

  const checkBudgetExceeded = (newExpense: Expense) => {
    const budget = budgets.find(b => b.category === newExpense.category);
    if (budget) {
      const newSpent = budget.spent + newExpense.amount;
      if (newSpent > budget.limit) {
        setToast({
          message: `Budget exceeded for ${newExpense.category}! You are ₹${(newSpent - budget.limit).toFixed(2)} over the limit.`,
          type: 'error'
        });
      } else if (newSpent > budget.limit * 0.9) {
        setToast({
          message: `Warning: ${newExpense.category} budget is at ${((newSpent / budget.limit) * 100).toFixed(1)}%`,
          type: 'warning'
        });
      }
    }
  };

  const addExpense = async (expenseData: NewExpense): Promise<boolean> => {
    try {
      // Client-side validation before API call
      if (!expenseData.amount || expenseData.amount <= 0) {
        setToast({
          message: 'Amount must be greater than 0',
          type: 'error'
        });
        return false;
      }

      if (!expenseData.category || expenseData.category.trim() === '') {
        setToast({
          message: 'Category is required',
          type: 'error'
        });
        return false;
      }

      if (!expenseData.date || expenseData.date.trim() === '') {
        setToast({
          message: 'Date is required',
          type: 'error'
        });
        return false;
      }

      const token = localStorage.getItem('token');
      if (!token) {
        setToast({
          message: 'Please log in to add expenses',
          type: 'error'
        });
        return false;
      }

      const response = await fetch(`${config.API_URL}/api/expenses`, {
        method: 'POST',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(expenseData)
      });

      if (response.status === 401) {
        expireSession();
        return false;
      }

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to add expense');
      }

      const newExpense: unknown = await response.json();
      const formattedExpense = toExpense(newExpense);
      
      setExpenses(prevExpenses => [...prevExpenses, formattedExpense]);
      checkBudgetExceeded(formattedExpense);
      setToast({
        message: 'Expense added successfully',
        type: 'success'
      });
      return true;
    } catch (error) {
      console.error('Error adding expense:', error);
      setToast({
        message: error instanceof Error ? error.message : 'Could not add expense. Please try again.',
        type: 'error'
      });
      return false;
    }
  };

  const deleteExpense = async (id: string) => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        setToast({
          message: 'Please log in to delete expenses',
          type: 'error'
        });
        return;
      }

      const response = await fetch(`${config.API_URL}/api/expenses/${id}`, {
        method: 'DELETE',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        }
      });

      if (response.status === 401) {
        expireSession();
        return;
      }

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to delete expense');
      }

      setExpenses(prevExpenses => prevExpenses.filter(expense => expense.id !== id));
      setToast({
        message: 'Expense deleted successfully',
        type: 'success'
      });
    } catch (error) {
      console.error('Error deleting expense:', error);
      setToast({
        message: error instanceof Error ? error.message : 'Failed to delete expense',
        type: 'error'
      });
    }
  };

  const clearExpenses = async (): Promise<boolean> => {
    if (clearingRef.current) return false;

    const token = localStorage.getItem('token');
    if (!token) {
      setToast({
        message: 'Please log in to clear expenses',
        type: 'error'
      });
      return false;
    }

    clearingRef.current = true;
    setIsClearing(true);

    const deletedIds = new Set<string>();
    const failedIds: string[] = [];

    try {
      for (const expense of expenses) {
        try {
          const response = await fetch(`${config.API_URL}/api/expenses/${expense.id}`, {
            method: 'DELETE',
            headers: {
              'Authorization': `Bearer ${token}`,
              'Content-Type': 'application/json'
            }
          });

          if (response.status === 401) {
            expireSession();
            failedIds.push(expense.id);
            break;
          }

          if (!response.ok) {
            failedIds.push(expense.id);
            console.error(`Failed to delete expense ${expense.id}: HTTP ${response.status}`);
            continue;
          }

          deletedIds.add(expense.id);
        } catch (error) {
          failedIds.push(expense.id);
          console.error(`Network error deleting expense ${expense.id}:`, error);
        }
      }

      const remainingExpenses = expenses.filter(expense => !deletedIds.has(expense.id));
      setExpenses(remainingExpenses);

      if (failedIds.length > 0) {
        setBudgets(currentBudgets => calculateSpentAmounts(remainingExpenses, currentBudgets));
        setToast({
          message: `Could not delete ${failedIds.length} expense${failedIds.length === 1 ? '' : 's'}. Successfully deleted expenses were removed; remaining expenses are still shown. Please try again.`,
          type: 'error'
        });
        return false;
      }

      setBudgets(DEFAULT_BUDGETS.map(budget => ({ ...budget, spent: 0 })));
      localStorage.removeItem('budgets');
      setToast({
        message: 'All expenses and budget settings were cleared successfully',
        type: 'success'
      });
      return true;
    } finally {
      clearingRef.current = false;
      setIsClearing(false);
    }
  };

  const updateExpense = async (updatedExpense: Expense): Promise<boolean> => {
    try {
      const token = localStorage.getItem('token');
      if (!token) {
        setToast({
          message: 'Please log in to update expenses',
          type: 'error'
        });
        return false;
      }

      const response = await fetch(`${config.API_URL}/api/expenses/${updatedExpense.id}`, {
        method: 'PUT',
        headers: {
          'Authorization': `Bearer ${token}`,
          'Content-Type': 'application/json'
        },
        body: JSON.stringify(updatedExpense)
      });

      if (response.status === 401) {
        expireSession();
        return false;
      }

      if (!response.ok) {
        const error = await response.json();
        throw new Error(error.message || 'Failed to update expense');
      }

      const serverExpense: unknown = await response.json();
      const formattedExpense = toExpense(serverExpense);
      if (formattedExpense.id !== updatedExpense.id) {
        throw new Error('Updated expense response did not match the requested expense');
      }

      setExpenses(currentExpenses => 
        currentExpenses.map(expense => 
          expense.id === formattedExpense.id ? formattedExpense : expense
        )
      );
      setToast({
        message: 'Expense updated successfully',
        type: 'success'
      });
      return true;
    } catch (error) {
      console.error('Error updating expense:', error);
      setToast({
        message: error instanceof Error ? error.message : 'Failed to update expense',
        type: 'error'
      });
      return false;
    }
  };

  const totalExpenses = expenses.reduce((sum, expense) => sum + expense.amount, 0);

  return (
    <ExpenseContext.Provider value={{
      expenses,
      addExpense,
      deleteExpense,
      updateExpense,
      clearExpenses,
      totalExpenses,
      selectedPeriod,
      setSelectedPeriod,
      budgets,
      setBudgets,
      isLoading,
      loadError,
      retryLoadingExpenses,
      isClearing,
    }}>
      {children}
      {toast && (
        <Toast
          message={toast.message}
          type={toast.type}
          onClose={() => setToast(null)}
        />
      )}
    </ExpenseContext.Provider>
  );
};