import React, { useEffect, useState } from 'react';
import { useAuth } from '../../context/AuthContext';
import { api } from '../../services/api';
import { AdminAccount, AdminSignupRequest, Property } from '../../types';
import { Navbar } from '../../components/Navbar';
import { ManagementPortal } from '../../components/ManagementPortal';
import { useToast } from '../../components/Toast';
import { ConfirmModal } from '../../components/ConfirmModal';
import { CardSkeleton, InlineSpinner } from '../../components/LoadingStates';
import { PropertyFormModal } from './PropertyFormModal';
import { SharingRentModal } from './SharingRentModal';
import {
  AppointAdminModal,
  ApproveSignupModal,
} from './AdminGovernanceModals';
import {
  Archive,
  ArrowRight,
  Building2,
  CreditCard,
  Edit2,
  FileSpreadsheet,
  IndianRupee,
  Mail,
  MapPin,
  Phone,
  Plus,
  RotateCcw,
  UserCheck,
  UserPlus,
  Users,
  UserX,
} from 'lucide-react';

type PortfolioSection = 'properties' | 'admins' | 'requests';

interface PendingConfirmAction {
  title: string;
  message: string;
  confirmLabel: string;
  variant: 'primary' | 'amber' | 'danger' | 'emerald';
  action: () => Promise<void>;
}

