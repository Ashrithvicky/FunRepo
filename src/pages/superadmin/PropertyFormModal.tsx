import React, { useState } from 'react';
import { Building2, X } from 'lucide-react';
import { AdminAccount, Property } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { StyledSelect } from '../../components/StyledSelect';
import { ButtonSpinner } from '../../components/LoadingStates';

interface PropertyFormModalProps {
  editingProperty?: Property | null;
  admins: AdminAccount[];
  onClose: () => void;
  onSuccess: () => void;
}

export const PropertyFormModal: React.FC<PropertyFormModalProps> = ({
  editingProperty,
  admins,
  onClose,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);

  const [form, setForm] = useState({
    name: editingProperty?.name || '',
    address: editingProperty?.address || '',
    city: editingProperty?.city || '',
    phone: editingProperty?.phone || '',
    email: editingProperty?.email || '',
    upi_id: editingProperty?.upi_id || '',
    bank_account_name: editingProperty?.bank_account_name || '',
    bank_account_number: editingProperty?.bank_account_number || '',
    bank_ifsc: editingProperty?.bank_ifsc || '',
    adminId: editingProperty?.admin_id ? String(editingProperty.admin_id) : '',
  });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim()) {
      showToast('Property name is required', 'error');
      return;
    }

    setSaving(true);
    try {
      const payload = {
        name: form.name.trim(),
        address: form.address.trim(),
        city: form.city.trim(),
        phone: form.phone.trim(),
        email: form.email.trim(),
        upi_id: form.upi_id.trim(),
        bank_account_name: form.bank_account_name.trim(),
        bank_account_number: form.bank_account_number.trim(),
        bank_ifsc: form.bank_ifsc.trim().toUpperCase(),
        adminId: form.adminId ? Number(form.adminId) : null,
      };

      if (editingProperty) {
        await api.updateProperty(editingProperty.id, payload);
        showToast(`${form.name.trim()} updated successfully`);
      } else {
        await api.createProperty(payload);
        showToast(`${form.name.trim()} created successfully`);
      }
      onSuccess();
      onClose();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setSaving(false);
    }
  };

  return (
    <div className="fixed inset-0 z-50 flex items-center justify-center p-4 bg-slate-900/60" onClick={onClose}>
      <div
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-md w-full overflow-hidden max-h-[90vh] flex flex-col"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50 shrink-0">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-brand-100 text-brand-700 rounded-lg">
              <Building2 className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-900 text-sm">
              {editingProperty ? 'Edit PG Property' : 'Create New PG Property'}
            </h3>
          </div>
          <button
            type="button"
            onClick={onClose}
            className="p-1 text-slate-400 hover:text-slate-600 rounded-lg"
            aria-label="Close modal"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto" aria-busy={saving}>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Property / PG Name *
            </label>
            <input
              type="text"
              required
              placeholder="e.g. StayDesk Katpadi Residency"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                City
              </label>
              <input
                type="text"
                placeholder="e.g. Vellore"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                value={form.city}
                onChange={(e) => setForm({ ...form, city: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
                Phone Number
              </label>
              <input
                type="tel"
                placeholder="+91 98765 11111"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Address
            </label>
            <input
              type="text"
              placeholder="Street, Main Road, Landmark"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              value={form.address}
              onChange={(e) => setForm({ ...form, address: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Property Email
            </label>
            <input
              type="email"
              placeholder="branch@staydesk.in"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              value={form.email}
              onChange={(e) => setForm({ ...form, email: e.target.value })}
            />
          </div>

          {/* UPI & Bank Payment Details */}
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
            <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider block">
              UPI / Bank Payment Details
            </span>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">UPI ID</label>
              <input
                type="text"
                placeholder="e.g. staydesk@okaxis"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                value={form.upi_id}
                onChange={(e) => setForm({ ...form, upi_id: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 mb-1">
                Bank Account Holder Name
              </label>
              <input
                type="text"
                placeholder="Account name"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                value={form.bank_account_name}
                onChange={(e) => setForm({ ...form, bank_account_name: e.target.value })}
              />
            </div>
            <div className="grid grid-cols-2 gap-2">
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">
                  Account Number
                </label>
                <input
                  type="text"
                  placeholder="A/C number"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                  value={form.bank_account_number}
                  onChange={(e) => setForm({ ...form, bank_account_number: e.target.value })}
                />
              </div>
              <div>
                <label className="block text-[11px] font-bold text-slate-700 mb-1">IFSC Code</label>
                <input
                  type="text"
                  placeholder="e.g. HDFC0001234"
                  className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 uppercase focus:outline-none focus:ring-2 focus:ring-brand-500"
                  value={form.bank_ifsc}
                  onChange={(e) => setForm({ ...form, bank_ifsc: e.target.value })}
                />
              </div>
            </div>
          </div>

          {/* 1-to-1 Admin Assignment */}
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Appointed Admin (1 Admin per PG)
            </label>
            <StyledSelect
              value={form.adminId}
              onValueChange={(val) => setForm({ ...form, adminId: val })}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">Unassigned</option>
              {admins.map((a) => (
                <option key={a.id} value={String(a.id)}>
                  {a.name}
                  {a.assigned_property_id && a.assigned_property_id !== editingProperty?.id
                    ? ` (currently ${a.assigned_property_name})`
                    : ''}
                  {!a.is_active ? ' [Suspended]' : ''}
                </option>
              ))}
            </StyledSelect>
          </div>

          <div className="flex items-center gap-2 pt-2 border-t border-slate-100">
            <button
              type="button"
              onClick={onClose}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold text-slate-600 bg-slate-100 hover:bg-slate-200 transition"
            >
              Cancel
            </button>
            <button
              type="submit"
              disabled={saving}
              className="flex-1 py-2.5 rounded-xl text-xs font-bold text-white bg-brand-600 hover:bg-brand-700 shadow-sm transition active:scale-95 disabled:opacity-50"
            >
              {saving ? (
                <ButtonSpinner label={editingProperty ? 'Saving...' : 'Creating...'} />
              ) : editingProperty ? (
                'Save Property'
              ) : (
                'Create Property'
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
