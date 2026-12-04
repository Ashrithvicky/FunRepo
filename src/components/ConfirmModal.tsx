import React, { useEffect } from 'react';
import { AlertTriangle, CheckCircle2, X } from 'lucide-react';
import { ButtonSpinner } from './LoadingStates';

interface ConfirmModalProps {
  title: string;
  message: string;
  confirmLabel: string;
  cancelLabel?: string;
  variant?: 'primary' | 'amber' | 'danger' | 'emerald';
  loading?: boolean;
  onConfirm: () => void;
  onClose: () => void;
}

export const ConfirmModal: React.FC<ConfirmModalProps> = ({
  title,
  message,
  confirmLabel,
  cancelLabel = 'Cancel',
  variant = 'primary',
  loading = false,
  onConfirm,
  onClose,
}) => {
  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !loading) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [loading, onClose]);

  const iconStyle =
    variant === 'danger'
      ? 'bg-rose-50 border-rose-200 text-rose-600'
      : variant === 'amber'
      ? 'bg-amber-50 border-amber-200 text-amber-600'
      : variant === 'emerald'
      ? 'bg-emerald-50 border-emerald-200 text-emerald-600'
      : 'bg-brand-50 border-brand-200 text-brand-600';

  const confirmBtnStyle =
    variant === 'danger'
      ? 'bg-rose-600 hover:bg-rose-700 text-white'
      : variant === 'amber'
      ? 'bg-amber-600 hover:bg-amber-700 text-white'
      : variant === 'emerald'
      ? 'bg-emerald-600 hover:bg-emerald-700 text-white'
      : 'bg-brand-600 hover:bg-brand-700 text-white';

  const Icon = variant === 'emerald' ? CheckCircle2 : AlertTriangle;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="confirm-modal-title"
      className="fixed inset-0 z-[90] flex items-center justify-center p-4 bg-slate-900/60"
      onClick={() => !loading && onClose()}
    >
      <div
        className="bg-white rounded-3xl shadow-2xl border border-slate-200 max-w-sm w-full p-5 text-center space-y-4 relative"
        onClick={(e) => e.stopPropagation()}
      >
        <button
          type="button"
          onClick={onClose}
          disabled={loading}
          aria-label="Close confirmation"
          className="absolute right-3.5 top-3.5 p-1 text-slate-400 hover:text-slate-600 rounded-lg disabled:opacity-40"
        >
          <X className="w-4 h-4" />
        </button>

        <div className={`mx-auto flex h-12 w-12 items-center justify-center rounded-2xl border ${iconStyle}`}>
          <Icon className="w-6 h-6" />
        </div>

        <div className="space-y-1.5">
          <h3 id="confirm-modal-title" className="text-base font-extrabold text-slate-900">
            {title}
          </h3>
          <p className="text-xs text-slate-600 leading-relaxed">{message}</p>
        </div>

        <div className="flex items-center gap-2 pt-1">
          <button
            type="button"
            onClick={onClose}
            disabled={loading}
            className="flex-1 py-2.5 rounded-xl text-xs font-bold text-slate-700 bg-slate-100 hover:bg-slate-200 transition disabled:opacity-50"
          >
            {cancelLabel}
          </button>
          <button
            type="button"
            onClick={onConfirm}
            disabled={loading}
            className={`flex-1 py-2.5 rounded-xl text-xs font-bold shadow-sm transition active:scale-95 disabled:opacity-60 ${confirmBtnStyle}`}
          >
            {loading ? <ButtonSpinner label="Processing..." /> : confirmLabel}
          </button>
        </div>
      </div>
    </div>
  );
};
