import React, { useState } from 'react';
import { UserCheck, UserPlus, X } from 'lucide-react';
import { AdminSignupRequest, Property } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { StyledSelect } from '../../components/StyledSelect';
import { ButtonSpinner } from '../../components/LoadingStates';

interface AppointAdminModalProps {
  properties: Property[];
  onClose: () => void;
  onSuccess: () => void;
}

export const AppointAdminModal: React.FC<AppointAdminModalProps> = ({
  properties,
  onClose,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [form, setForm] = useState({
    name: '',
    email: '',
    phone: '',
    password: '',
    propertyId: '',
  });

  const activeProps = properties.filter((p) => p.status !== 'archived');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!form.name.trim() || !form.email.trim() || !form.password.trim()) {
      showToast('Name, email, and password are required', 'error');
      return;
    }

    setSaving(true);
    try {
      await api.createAdminAccount({
        name: form.name.trim(),
        email: form.email.trim(),
        phone: form.phone.trim(),
        password: form.password.trim(),
        propertyId: form.propertyId ? Number(form.propertyId) : null,
      });
      showToast(`Admin ${form.name.trim()} appointed successfully`);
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
              <UserPlus className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-900 text-sm">Appoint New Admin</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto" aria-busy={saving}>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Full Name *</label>
            <input
              type="text"
              required
              placeholder="e.g. Rajesh Sharma"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              value={form.name}
              onChange={(e) => setForm({ ...form, name: e.target.value })}
            />
          </div>

          <div className="grid grid-cols-2 gap-2.5">
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Email *</label>
              <input
                type="email"
                required
                placeholder="manager@staydesk.in"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                value={form.email}
                onChange={(e) => setForm({ ...form, email: e.target.value })}
              />
            </div>
            <div>
              <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Phone</label>
              <input
                type="tel"
                placeholder="9876543210"
                className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
                value={form.phone}
                onChange={(e) => setForm({ ...form, phone: e.target.value })}
              />
            </div>
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">Initial Password *</label>
            <input
              type="password"
              required
              minLength={6}
              placeholder="Minimum 6 characters"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              value={form.password}
              onChange={(e) => setForm({ ...form, password: e.target.value })}
            />
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Assign Single Property (1 Admin → 1 Property)
            </label>
            <StyledSelect
              value={form.propertyId}
              onValueChange={(val) => setForm({ ...form, propertyId: val })}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">Leave Unassigned</option>
              {activeProps.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                  {p.admin_name ? ` (currently ${p.admin_name})` : ''}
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
              {saving ? <ButtonSpinner label="Appointing..." /> : 'Appoint Admin'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ApproveSignupModalProps {
  request: AdminSignupRequest;
  properties: Property[];
  onClose: () => void;
  onSuccess: () => void;
}

export const ApproveSignupModal: React.FC<ApproveSignupModalProps> = ({
  request,
  properties,
  onClose,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const activeProps = properties.filter((p) => p.status !== 'archived');

  const initialMatched = activeProps.find(
    (p) =>
      String(p.id) === String(request.requested_property_id || '').trim() ||
      p.name.toLowerCase() === String(request.requested_property_id || '').trim().toLowerCase()
  );
  const [propertyId, setPropertyId] = useState(initialMatched ? String(initialMatched.id) : '');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.approveAdminSignupRequest(request.id, {
        propertyId: propertyId ? Number(propertyId) : null,
      });
      showToast(res.message);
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
            <span className="p-1.5 bg-emerald-100 text-emerald-700 rounded-lg">
              <UserCheck className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-900 text-sm">Approve Admin Request</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto" aria-busy={saving}>
          <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 text-xs space-y-1">
            <div className="font-bold text-slate-900">{request.name}</div>
            <div className="text-slate-600">{request.email} · {request.phone}</div>
            {request.requested_property_id && (
              <div className="text-[11px] text-brand-700 font-semibold">
                Requested Property ID: {request.requested_property_id}
              </div>
            )}
          </div>

          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Assign Single Property (1 Admin → 1 Property)
            </label>
            <StyledSelect
              value={propertyId}
              onValueChange={setPropertyId}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">Approve without property assignment</option>
              {activeProps.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                  {p.admin_name ? ` (replaces ${p.admin_name})` : ''}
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
              {saving ? <ButtonSpinner label="Approving..." /> : 'Approve & Appoint'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};
