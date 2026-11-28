import React, { useState } from 'react';
import { motion, AnimatePresence } from 'framer-motion';
import { Calendar, FileText, CheckCircle } from 'lucide-react';
import { Category, Expense } from '../types';
import { CATEGORY_COLORS } from '../constants';
import Button from './ui/Button';
import { useExpenses } from '../context/ExpenseContext';

interface ExpenseFormProps {
  expense?: Expense;
  onCancel?: () => void;
  onSuccess?: () => void;
  onSubmittingChange?: (isSubmitting: boolean) => void;
}

const dateInputValue = (value: string) => {
  const parsedDate = new Date(value);
  return Number.isNaN(parsedDate.getTime()) ? '' : parsedDate.toISOString().split('T')[0];
};

const ExpenseForm: React.FC<ExpenseFormProps> = ({
  expense,
  onCancel,
  onSuccess,
  onSubmittingChange
}) => {
  const { addExpense, updateExpense } = useExpenses();
  const [amount, setAmount] = useState<string>(expense ? String(expense.amount) : '');
  const [category, setCategory] = useState<Category>(expense?.category ?? 'Housing');
  const [date, setDate] = useState<string>(
    expense ? dateInputValue(expense.date) : new Date().toISOString().split('T')[0]
  );
  const [error, setError] = useState<string>('');
  const [notes, setNotes] = useState<string>(expense?.notes ?? '');
  const [showSuccess, setShowSuccess] = useState(false);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const submittingRef = React.useRef(false);
  const isEditing = Boolean(expense);

  const categoryOptions = Object.keys(CATEGORY_COLORS).map(cat => ({
    value: cat,
    label: cat
  }));

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (submittingRef.current) return;
    
    // Validate input
    if (!amount || isNaN(Number(amount)) || Number(amount) <= 0) {
      setError('Please enter a valid amount');
      return;
    }
    
    // Clear error if any
    setError('');
    
    submittingRef.current = true;
    setIsSubmitting(true);
    onSubmittingChange?.(true);
    try {
      const succeeded = expense
        ? await updateExpense({
            ...expense,
            amount: Number(amount),
            category,
            date,
            notes
          })
        : await addExpense({
            amount: Number(amount),
            category,
            date,
            notes
          });

      if (!succeeded) {
        if (isEditing) {
          setError('Could not update expense. Please try again.');
        }
        return;
      }

      if (isEditing) {
        onSuccess?.();
        return;
      }

      setShowSuccess(true);
      setTimeout(() => setShowSuccess(false), 3000);

      setAmount('');
      setCategory('Housing');
      setNotes('');
    } finally {
      submittingRef.current = false;
      setIsSubmitting(false);
      onSubmittingChange?.(false);
    }
  };

  return (
    <motion.form
      initial={{ opacity: 0, y: 10 }}
      animate={{ opacity: 1, y: 0 }}
      transition={{ duration: 0.3 }}
      onSubmit={handleSubmit}
      className="space-y-6"
    >
      <AnimatePresence>
        {showSuccess && (
          <motion.div
            initial={{ opacity: 0, scale: 0.9 }}
            animate={{ opacity: 1, scale: 1 }}
            exit={{ opacity: 0, scale: 0.9 }}
            className="bg-green-50 border-2 border-green-200 text-green-800 p-4 rounded-lg flex items-center space-x-2"
          >
            <CheckCircle size={20} />
            <span className="font-medium">Expense added successfully!</span>
          </motion.div>
        )}
      </AnimatePresence>

      {error && (
        <motion.div
          initial={{ opacity: 0, scale: 0.9 }}
          animate={{ opacity: 1, scale: 1 }}
          id="expense-form-error"
          role="alert"
          className="bg-red-50 border-2 border-red-200 text-red-800 p-4 rounded-lg font-medium"
        >
          {error}
        </motion.div>
      )}

      <div className="grid grid-cols-1 md:grid-cols-2 gap-6">
        {/* Amount Input */}
        <div>
          <label htmlFor="expense-amount" className="block text-sm font-medium text-gray-700 mb-2">
            Amount
          </label>
          <div className="relative">
            <div className="absolute left-4 top-3 text-gray-400 font-semibold text-lg">
              ₹
            </div>
            <input
              id="expense-amount"
              type="number"
              min="0.01"
              step="0.01"
              placeholder="0.00"
              value={amount}
              onChange={(e) => setAmount(e.target.value)}
              aria-invalid={error === 'Please enter a valid amount'}
              aria-describedby={error === 'Please enter a valid amount' ? 'expense-form-error' : undefined}
              required
              className="w-full pl-8 pr-4 py-2.5 border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
            />
          </div>
        </div>
        
        {/* Category Select */}
        <div>
          <label htmlFor="expense-category" className="block text-sm font-medium text-gray-700 mb-2">
            Category
          </label>
          <select
            id="expense-category"
            value={category}
            onChange={(e) => setCategory(e.target.value as Category)}
            required
            className="w-full px-4 py-2.5 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200 appearance-none bg-white"
            style={{
              backgroundImage: "url(\"data:image/svg+xml,%3Csvg xmlns='http://www.w3.org/2000/svg' viewBox='0 0 24 24' fill='none' stroke='currentColor' stroke-width='2' stroke-linecap='round' stroke-linejoin='round'%3E%3Cpolyline points='6 9 12 15 18 9'/%3E%3C/svg%3E\")",
              backgroundRepeat: 'no-repeat',
              backgroundPosition: 'right 0.7rem center',
              backgroundSize: '1.5em 1.5em',
              paddingRight: '2.5rem'
            }}
          >
            {categoryOptions.map(opt => (
              <option key={opt.value} value={opt.value}>
                {opt.label}
              </option>
            ))}
          </select>
        </div>
      </div>
      
      {/* Date Input */}
      <div>
        <label htmlFor="expense-date" className="block text-sm font-medium text-gray-700 mb-2">
          Date
        </label>
        <div className="relative">
          <div className="absolute left-4 top-3 text-gray-400">
            <Calendar size={20} />
          </div>
          <input
            id="expense-date"
            type="date"
            value={date}
            onChange={(e) => setDate(e.target.value)}
            required
            className="w-full pl-12 pr-4 py-2.5 border border-gray-300 rounded-lg text-gray-900 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
          />
        </div>
      </div>
      
      {/* Notes Input */}
      <div>
        <label htmlFor="expense-notes" className="block text-sm font-medium text-gray-700 mb-2">
          Notes (Optional)
        </label>
        <div className="relative">
          <div className="absolute left-4 top-3 text-gray-400">
            <FileText size={20} />
          </div>
          <input
            id="expense-notes"
            type="text"
            placeholder="Add notes about this expense"
            value={notes}
            onChange={(e) => setNotes(e.target.value)}
            className="w-full pl-12 pr-4 py-2.5 border border-gray-300 rounded-lg text-gray-900 placeholder-gray-400 focus:ring-2 focus:ring-blue-500 focus:border-blue-500 transition-all duration-200"
          />
        </div>
      </div>

      <motion.div
        whileHover={{ scale: 1.02 }}
        whileTap={{ scale: 0.98 }}
      >
        <Button 
          type="submit" 
          variant="primary" 
          fullWidth
          disabled={isSubmitting}
          className="mt-6 shadow-lg hover:scale-105 transition-all duration-200"
        >
          {isSubmitting
            ? (isEditing ? 'Saving Changes...' : 'Adding Expense...')
            : (isEditing ? 'Save Changes' : 'Add Expense')}
        </Button>
      </motion.div>
      {isEditing && onCancel && (
        <Button
          type="button"
          variant="outline"
          fullWidth
          disabled={isSubmitting}
          onClick={onCancel}
        >
          Cancel
        </Button>
      )}
    </motion.form>
  );
};

export default ExpenseForm;