export const SuperAdminPortal: React.FC = () => {
  const { switchProperty, refreshProperties } = useAuth();
  const { showToast } = useToast();

  // When a property is selected, show the full Admin-replicated ManagementPortal for that property
  const [selectedPropertyId, setSelectedPropertyId] = useState<number | null>(null);

  const [section, setSection] = useState<PortfolioSection>('properties');
  const [propertyTab, setPropertyTab] = useState<'active' | 'archived'>('active');

  const [properties, setProperties] = useState<Property[]>([]);
  const [admins, setAdmins] = useState<AdminAccount[]>([]);
  const [requests, setRequests] = useState<AdminSignupRequest[]>([]);
  const [loading, setLoading] = useState(true);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [exportingPortfolio, setExportingPortfolio] = useState(false);

  // Modals
  const [showPropertyModal, setShowPropertyModal] = useState(false);
  const [editingProperty, setEditingProperty] = useState<Property | null>(null);
  const [sharingRentProperty, setSharingRentProperty] = useState<Property | null>(null);
  const [showAppointAdmin, setShowAppointAdmin] = useState(false);
  const [approvingRequest, setApprovingRequest] = useState<AdminSignupRequest | null>(null);
  const [pendingConfirm, setPendingConfirm] = useState<PendingConfirmAction | null>(null);
  const [confirmBusy, setConfirmBusy] = useState(false);

  const loadPortfolio = async () => {
    try {
      const [propsData, adminsData, requestsData] = await Promise.all([
        api.getProperties(),
        api.getSuperAdminAdmins(),
        api.getAdminSignupRequests(),
      ]);
      setProperties(propsData);
      setAdmins(adminsData);
      setRequests(requestsData);
    } catch (err: any) {
      showToast(err.message, 'error');
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    loadPortfolio();
  }, []);

  const refreshAll = async () => {
    await Promise.all([loadPortfolio(), refreshProperties()]);
  };

  const handleOpenProperty = (prop: Property) => {
    switchProperty(prop.id, prop);
    setSelectedPropertyId(prop.id);
  };

  const handleExportPortfolioExcel = async () => {
    setExportingPortfolio(true);
    try {
      await api.saveBackupExcel();
      showToast('All-properties Excel backup downloaded successfully!');
    } catch (err: any) {
      showToast(err.message || 'Failed to export Excel backup', 'error');
    } finally {
      setExportingPortfolio(false);
    }
  };

  const handleArchiveRestore = (prop: Property) => {
    const isArchived = prop.status === 'archived';
    const actionLabel = isArchived ? 'Restore' : 'Archive';
    setPendingConfirm({
      title: isArchived ? `Restore ${prop.name}?` : `Archive ${prop.name}?`,
      message: isArchived
        ? `Restore "${prop.name}" back to active properties?`
        : `Archive "${prop.name}"? Appointed Admins will not be able to edit it while archived.`,
      confirmLabel: actionLabel,
      variant: isArchived ? 'emerald' : 'amber',
      action: async () => {
        setBusyId(`prop-${prop.id}`);
        try {
          const res = isArchived
            ? await api.restoreProperty(prop.id)
            : await api.archiveProperty(prop.id);
          showToast(res.message);
          await refreshAll();
        } catch (err: any) {
          showToast(err.message || `Failed to ${actionLabel.toLowerCase()} property`, 'error');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleToggleAdminStatus = (admin: AdminAccount) => {
    const nextActive = !admin.is_active;
    setPendingConfirm({
      title: nextActive ? `Activate ${admin.name}?` : `Suspend ${admin.name}?`,
      message: nextActive
        ? `Restore ${admin.name}'s Admin account so they can be assigned to a property?`
        : `Suspend ${admin.name} and remove them from their Admin position? They will be unassigned from their property and logged out immediately without affecting tenant data.`,
      confirmLabel: nextActive ? 'Activate' : 'Suspend',
      variant: nextActive ? 'emerald' : 'danger',
      action: async () => {
        setBusyId(`admin-status-${admin.id}`);
        try {
          const res = await api.toggleAdminStatus(admin.id, nextActive);
          showToast(res.message);
          await refreshAll();
        } catch (err: any) {
          showToast(err.message, 'error');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  const handleRejectRequest = (reqItem: AdminSignupRequest) => {
    setPendingConfirm({
      title: 'Reject Signup Request?',
      message: `Reject Admin signup request from ${reqItem.name} (${reqItem.email})?`,
      confirmLabel: 'Reject',
      variant: 'danger',
      action: async () => {
        setBusyId(`req-rej-${reqItem.id}`);
        try {
          const res = await api.rejectAdminSignupRequest(reqItem.id);
          showToast(res.message);
          await loadPortfolio();
        } catch (err: any) {
          showToast(err.message, 'error');
        } finally {
          setBusyId(null);
        }
      },
    });
  };

  // Single Property Management Replica View
  if (selectedPropertyId !== null) {
    return (
      <ManagementPortal
        onBackToPortfolio={() => {
          setSelectedPropertyId(null);
          refreshAll();
        }}
      />
    );
  }

  const activeProperties = properties.filter((p) => p.status !== 'archived');
  const archivedProperties = properties.filter((p) => p.status === 'archived');
  const visibleProperties = propertyTab === 'active' ? activeProperties : archivedProperties;
  const pendingRequestCount = requests.filter((r) => r.status === 'pending').length;

  return (
    <>
      <div className="min-h-dvh bg-slate-100 flex justify-center">
        <div className="w-full max-w-lg min-h-dvh bg-slate-50 flex flex-col relative shadow-sm">
          <Navbar />

          <main className="flex-1 p-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))] space-y-4">
            {/* Business Owner Banner */}
            <div className="bg-gradient-to-r from-brand-900 via-brand-800 to-slate-900 rounded-2xl px-4 py-3.5 text-white shadow-xl space-y-2.5">
              <div className="flex items-center justify-between gap-2">
                <div>
                  <span className="text-[10px] font-bold uppercase tracking-wider text-brand-200 block">
                    Business Owner Hub
                  </span>
                  <h1 className="text-base font-extrabold tracking-tight leading-tight mt-0.5">
                    Portfolio & Admin Control
                  </h1>
                </div>
                <div className="text-right shrink-0">
                  <span className="text-lg font-black leading-none block">{activeProperties.length}</span>
                  <span className="text-[10px] text-slate-300 font-semibold">Active Properties</span>
                </div>
              </div>
              <p className="text-[11px] text-slate-300 leading-snug">
                Manage your properties, payment details, and appointed Admins. Tap any property to open its full management suite.
              </p>
            </div>

            {/* Section Switcher */}
            <div className="grid grid-cols-3 gap-1 p-1 bg-slate-200/70 rounded-xl">
              <button
                type="button"
                onClick={() => setSection('properties')}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 ${
                  section === 'properties'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Building2 className="w-3.5 h-3.5 shrink-0" />
                <span>Properties</span>
              </button>
              <button
                type="button"
                onClick={() => setSection('admins')}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 ${
                  section === 'admins'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <Users className="w-3.5 h-3.5 shrink-0" />
                <span>Admins ({admins.length})</span>
              </button>
              <button
                type="button"
                onClick={() => setSection('requests')}
                className={`py-2 px-2 rounded-lg text-[11px] font-bold transition flex items-center justify-center gap-1 ${
                  section === 'requests'
                    ? 'bg-white text-slate-900 shadow-sm'
                    : 'text-slate-600 hover:text-slate-900'
                }`}
              >
                <UserCheck className="w-3.5 h-3.5 shrink-0" />
                <span>Queue</span>
                {pendingRequestCount > 0 && (
                  <span className="px-1.5 py-0.2 rounded-full bg-brand-600 text-white text-[9px] font-extrabold">
                    {pendingRequestCount}
                  </span>
                )}
              </button>
            </div>

            {loading ? (
              <div className="space-y-3" aria-busy="true">
                {Array.from({ length: 3 }).map((_, i) => (
                  <CardSkeleton key={i} />
                ))}
              </div>
            ) : section === 'properties' ? (
              <div className="space-y-3">
                {/* Properties Header + Actions */}
                <div className="flex items-center justify-between gap-2 flex-wrap">
                  <div className="min-w-0">
                    <h2 className="text-sm font-extrabold text-slate-900">List Properties</h2>
                    <p className="text-[11px] text-slate-500">Create, edit, archive or open a property</p>
                  </div>
                  <div className="flex items-center gap-1.5 shrink-0">
                    <button
                      type="button"
                      onClick={handleExportPortfolioExcel}
                      disabled={exportingPortfolio}
                      className="inline-flex items-center gap-1 px-2.5 py-2 rounded-xl bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200 font-bold text-xs transition active:scale-95 shrink-0 whitespace-nowrap disabled:opacity-50"
                    >
                      {exportingPortfolio ? (
                        <InlineSpinner size={12} />
                      ) : (
                        <FileSpreadsheet className="w-3.5 h-3.5 shrink-0" />
                      )}
                      <span>Export Excel</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => {
                        setEditingProperty(null);
                        setShowPropertyModal(true);
                      }}
                      className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0 whitespace-nowrap"
                    >
                      <Plus className="w-3.5 h-3.5" />
                      <span>Add Property</span>
                    </button>
                  </div>
                </div>

                {/* Active | Archived Filter */}
                <div className="flex items-center p-1 bg-slate-200/70 rounded-xl">
                  <button
                    type="button"
                    onClick={() => setPropertyTab('active')}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      propertyTab === 'active'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Active ({activeProperties.length})
                  </button>
                  <button
                    type="button"
                    onClick={() => setPropertyTab('archived')}
                    className={`flex-1 py-1.5 rounded-lg text-[11px] font-bold transition ${
                      propertyTab === 'archived'
                        ? 'bg-white text-slate-900 shadow-sm'
                        : 'text-slate-600 hover:text-slate-900'
                    }`}
                  >
                    Archived ({archivedProperties.length})
                  </button>
                </div>

                {visibleProperties.length === 0 ? (
                  <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
                    {propertyTab === 'active'
                      ? 'No active properties yet. Tap Add Property to create one.'
                      : 'No archived properties.'}
                  </div>
                ) : (
                  <div className="space-y-3">
                    {visibleProperties.map((prop) => {
                      const isArchived = prop.status === 'archived';
                      return (
                        <div
                          key={prop.id}
                          className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2.5"
                        >
                          <div className="flex items-start justify-between gap-2">
                            <div className="min-w-0">
                              <div className="flex items-center gap-1.5 flex-wrap">
                                <h3 className="font-extrabold text-sm text-slate-900">{prop.name}</h3>
                                <span className="text-[10px] font-mono font-bold px-1.5 py-0.5 rounded bg-slate-100 text-slate-600">
                                  ID #{prop.id}
                                </span>
                              </div>
                              {(prop.address || prop.city) && (
                                <p className="text-[11px] text-slate-500 mt-0.5 flex items-start gap-1">
                                  <MapPin className="w-3 h-3 shrink-0 mt-0.5 text-slate-400" />
                                  <span>{[prop.address, prop.city].filter(Boolean).join(', ')}</span>
                                </p>
                              )}
                            </div>
                            <span
                              className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border shrink-0 ${
                                isArchived
                                  ? 'bg-amber-50 text-amber-700 border-amber-200'
                                  : 'bg-emerald-50 text-emerald-700 border-emerald-200'
                              }`}
                            >
                              {isArchived ? 'Archived' : 'Active'}
                            </span>
                          </div>

                          {/* Contact, Payment & Admin Info Box */}
                          <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] space-y-1.5">
                            <div className="flex flex-wrap gap-x-3 gap-y-1 text-slate-600">
                              {prop.phone && (
                                <span className="inline-flex items-center gap-1">
                                  <Phone className="w-3 h-3 text-slate-400" />
                                  {prop.phone}
                                </span>
                              )}
                              {prop.email && (
                                <span className="inline-flex items-center gap-1 truncate">
                                  <Mail className="w-3 h-3 text-slate-400" />
                                  {prop.email}
                                </span>
                              )}
                            </div>

                            {(prop.upi_id || prop.bank_account_number) && (
                              <div className="flex items-center gap-1.5 text-brand-700 font-semibold">
                                <CreditCard className="w-3 h-3 shrink-0" />
                                <span className="truncate">
                                  {prop.upi_id ? `UPI: ${prop.upi_id}` : ''}
                                  {prop.upi_id && prop.bank_account_number ? ' · ' : ''}
                                  {prop.bank_account_number ? `A/C: ${prop.bank_account_number}` : ''}
                                </span>
                              </div>
                            )}

                            <div className="flex items-center justify-between pt-1 border-t border-slate-200/70 gap-2">
                              <span className="text-slate-600 truncate">
                                Admin:{' '}
                                <strong className="text-slate-800">
                                  {prop.admin_name || 'Unassigned'}
                                </strong>
                              </span>
                              <span className="font-bold text-slate-700 shrink-0">
                                {prop.room_count || 0} Rooms ·{' '}
                                <span className="text-emerald-600">{prop.active_tenants || 0} Tenants</span>
                              </span>
                            </div>

                            {prop.sharing_rents && prop.sharing_rents.length > 0 && (
                              <div className="flex flex-wrap gap-1 pt-1 border-t border-slate-200/70">
                                {prop.sharing_rents.map((sr) => (
                                  <span
                                    key={sr.capacity}
                                    className="px-1.5 py-0.5 rounded bg-white border border-slate-200 text-[10px] font-bold text-slate-700"
                                  >
                                    {sr.capacity}-Sharing: ₹{sr.rent_per_bed.toLocaleString('en-IN')}
                                  </span>
                                ))}
                              </div>
                            )}
                          </div>

                          {/* Property Actions */}
                          <div className="flex items-center justify-between gap-2 pt-1">
                            <div className="grid grid-cols-3 gap-1.5 flex-1 min-w-0">
                              <button
                                type="button"
                                onClick={() => {
                                  setEditingProperty(prop);
                                  setShowPropertyModal(true);
                                }}
                                className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg bg-slate-100 hover:bg-slate-200 text-slate-700 font-bold text-[11px] whitespace-nowrap transition"
                              >
                                <Edit2 className="w-3 h-3 shrink-0" />
                                <span>Edit</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => handleArchiveRestore(prop)}
                                disabled={busyId === `prop-${prop.id}`}
                                className={`inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg font-bold text-[11px] whitespace-nowrap transition disabled:opacity-50 ${
                                  isArchived
                                    ? 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700'
                                    : 'bg-amber-50 hover:bg-amber-100 text-amber-700'
                                }`}
                              >
                                {busyId === `prop-${prop.id}` ? (
                                  <InlineSpinner size={12} />
                                ) : isArchived ? (
                                  <RotateCcw className="w-3 h-3 shrink-0" />
                                ) : (
                                  <Archive className="w-3 h-3 shrink-0" />
                                )}
                                <span>{isArchived ? 'Restore' : 'Archive'}</span>
                              </button>
                              <button
                                type="button"
                                onClick={() => setSharingRentProperty(prop)}
                                className="inline-flex items-center justify-center gap-1 px-1.5 py-1.5 rounded-lg bg-brand-50 hover:bg-brand-100 text-brand-700 font-bold text-[11px] whitespace-nowrap transition"
                              >
                                <IndianRupee className="w-3 h-3 shrink-0" />
                                <span>Edit Rent</span>
                              </button>
                            </div>

                            <button
                              type="button"
                              onClick={() => handleOpenProperty(prop)}
                              className="inline-flex items-center gap-1 px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0"
                            >
                              <span>Open Property</span>
                              <ArrowRight className="w-3.5 h-3.5" />
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                )}
              </div>
            ) : section === 'admins' ? (
              <div className="space-y-3">
                <div className="flex items-center justify-between gap-2">
                  <div>
                    <h2 className="text-sm font-extrabold text-slate-900">Admin Management</h2>
                    <p className="text-[11px] text-slate-500">Appoint & assign 1 Property per Admin</p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setShowAppointAdmin(true)}
                    className="inline-flex items-center gap-1 px-3 py-2 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition active:scale-95 shrink-0 whitespace-nowrap"
                  >
                    <UserPlus className="w-3.5 h-3.5" />
                    <span>Appoint Admin</span>
                  </button>
                </div>

                {admins.length === 0 ? (
                  <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
                    No Admins appointed yet. Tap Appoint Admin to add one.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {admins.map((admin) => (
                      <div
                        key={admin.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900 truncate">{admin.name}</div>
                            <div className="text-[11px] text-slate-500 truncate">
                              {admin.email}
                              {admin.phone ? ` · ${admin.phone}` : ''}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border shrink-0 ${
                              admin.is_active
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : 'bg-rose-50 text-rose-700 border-rose-200'
                            }`}
                          >
                            {admin.is_active ? 'Active' : 'Suspended'}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px]">
                          <div className="flex items-center justify-between gap-2">
                            <span className="text-slate-500 font-semibold">Assigned Property:</span>
                            <span className="font-bold text-slate-800 truncate">
                              {admin.assigned_property_name || 'Unassigned'}
                              {admin.assigned_property_status === 'archived' ? ' (Archived)' : ''}
                            </span>
                          </div>
                        </div>

                        <div className="pt-1">
                          <button
                            type="button"
                            onClick={() => handleToggleAdminStatus(admin)}
                            disabled={busyId === `admin-status-${admin.id}`}
                            className={`w-full inline-flex items-center justify-center gap-1.5 px-3 py-2 rounded-xl font-bold text-xs whitespace-nowrap transition disabled:opacity-50 active:scale-[0.99] ${
                              admin.is_active
                                ? 'bg-rose-50 hover:bg-rose-100 text-rose-600 border border-rose-200/70'
                                : 'bg-emerald-50 hover:bg-emerald-100 text-emerald-700 border border-emerald-200/70'
                            }`}
                          >
                            {admin.is_active ? (
                              <UserX className="w-3.5 h-3.5 shrink-0" />
                            ) : (
                              <UserCheck className="w-3.5 h-3.5 shrink-0" />
                            )}
                            <span>{admin.is_active ? 'Suspend' : 'Activate'}</span>
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            ) : (
              <div className="space-y-3">
                <div>
                  <h2 className="text-sm font-extrabold text-slate-900">Admin Signup Approval Queue</h2>
                  <p className="text-[11px] text-slate-500">
                    Requests submitted from the Admin Create Account page (/adminsignup)
                  </p>
                </div>

                {requests.length === 0 ? (
                  <div className="py-10 text-center bg-white rounded-2xl border border-slate-200 text-slate-400 text-xs font-medium">
                    No Admin signup requests yet.
                  </div>
                ) : (
                  <div className="space-y-3">
                    {requests.map((reqItem) => (
                      <div
                        key={reqItem.id}
                        className="bg-white rounded-2xl border border-slate-200 shadow-sm p-3.5 space-y-2.5"
                      >
                        <div className="flex items-start justify-between gap-2">
                          <div className="min-w-0">
                            <div className="font-bold text-sm text-slate-900">{reqItem.name}</div>
                            <div className="text-[11px] text-slate-500">
                              {reqItem.email} · {reqItem.phone}
                            </div>
                          </div>
                          <span
                            className={`px-2 py-0.5 rounded-full text-[9px] font-extrabold uppercase border shrink-0 ${
                              reqItem.status === 'approved'
                                ? 'bg-emerald-50 text-emerald-700 border-emerald-200'
                                : reqItem.status === 'rejected'
                                ? 'bg-rose-50 text-rose-700 border-rose-200'
                                : 'bg-amber-50 text-amber-700 border-amber-200'
                            }`}
                          >
                            {reqItem.status}
                          </span>
                        </div>

                        <div className="p-2.5 rounded-xl bg-slate-50 border border-slate-100 text-[11px] text-slate-600 flex items-center justify-between gap-2">
                          <span>
                            Requested ID:{' '}
                            <strong className="text-slate-800">
                              {reqItem.requested_property_id || '—'}
                            </strong>
                          </span>
                          <span className="text-slate-400">{reqItem.created_at.slice(0, 10)}</span>
                        </div>

                        {reqItem.assigned_property_name && (
                          <p className="text-[11px] text-emerald-700 font-semibold">
                            Assigned to: {reqItem.assigned_property_name}
                          </p>
                        )}

                        {reqItem.status === 'pending' && (
                          <div className="flex items-center justify-end gap-2 pt-1">
                            <button
                              type="button"
                              onClick={() => handleRejectRequest(reqItem)}
                              disabled={busyId === `req-rej-${reqItem.id}`}
                              className="px-3 py-1.5 rounded-xl bg-rose-50 hover:bg-rose-100 text-rose-600 font-bold text-xs transition disabled:opacity-50"
                            >
                              Reject
                            </button>
                            <button
                              type="button"
                              onClick={() => setApprovingRequest(reqItem)}
                              className="px-3 py-1.5 rounded-xl bg-brand-600 hover:bg-brand-700 text-white font-bold text-xs shadow-sm transition active:scale-95"
                            >
                              Approve & Assign Property
                            </button>
                          </div>
                        )}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}
          </main>
        </div>
      </div>

      {/* Modals rendered outside container spacing */}
      {showPropertyModal && (
        <PropertyFormModal
          editingProperty={editingProperty}
          admins={admins}
          onClose={() => {
            setShowPropertyModal(false);
            setEditingProperty(null);
          }}
          onSuccess={refreshAll}
        />
      )}

      {sharingRentProperty && (
        <SharingRentModal
          property={sharingRentProperty}
          onClose={() => setSharingRentProperty(null)}
          onSuccess={refreshAll}
        />
      )}

      {showAppointAdmin && (
        <AppointAdminModal
          properties={properties}
          onClose={() => setShowAppointAdmin(false)}
          onSuccess={refreshAll}
        />
      )}

      {approvingRequest && (
        <ApproveSignupModal
          request={approvingRequest}
          properties={properties}
          onClose={() => setApprovingRequest(null)}
          onSuccess={refreshAll}
        />
      )}

      {pendingConfirm && (
        <ConfirmModal
          title={pendingConfirm.title}
          message={pendingConfirm.message}
          confirmLabel={pendingConfirm.confirmLabel}
          variant={pendingConfirm.variant}
          loading={confirmBusy}
          onClose={() => !confirmBusy && setPendingConfirm(null)}
          onConfirm={async () => {
            setConfirmBusy(true);
            try {
              await pendingConfirm.action();
              setPendingConfirm(null);
            } finally {
              setConfirmBusy(false);
            }
          }}
        />
      )}
    </>
  );
};
