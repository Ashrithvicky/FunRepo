import React, { useState, useEffect } from 'react';
import { Property, Tenant } from '../../types';
import { api } from '../../services/api';
import { useToast } from '../../components/Toast';
import { CardSkeleton, InlineSpinner } from '../../components/LoadingStates';
import { Search, Plus, Edit2, LogOut, RotateCcw, KeyRound } from 'lucide-react';

interface TenantsViewProps {
  property: Property;
  onOpenAddTenant: () => void;
  onEditTenant: (tenant: Tenant) => void;
}

export const TenantsView: React.FC<TenantsViewProps> = ({
  property,
  onOpenAddTenant,
  onEditTenant,
}) => {
  const { showToast } = useToast();
  const [tenants, setTenants] = useState<Tenant[]>([]);
  const [loading, setLoading] = useState(true);
  const [actioningTenantId, setActioningTenantId] = useState<number | null>(null);
  const [statusFilter, setStatusFilter] = useState<'active' | 'checkedout' | 'all'>('active');
  const [search, setSearch] = useState('');

  const loadTenants = async () => {
    try {
      const data = await api.getTenants(property.id, statusFilter, search);
      setTenants(data);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    setLoading(true);
  }, [property.id, statusFilter]);

  useEffect(() => {
    loadTenants();
  }, [property.id, statusFilter, search]);

  const handleCheckout = async (tenant: Tenant) => {
    if (
      !confirm(
        `Check out ${tenant.name}? This will free Bed ${tenant.bed_number} in Room ${tenant.room_number}. Their financial and stay records will be permanently retained.`
      )
    ) {
      return;
    }
    setActioningTenantId(tenant.id);
    try {
      await api.checkoutTenant(tenant.id);
      showToast(`${tenant.name} has been checked out. Bed is now available.`);
      loadTenants();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActioningTenantId(null);
    }
  };

  const handleRestore = async (tenant: Tenant) => {
    if (!confirm(`Restore ${tenant.name} to active status? (Requires original bed to be vacant)`)) {
      return;
    }
    setActioningTenantId(tenant.id);
    try {
      await api.restoreTenant(tenant.id);
      showToast(`${tenant.name} restored to active status!`);
      loadTenants();
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActioningTenantId(null);
    }
  };

  const handleResetPassword = async (tenant: Tenant) => {
    if (!confirm(`Reset ${tenant.name}'s portal password? Their current sessions will be signed out.`)) {
      return;
    }
    setActioningTenantId(tenant.id);
    try {
      const result = await api.resetTenantPassword(tenant.id);
      showToast(`${result.message} Temporary password: ${result.temporaryPassword} (shown only once)`);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setActioningTenantId(null);
    }
  };

  const formatCurrency = (n: number) => {
    return new Intl.NumberFormat('en-IN', {
      style: 'currency',
      currency: 'INR',
      maximumFractionDigits: 0,
    }).format(n || 0);
  };

  return (
    <div className="space-y-4">
      {/* Top Header */}
      <div className="flex items-center justify-between gap-3">
        <div className="min-w-0">
          <h1 className="text-lg font-black text-slate-900 tracking-tight">Tenant Directory</h1>
          <p className="text-[11px] text-slate-500 mt-0.5">
            Profiles, deposits & emergency contacts
          </p>
        </div>
        <button
          onClick={onOpenAddTenant}
          className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0 whitespace-nowrap"
        >
          <Plus className="w-3.5 h-3.5" />
          <span>Check-In Tenant</span>
        </button>
      </div>

      {/* Filter Tabs & Search */}
      <div className="flex flex-col gap-2.5">
        <div className="flex items-center p-1 bg-slate-200/70 rounded-xl overflow-x-auto no-scrollbar max-w-full">
          <button
            onClick={() => setStatusFilter('active')}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
              statusFilter === 'active' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Active Tenants
          </button>
          <button
            onClick={() => setStatusFilter('checkedout')}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
              statusFilter === 'checkedout' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            Checked Out
          </button>
          <button
            onClick={() => setStatusFilter('all')}
            className={`flex-1 px-2.5 py-1.5 rounded-lg text-[11px] font-bold whitespace-nowrap transition ${
              statusFilter === 'all' ? 'bg-white text-slate-900 shadow-sm' : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            All Tenants
          </button>
        </div>

        <div className="relative w-full">
          <Search className="w-4 h-4 text-slate-400 absolute left-3 top-2.5" />
          <input
            type="text"
            placeholder="Search name, phone, room, ID..."
            className="w-full pl-9 pr-3 py-2 bg-white border border-slate-200 rounded-xl text-xs font-semibold text-slate-800 focus:outline-none focus:ring-2 focus:ring-brand-500"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
          />
        </div>
      </div>

      {/* Tenants Card List */}
      <div className="space-y-2.5" aria-busy={loading}>
        {loading ? (
          Array.from({ length: 4 }).map((_, i) => <CardSkeleton key={i} className="p-4" />)
        ) : tenants.length === 0 ? (
          <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
            No tenants found matching the selected filter.
          </div>
        ) : (
          <div className="space-y-2.5">
            {tenants.map((t) => {
              const isActive = t.status === 'active';
              return (
                <div key={t.id} className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2.5">
                  <div className="flex items-start justify-between gap-2.5">
                    <div className="flex items-center gap-2.5 min-w-0">
                      <div className="w-9 h-9 rounded-full bg-brand-50 text-brand-700 font-bold text-xs flex items-center justify-center shrink-0 border border-brand-200">
                        {t.name
                          .split(' ')
                          .map((n) => n[0])
                          .join('')
                          .toUpperCase()
                          .slice(0, 2)}
                      </div>
                      <div className="min-w-0">
                        <div className="font-bold text-xs text-slate-900 truncate">{t.name}</div>
                        <div className="text-[11px] text-slate-500 font-mono">{t.phone}</div>
                      </div>
                    </div>
                    <span
                      className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase tracking-wider shrink-0 ${
                        isActive
                          ? 'bg-emerald-50 text-emerald-700 border border-emerald-200'
                          : 'bg-slate-100 text-slate-600'
                      }`}
                    >
                      {isActive ? 'Active' : 'Checked Out'}
                    </span>
                  </div>

                  {/* Financials & Stay Info */}
                  <div className="grid grid-cols-2 gap-2 p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px]">
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Allocation</span>
                      <span className="font-bold text-slate-800">
                        {isActive ? `Room ${t.room_number || '—'} · Bed ${t.bed_number || '—'}` : 'Checked Out'}
                      </span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Rent / Deposit</span>
                      <span className="font-extrabold text-slate-900">{formatCurrency(t.rent)}</span>
                      <span className="text-slate-500 font-medium"> · Dep {formatCurrency(t.deposit)}</span>
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Stay Period</span>
                      <span className="text-slate-700 font-semibold">Joined {t.joined_date}</span>
                      {t.checkout_date && <span className="text-rose-600 block">Left {t.checkout_date}</span>}
                    </div>
                    <div>
                      <span className="text-[10px] text-slate-400 font-bold uppercase block">Emergency</span>
                      <span className="text-slate-700 font-semibold truncate block">
                        {t.emergency_name || '—'}
                      </span>
                      {t.emergency_phone && (
                        <span className="text-[10px] text-slate-400 font-mono">{t.emergency_phone}</span>
                      )}
                    </div>
                  </div>

                  <div className="flex items-center justify-end pt-1">
                    <div className="flex items-center gap-1.5 shrink-0">
                      <button
                        onClick={() => onEditTenant(t)}
                        title="Edit Tenant"
                        aria-label={`Edit ${t.name}`}
                        className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-600 hover:text-brand-600 bg-slate-100 hover:bg-brand-50 rounded-lg text-[11px] font-bold transition"
                      >
                        <Edit2 className="w-3 h-3" />
                        <span>Edit</span>
                      </button>
                      {isActive ? (
                        <>
                        <button
                          onClick={() => handleResetPassword(t)}
                          disabled={actioningTenantId === t.id}
                          title="Reset portal password"
                          aria-label={`Reset password for ${t.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-slate-600 hover:text-brand-600 bg-slate-100 hover:bg-brand-50 rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                        >
                          <KeyRound className="w-3 h-3" />
                          <span>Reset</span>
                        </button>
                        <button
                          onClick={() => handleCheckout(t)}
                          disabled={actioningTenantId === t.id}
                          title="Check Out Tenant"
                          aria-label={`Check out ${t.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-rose-600 bg-rose-50 hover:bg-rose-100 rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                        >
                          {actioningTenantId === t.id ? (
                            <InlineSpinner size={12} className="text-rose-600" />
                          ) : (
                            <LogOut className="w-3 h-3" />
                          )}
                          <span>Check Out</span>
                        </button>
                        </>
                      ) : (
                        <button
                          onClick={() => handleRestore(t)}
                          disabled={actioningTenantId === t.id}
                          title="Restore Tenant"
                          aria-label={`Restore ${t.name}`}
                          className="inline-flex items-center gap-1 px-2.5 py-1.5 text-emerald-700 bg-emerald-50 hover:bg-emerald-100 rounded-lg text-[11px] font-bold transition disabled:opacity-50"
                        >
                          {actioningTenantId === t.id ? (
                            <InlineSpinner size={12} className="text-emerald-600" />
                          ) : (
                            <RotateCcw className="w-3 h-3" />
                          )}
                          <span>Restore</span>
                        </button>
                      )}
                    </div>
                  </div>
                </div>
              );
            })}
          </div>
        )}
      </div>
    </div>
  );
};
