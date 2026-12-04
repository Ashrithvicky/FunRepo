import React, { useState } from 'react';
import { KeyRound, ShieldCheck, UserCheck, UserPlus, X } from 'lucide-react';
import { AdminAccount, AdminPermissions, AdminSignupRequest, Property } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { StyledSelect } from '../../components/StyledSelect';
import { ButtonSpinner } from '../../components/LoadingStates';

const DEFAULT_PERMS: AdminPermissions = {
  canEditRentDeposit: true,
  canDeleteRecords: true,
  canExportBackup: true,
};

function PermissionToggles({
  permissions,
  onChange,
}: {
  permissions: AdminPermissions;
  onChange: (next: AdminPermissions) => void;
}) {
  const items: { key: keyof AdminPermissions; title: string; hint: string }[] = [
    {
      key: 'canEditRentDeposit',
      title: 'Edit tenant monthly rent & deposit',
      hint: 'Allow overriding room rent or security deposit amounts',
    },
    {
      key: 'canDeleteRecords',
      title: 'Delete rooms, expenses & notices',
      hint: 'Allow permanent deletion of property operational records',
    },
    {
      key: 'canExportBackup',
      title: 'Export JSON backup archive',
      hint: 'Allow downloading full property data snapshots',
    },
  ];

  return (
    <div className="p-3 rounded-xl bg-slate-50 border border-slate-200 space-y-2.5">
      <span className="text-[10px] font-extrabold text-slate-500 uppercase tracking-wider flex items-center gap-1.5">
        <ShieldCheck className="w-3.5 h-3.5 text-brand-600" />
        Granular Admin Permissions
      </span>
      <div className="space-y-2">
        {items.map((item) => (
          <label
            key={item.key}
            className="flex items-start justify-between gap-3 p-2 rounded-lg bg-white border border-slate-200/80 cursor-pointer"
          >
            <div className="min-w-0">
              <span className="text-xs font-bold text-slate-800 block leading-tight">{item.title}</span>
              <span className="text-[10px] text-slate-500 block mt-0.5 leading-snug">{item.hint}</span>
            </div>
            <input
              type="checkbox"
              checked={permissions[item.key]}
              onChange={(e) => onChange({ ...permissions, [item.key]: e.target.checked })}
              className="mt-0.5 h-4 w-4 rounded border-slate-300 text-brand-600 focus:ring-brand-500 shrink-0"
            />
          </label>
        ))}
      </div>
    </div>
  );
}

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
  const [permissions, setPermissions] = useState<AdminPermissions>({ ...DEFAULT_PERMS });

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
        permissions,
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
              Assign Single PG (1 Admin → 1 PG)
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

          <PermissionToggles permissions={permissions} onChange={setPermissions} />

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

interface EditAdminModalProps {
  admin: AdminAccount;
  properties: Property[];
  onClose: () => void;
  onSuccess: () => void;
}

export const EditAdminModal: React.FC<EditAdminModalProps> = ({
  admin,
  properties,
  onClose,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [propertyId, setPropertyId] = useState(
    admin.assigned_property_id ? String(admin.assigned_property_id) : ''
  );
  const [permissions, setPermissions] = useState<AdminPermissions>({ ...admin.permissions });

  const activeProps = properties.filter(
    (p) => p.status !== 'archived' || p.id === admin.assigned_property_id
  );

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      await api.updateAdminAccount(admin.id, {
        propertyId: propertyId ? Number(propertyId) : null,
        permissions,
      });
      showToast(`Updated ${admin.name}'s assignment and permissions`);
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
              <ShieldCheck className="w-4 h-4" />
            </span>
            <div className="min-w-0">
              <h3 className="font-bold text-slate-900 text-sm truncate">{admin.name}</h3>
              <p className="text-[10px] text-slate-500 truncate">{admin.email}</p>
            </div>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3 overflow-y-auto" aria-busy={saving}>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              Assigned PG (1 Admin → 1 PG)
            </label>
            <StyledSelect
              value={propertyId}
              onValueChange={setPropertyId}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">Unassigned (No PG)</option>
              {activeProps.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                  {p.admin_id && p.admin_id !== admin.id ? ` (replaces ${p.admin_name})` : ''}
                </option>
              ))}
            </StyledSelect>
          </div>

          <PermissionToggles permissions={permissions} onChange={setPermissions} />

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
              {saving ? <ButtonSpinner label="Saving..." /> : 'Save Changes'}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
};

interface ResetAccessModalProps {
  admin: AdminAccount;
  onClose: () => void;
  onSuccess: () => void;
}

export const ResetAccessModal: React.FC<ResetAccessModalProps> = ({
  admin,
  onClose,
  onSuccess,
}) => {
  const { showToast } = useToast();
  const [saving, setSaving] = useState(false);
  const [password, setPassword] = useState('');

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.resetAdminAccess(admin.id, password.trim() || undefined);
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
        className="bg-white rounded-2xl shadow-2xl border border-slate-200 max-w-sm w-full overflow-hidden"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="flex items-center justify-between px-4 py-3 border-b border-slate-100 bg-slate-50">
          <div className="flex items-center gap-2">
            <span className="p-1.5 bg-amber-100 text-amber-700 rounded-lg">
              <KeyRound className="w-4 h-4" />
            </span>
            <h3 className="font-bold text-slate-900 text-sm">Reset Admin Access</h3>
          </div>
          <button type="button" onClick={onClose} className="p-1 text-slate-400 hover:text-slate-600 rounded-lg">
            <X className="w-4 h-4" />
          </button>
        </div>

        <form onSubmit={handleSubmit} className="p-4 space-y-3" aria-busy={saving}>
          <p className="text-xs text-slate-600 leading-relaxed">
            Revokes all active sessions for <strong>{admin.name}</strong> ({admin.email}) without touching any tenant, room, or payment data.
          </p>
          <div>
            <label className="block text-[11px] font-bold text-slate-700 uppercase mb-1">
              New Password (Optional)
            </label>
            <input
              type="password"
              minLength={6}
              placeholder="Leave blank to keep existing password"
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
            />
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
              {saving ? <ButtonSpinner label="Resetting..." /> : 'Reset Access'}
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
  const [permissions, setPermissions] = useState<AdminPermissions>({ ...DEFAULT_PERMS });

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setSaving(true);
    try {
      const res = await api.approveAdminSignupRequest(request.id, {
        propertyId: propertyId ? Number(propertyId) : null,
        permissions,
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
              Assign Single PG (1 Admin → 1 PG)
            </label>
            <StyledSelect
              value={propertyId}
              onValueChange={setPropertyId}
              className="w-full px-3 py-2 bg-white border border-slate-300 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            >
              <option value="">Approve without PG assignment</option>
              {activeProps.map((p) => (
                <option key={p.id} value={String(p.id)}>
                  {p.name}
                  {p.admin_name ? ` (replaces ${p.admin_name})` : ''}
                </option>
              ))}
            </StyledSelect>
          </div>

          <PermissionToggles permissions={permissions} onChange={setPermissions} />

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
