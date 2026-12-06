import React, { useEffect, useState } from 'react';
import { BedDouble, IndianRupee, X } from 'lucide-react';
import { Property, SharingRentItem } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { ButtonSpinner, CardSkeleton } from '../../components/LoadingStates';

interface SharingRentModalProps {
  property: Property;
  onClose: () => void;
  onSuccess: () => void;
}

const getSharingLabel = (capacity: number) => `${capacity}-Sharing`;

export const SharingRentModal: React.FC<SharingRentModalProps> = ({
  property,
  onClose,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const [items, setItems] = useState<SharingRentItem[]>(property.sharing_rents || []);
  const [loading, setLoading] = useState(true);
  const [saving, setSaving] = useState(false);

  useEffect(() => {
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape' && !saving) onClose();
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [saving, onClose]);

  useEffect(() => {
    let mounted = true;
    api
      .getPropertySharingRents(property.id)
      .then((data) => {
        if (mounted) setItems(data);
      })
      .catch((err: any) => {
        if (mounted) showToast(err.message || 'Failed to load sharing types', 'error');
      })
      .finally(() => {
        if (mounted) setLoading(false);
      });
    return () => {
      mounted = false;
    };
  }, [property.id]);

  const handleRateChange = (capacity: number, raw: string) => {
    const parsed = raw === '' ? 0 : Math.max(0, Number(raw));
    setItems((prev) =>
      prev.map((item) =>
        item.capacity === capacity ? { ...item, rent_per_bed: parsed } : item
      )
    );
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (items.length === 0) {
      onClose();
      return;
    }

    setSaving(true);
    try {
      const res = await api.updatePropertySharingRents(
        property.id,
        items.map((item) => ({
          capacity: item.capacity,
          rentPerBed: Number(item.rent_per_bed) || 0,
        }))
      );
      showToast(res.message);
      onSuccess();
      onClose();
    } catch (err: any) {
      showToast(err.message || 'Failed to update sharing rents', 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-labelledby="sharing-rent-modal-title"
      className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60"
      onClick={() => !saving && onClose()}
    >
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2 min-w-0">
            <span className="p-1.5 bg-brand-100 text-brand-700 rounded-lg shrink-0">
              <IndianRupee className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 id="sharing-rent-modal-title" className="font-bold text-slate-900 text-sm truncate">
                Sharing Type Rent Rates
              </h3>
              <p className="text-[11px] text-slate-500 truncate">{property.name}</p>
            </div>
          </div>
          <button
            type="button"
            onClick={onClose}
            disabled={saving}
            aria-label="Close modal"
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto" aria-busy={loading || saving}>
          <p className="text-[11px] text-slate-600 leading-relaxed">
            Set the monthly rent per bed for each sharing type created in this property. Saving updates matching rooms and auto-fills rent when new rooms are added.
          </p>

          {loading && items.length === 0 ? (
            <div className="space-y-2">
              {Array.from({ length: 3 }).map((_, i) => (
                <CardSkeleton key={i} className="p-3" />
              ))}
            </div>
          ) : items.length === 0 ? (
            <div className="p-4 rounded-xl bg-slate-50 border border-slate-200 text-center space-y-1.5">
              <BedDouble className="w-6 h-6 text-slate-400 mx-auto" />
              <p className="text-xs font-bold text-slate-700">No sharing types created yet</p>
              <p className="text-[11px] text-slate-500">
                Open this property and add rooms first (e.g. 2-Sharing, 3-Sharing). All created sharing types will appear here.
              </p>
            </div>
          ) : (
            <div className="space-y-2.5">
              {items.map((item) => (
                <div
                  key={item.capacity}
                  className="p-3 rounded-xl bg-slate-50 border border-slate-200/80 flex items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <div className="font-bold text-xs text-slate-900">
                      {getSharingLabel(item.capacity)}
                    </div>
                    <div className="text-[10px] font-semibold text-slate-500 mt-0.5">
                      {item.room_count} room{item.room_count === 1 ? '' : 's'} created
                    </div>
                  </div>
                  <div className="w-32 shrink-0">
                    <label className="block text-[9px] font-bold text-slate-500 uppercase mb-0.5">
                      Rent / Bed (₹)
                    </label>
                    <input
                      type="number"
                      min="0"
                      step="100"
                      required
                      className="w-full px-2.5 py-1.5 bg-white border border-slate-300 rounded-lg text-xs font-bold text-slate-900 focus:outline-none focus:ring-2 focus:ring-brand-500"
                      value={item.rent_per_bed}
                      onChange={(e) => handleRateChange(item.capacity, e.target.value)}
                    />
                  </div>
                </div>
              ))}
            </div>
          )}

          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              Cancel
            </button>
            {items.length > 0 && (
              <button
                type="submit"
                disabled={saving}
                className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 shadow-sm transition active:scale-95 disabled:opacity-50"
              >
                {saving ? <ButtonSpinner label="Saving..." /> : 'Save Rent Rates'}
              </button>
            )}
          </div>
        </form>
      </div>
    </div>
  );
};
