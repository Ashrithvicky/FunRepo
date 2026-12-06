import React, { useState, useEffect, useRef } from 'react';
import { Property, ReminderTenant } from '../types';
import { formatRentPeriod } from '../utils/validation';
import { useToast } from './Toast';
import {
  Check,
  Edit2,
  MessageCircle,
  X,
} from 'lucide-react';

interface RemindAllModalProps {
  property: Property;
  period: string;
  unpaidTenants: ReminderTenant[];
  onClose: () => void;
}

const buildWhatsAppUrl = (phone: string, text: string) => {
  const digits = (phone || '').replace(/\D/g, '');
  const cleanPhone = digits.startsWith('91') ? digits : `91${digits}`;
  return `https://wa.me/${cleanPhone}?text=${encodeURIComponent(text)}`;
};

export const RemindAllModal: React.FC<RemindAllModalProps> = ({
  property,
  period,
  unpaidTenants,
  onClose,
}) => {
  const { showToast } = useToast();
  const formattedPeriod = formatRentPeriod(period, 'long');
  const [message, setMessage] = useState(
    `Hi, this is a gentle reminder to clear your pending rent for ${formattedPeriod} (${property.name}). Please pay at the earliest or share your transaction reference if already paid. Thank you!`
  );
  const [isEditingMessage, setIsEditingMessage] = useState(false);
  const textareaRef = useRef<HTMLTextAreaElement>(null);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [onClose]);

  const totalPending = unpaidTenants.reduce((sum, t) => sum + t.balance, 0);
  const formatCurrency = (n: number) =>
    new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n || 0);

  const handleToggleEditMessage = () => {
    if (!isEditingMessage) {
      setIsEditingMessage(true);
      setTimeout(() => {
        const el = textareaRef.current;
        if (el) {
          el.focus();
          el.setSelectionRange(el.value.length, el.value.length);
        }
      }, 0);
      return;
    }

    if (!message.trim()) {
      showToast('Reminder message cannot be empty', 'error');
      return;
    }
    setMessage((prev) => prev.trim());
    setIsEditingMessage(false);
  };

  const handleRemindAll = async () => {
    const trimmed = message.trim();
    if (!trimmed) {
      showToast('Reminder message cannot be empty', 'error');
      return;
    }

    let openedCount = 0;
    let blockedCount = 0;

    for (const t of unpaidTenants) {
      const win = window.open(buildWhatsAppUrl(t.phone, trimmed), '_blank');
      if (win) {
        win.opener = null;
        openedCount += 1;
      } else {
        blockedCount += 1;
      }
    }

    try {
      await navigator.clipboard.writeText(trimmed);
    } catch {
      // ignore clipboard errors if permission denied
    }

    if (blockedCount === 0) {
      showToast(`Opened WhatsApp reminder for all ${openedCount} unpaid tenant(s).`);
    } else if (openedCount > 0) {
      showToast(
        `Opened ${openedCount} chat(s); browser blocked ${blockedCount} extra popup(s). Allow popups for bulk open or use Copy Message.`,
        'info'
      );
    } else {
      showToast(
        'Browser blocked opening multiple popups. Allow popups for this site or use Copy Message.',
        'info'
      );
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="remind-all-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60"
      onClick={onClose}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3.5 border-b border-slate-100 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 bg-brand-100 text-brand-700 rounded-lg shrink-0">
              <MessageCircle className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 id="remind-all-title" className="font-bold text-slate-900 text-sm truncate">
                Remind All Unpaid Tenants
              </h3>
              <p className="text-[11px] text-slate-500 truncate">
                {formattedPeriod} · {unpaidTenants.length} tenant(s) · Total {formatCurrency(totalPending)}
              </p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label="Close modal"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="p-4 space-y-3.5 overflow-y-auto">
          <div>
            <label
              htmlFor="common-reminder-message"
              className="block text-[11px] font-bold text-slate-700 uppercase tracking-wider mb-1"
            >
              Common Reminder Message ({formattedPeriod})
            </label>
            <textarea
              ref={textareaRef}
              id="common-reminder-message"
              rows={4}
              readOnly={!isEditingMessage}
              value={message}
              onChange={(e) => setMessage(e.target.value)}
              className={`w-full px-3 py-2 rounded-xl text-xs font-medium text-slate-800 leading-relaxed resize-none border transition focus:outline-none ${
                isEditingMessage
                  ? 'bg-white border-brand-400 ring-2 ring-brand-500/20'
                  : 'bg-slate-50 border-slate-200 cursor-default'
              }`}
            />
          </div>

          <div className="grid grid-cols-2 gap-2">
            <button
              type="button"
              onClick={handleToggleEditMessage}
              className={`inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl font-bold text-xs transition active:scale-95 ${
                isEditingMessage
                  ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200'
                  : 'bg-slate-100 hover:bg-slate-200 text-slate-800'
              }`}
            >
              {isEditingMessage ? (
                <>
                  <Check className="w-3.5 h-3.5 shrink-0" />
                  <span>Save Message</span>
                </>
              ) : (
                <>
                  <Edit2 className="w-3.5 h-3.5 shrink-0" />
                  <span>Edit Message</span>
                </>
              )}
            </button>
            <button
              type="button"
              onClick={handleRemindAll}
              className="inline-flex items-center justify-center gap-1.5 py-2.5 px-3 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition active:scale-95"
            >
              <MessageCircle className="w-3.5 h-3.5 shrink-0" />
              <span>Remind All</span>
            </button>
          </div>
        </div>
      </div>
    </div>
  );
};
