import React, { useState } from 'react';
import { X, Receipt } from 'lucide-react';
import { useToast } from './Toast';
import { api } from '../services/api';
import { StyledSelect } from './StyledSelect';
import { ButtonSpinner } from './LoadingStates';

interface ExpenseModalProps {
  propertyId: number;
  onClose: () => void;
  onSuccess: () => void;
}

export const ExpenseModal: React.FC<ExpenseModalProps> = ({ propertyId, onClose, onSuccess }) => {
  const { showToast } = useToast();
  const [loading, setLoading] = useState(false);

  const [form, setForm] = useState({
    category: 'Electricity',
    amount: 1500,
    date: new Date().toISOString().slice(0, 10),
    note: '',
  });

  const categories = [
    'Electricity',
    'Water',
    'Wi-Fi',
    'Maintenance',
    'Cleaning',
    'Food / supplies',
    'Staff Salary',
    'Property Tax / Rent',
    'Other',
  ];

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (form.amount <= 0 || !form.note.trim()) {
      showToast('Amount and description note are required', 'error');
      return;
    }

    setLoading(true);
    try {
      await api.addExpense(propertyId, {
        category: form.category,
        amount: Number(form.amount),
        date: form.date,
        note: form.note.trim(),
      });
      showToast(`Expense of ₹${form.amount} for ${form.category} recorded!`);
      onSuccess();
      onClose();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-end sm:items-center justify-center p-0 sm:p-4 bg-slate-900/60 backdrop-blur-sm">
      <div className="bg-white rounded-t-3xl sm:rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden max-h-[92vh] flex flex-col">
        <div className="flex items-center justify-between px-5 py-3.5 sm:px-6 sm:py-4 border-b border-slate-100 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-brand-50 text-brand-700 rounded-lg">
              <Receipt className="w-5 h-5" />
            </span>
            <h3 className="font-bold text-slate-800">Add Operating Expense</h3>
          </div>
          <button onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-5 h-5" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-5 pb-[calc(1.25rem+env(safe-area-inset-bottom))] sm:p-6 space-y-4 overflow-y-auto" aria-busy={loading}>
          <div className="grid grid-cols-2 gap-4">
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Category *
              </label>
              <StyledSelect
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-brand-500"
                value={form.category}
                onValueChange={(category) => setForm({ ...form, category })}
              >
                {categories.map((c) => (
                  <option key={c} value={c}>
                    {c}
                  </option>
                ))}
              </StyledSelect>
            </div>
            <div>
              <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
                Amount (₹) *
              </label>
              <input
                type="number"
                min="1"
                step="50"
                required
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-brand-500"
                value={form.amount}
                onChange={(e) => setForm({ ...form, amount: Number(e.target.value) })}
              />
            </div>
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">Date *</label>
            <input
              type="date"
              required
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-brand-500"
              value={form.date}
              onChange={(e) => setForm({ ...form, date: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-xs font-bold text-slate-700 uppercase mb-1">
              Description / Vendor Note *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. EB Bill Plot 42 / Wi-Fi Airtel Recharge"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-sm font-semibold text-slate-800 focus:ring-2 focus:ring-brand-500"
              value={form.note}
              onChange={(e) => setForm({ ...form, note: e.target.value })}
            />
          </div>

          <div className="flex flex-col-reverse sm:flex-row sm:items-center sm:justify-end gap-2 sm:gap-3 pt-4 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="w-full sm:w-auto px-4 py-2.5 sm:py-2 rounded-xl text-sm font-semibold text-slate-600 hover:text-slate-800 hover:bg-slate-100 sm:hover:bg-transparent"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={loading}
              className="w-full sm:w-auto px-5 py-2.5 sm:py-2 text-sm font-bold text-white bg-brand-600 hover:bg-brand-700 rounded-xl shadow-sm transition disabled:opacity-50"
            >
              {loading ? <ButtonSpinner label="Saving Expense..." /> : 'Add Expense'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
