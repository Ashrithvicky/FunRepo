import React, { useEffect, useState } from 'react';
import { useAuth } from '../context/AuthContext';
import { Navbar } from './Navbar';
import { MobileNav } from './MobileNav';
import { Dashboard } from '../pages/admin/Dashboard';
import { RoomsView } from '../pages/admin/RoomsView';
import { TenantsView } from '../pages/admin/TenantsView';
import { RentPaymentsView } from '../pages/admin/RentPaymentsView';
import { RemindersView } from '../pages/admin/RemindersView';
import { ExpensesReportsView } from '../pages/admin/ExpensesReportsView';
import { ComplaintsView } from '../pages/admin/ComplaintsView';
import { NoticesView } from '../pages/admin/NoticesView';
import { BackupView } from '../pages/admin/BackupView';
import { RoomModal } from './RoomModal';
import { TenantModal } from './TenantModal';
import { ExpenseModal } from './ExpenseModal';
import { NoticeModal } from './NoticeModal';
import { ReceiptModal } from './ReceiptModal';
import { api } from '../services/api';
import { AdminTab, Payment, Room, Tenant } from '../types';
import {
  LayoutDashboard,
  Grid,
  Users,
  IndianRupee,
  BellRing,
  PieChart,
  Wrench,
  Megaphone,
  Download,
  Building,
  Plus,
  X,
  ArrowLeft,
  Archive,
} from 'lucide-react';

interface ManagementPortalProps {
  onBackToPortfolio?: () => void;
}

export const ManagementPortal: React.FC<ManagementPortalProps> = ({ onBackToPortfolio }) => {
  const { user, activeProperty, refreshProperties } = useAuth();
  const [currentTab, setCurrentTab] = useState<AdminTab>('dashboard');

  // Modals state
  const [showRoomModal, setShowRoomModal] = useState(false);
  const [showTenantModal, setShowTenantModal] = useState(false);
  const [editingTenant, setEditingTenant] = useState<Tenant | null>(null);
  const [presetRoomId, setPresetRoomId] = useState<number | undefined>();
  const [showExpenseModal, setShowExpenseModal] = useState(false);
  const [showNoticeModal, setShowNoticeModal] = useState(false);
  const [activeReceipt, setActiveReceipt] = useState<Payment | null>(null);

  // Loaded rooms for modal dropdowns
  const [modalRooms, setModalRooms] = useState<Room[]>([]);
  const [modalRoomsLoading, setModalRoomsLoading] = useState(false);

  // Left slide-out management drawer
  const [showDrawer, setShowDrawer] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentTab, activeProperty?.id, user?.id]);

  useEffect(() => {
    if (!showDrawer) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowDrawer(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showDrawer]);

  const fetchModalData = async () => {
    if (!activeProperty) return;
    setModalRoomsLoading(true);
    try {
      const r = await api.getRooms(activeProperty.id);
      setModalRooms(r);
    } catch (e) {
      console.error('Error fetching modal reference data:', e);
    } finally {
      setModalRoomsLoading(false);
    }
  };

  const handleOpenAddTenant = (roomId?: number) => {
    setEditingTenant(null);
    setPresetRoomId(roomId);
    setShowTenantModal(true);
    fetchModalData();
  };

  const handleOpenEditTenant = (tenant: Tenant) => {
    setEditingTenant(tenant);
    setPresetRoomId(tenant.room_id);
    setShowTenantModal(true);
    fetchModalData();
  };

  const navItems: { id: AdminTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'rooms', label: 'Rooms & Beds', icon: Grid },
    { id: 'tenants', label: 'Tenants', icon: Users },
    { id: 'rent', label: 'Rent & Payments', icon: IndianRupee },
    { id: 'reminders', label: 'Reminders & Receipts', icon: BellRing },
    { id: 'expenses', label: 'Expenses & Net Profit', icon: PieChart },
    { id: 'complaints', label: 'Maintenance Tickets', icon: Wrench },
    { id: 'notices', label: 'Notices & Board', icon: Megaphone },
    { id: 'backup', label: 'Backup & Export', icon: Download },
  ];

  const mobileFabConfig: Partial<Record<AdminTab, { label: string; onClick: () => void }>> = {
    notices: { label: 'Post Announcement', onClick: () => setShowNoticeModal(true) },
  };
  const activeFab = activeProperty ? mobileFabConfig[currentTab] : undefined;

  return (
    <div className="min-h-dvh bg-slate-100 flex justify-center">
      <div className="w-full max-w-lg min-h-dvh bg-slate-50 flex flex-col relative shadow-sm">
        {/* Mobile-only top bar with left drawer toggle */}
        <Navbar onToggleMobileMenu={() => setShowDrawer(true)} />

        <main className="flex-1 p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
          {activeProperty?.status === 'archived' && (
            <div className="mb-3 rounded-2xl border border-amber-200 bg-amber-50 px-3.5 py-2.5 text-xs text-amber-900 flex items-start gap-2">
              <Archive className="w-4 h-4 shrink-0 mt-0.5 text-amber-700" />
              <div>
                <p className="font-bold">Property Archived</p>
                <p className="text-[11px] text-amber-800">
                  {user?.role === 'admin'
                    ? 'This property is archived and read-only for Admins. Ask your Super Admin to restore it.'
                    : 'This property is currently archived. Restore it from Portfolio Home to allow Admin edits.'}
                </p>
              </div>
            </div>
          )}
          {!activeProperty ? (
            <div className="text-center py-16 bg-white rounded-3xl border border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">No properties assigned</h2>
              <p className="text-xs text-slate-500 mt-1">
                Please contact the platform super administrator to assign a property.
              </p>
            </div>
          ) : (
            <>
              {currentTab === 'dashboard' && (
                <Dashboard
                  property={activeProperty}
                  onNavigate={setCurrentTab}
                  onOpenAddExpense={() => setShowExpenseModal(true)}
                  onOpenAddNotice={() => setShowNoticeModal(true)}
                />
              )}

              {currentTab === 'rooms' && (
                <RoomsView
                  property={activeProperty}
                  onOpenAddRoom={() => setShowRoomModal(true)}
                  onAssignBed={(roomId) => handleOpenAddTenant(roomId)}
                />
              )}

              {currentTab === 'tenants' && (
                <TenantsView
                  property={activeProperty}
                  onOpenAddTenant={() => handleOpenAddTenant()}
                  onEditTenant={handleOpenEditTenant}
                />
              )}

              {currentTab === 'rent' && (
                <RentPaymentsView
                  property={activeProperty}
                  onViewReceipt={setActiveReceipt}
                />
              )}

              {currentTab === 'reminders' && (
                <RemindersView
                  property={activeProperty}
                  onViewReceipt={setActiveReceipt}
                />
              )}

              {currentTab === 'expenses' && (
                <ExpensesReportsView
                  property={activeProperty}
                  onOpenAddExpense={() => setShowExpenseModal(true)}
                />
              )}

              {currentTab === 'complaints' && (
                <ComplaintsView property={activeProperty} />
              )}

              {currentTab === 'notices' && (
                <NoticesView
                  property={activeProperty}
                  onOpenAddNotice={() => setShowNoticeModal(true)}
                />
              )}

              {currentTab === 'backup' && (
                <BackupView property={activeProperty} />
              )}
            </>
          )}
        </main>

        {/* Mobile Quick Action FAB */}
        {activeFab && (
          <div className="fixed bottom-[calc(4.5rem+env(safe-area-inset-bottom))] left-1/2 -translate-x-1/2 w-full max-w-lg px-4 flex justify-end pointer-events-none z-30">
            <button
              type="button"
              onClick={activeFab.onClick}
              aria-label={activeFab.label}
              title={activeFab.label}
              className="pointer-events-auto w-12 h-12 rounded-2xl bg-brand-600 hover:bg-brand-700 text-white shadow-lg shadow-brand-600/30 flex items-center justify-center transition active:scale-95"
            >
              <Plus className="w-5 h-5" />
            </button>
          </div>
        )}

        {/* Mobile Bottom Navigation */}
        <MobileNav
          currentTab={currentTab}
          onTabChange={setCurrentTab}
        />
      </div>

      {/* Dark Slide-Out Menu Drawer (60% width) */}
      {showDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-center bg-slate-900/60"
          onClick={() => setShowDrawer(false)}
        >
          <div className="w-full max-w-lg h-full flex">
            <aside
              aria-label="Management Navigation"
              className="w-[60%] h-full bg-slate-900 text-slate-300 border-r border-slate-800 flex flex-col shadow-2xl select-none pt-[env(safe-area-inset-top)] pb-[env(safe-area-inset-bottom)]"
              onClick={(e) => e.stopPropagation()}
            >
              {/* Top Close Bar */}
              <div className="h-12 flex items-center justify-end px-3 shrink-0">
                <button
                  type="button"
                  onClick={() => setShowDrawer(false)}
                  aria-label="Close menu"
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Active Property Banner */}
              {activeProperty && (
                <div className="mx-3 px-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center gap-2.5 shrink-0">
                  <Building className="w-4 h-4 text-brand-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 block tracking-wider">Assigned Property</span>
                    <span className="text-xs font-bold text-white truncate block">{activeProperty.name}</span>
                  </div>
                </div>
              )}

              {/* Navigation Items */}
              <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
                {onBackToPortfolio && (
                  <button
                    type="button"
                    onClick={() => {
                      setShowDrawer(false);
                      onBackToPortfolio();
                    }}
                    className="w-full mb-2 flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-bold bg-slate-800 hover:bg-slate-700 text-white border border-slate-700/80 transition text-left"
                  >
                    <ArrowLeft className="w-4 h-4 text-brand-400 shrink-0" />
                    <span>Super Admin Home</span>
                  </button>
                )}
                <div className="px-2.5 pb-1.5 text-[10px] uppercase tracking-wider font-bold text-slate-500">
                  Management
                </div>
                {navItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentTab(item.id);
                        setShowDrawer(false);
                      }}
                      className={`w-full flex items-center gap-2.5 px-3 py-2.5 rounded-xl text-xs font-semibold transition-all text-left ${
                        isActive
                          ? 'bg-brand-600 text-white font-bold shadow-md shadow-brand-600/20'
                          : 'text-slate-300 hover:text-white hover:bg-slate-800/70'
                      }`}
                    >
                      <Icon className={`w-4 h-4 shrink-0 ${isActive ? 'text-white' : 'text-slate-400'}`} />
                      <span className="truncate">{item.label}</span>
                    </button>
                  );
                })}
              </nav>
            </aside>
          </div>
        </div>
      )}

      {/* Global Modals */}
      {activeProperty && showRoomModal && (
        <RoomModal
          propertyId={activeProperty.id}
          sharingRents={activeProperty.sharing_rents}
          onClose={() => setShowRoomModal(false)}
          onSuccess={() => {
            fetchModalData();
            refreshProperties();
          }}
        />
      )}

      {activeProperty && showTenantModal && (
        <TenantModal
          propertyId={activeProperty.id}
          rooms={modalRooms}
          roomsLoading={modalRoomsLoading}
          editingTenant={editingTenant}
          presetRoomId={presetRoomId}
          onClose={() => setShowTenantModal(false)}
          onSuccess={() => {
            fetchModalData();
          }}
        />
      )}

      {activeProperty && showExpenseModal && (
        <ExpenseModal
          propertyId={activeProperty.id}
          onClose={() => setShowExpenseModal(false)}
          onSuccess={() => {}}
        />
      )}

      {activeProperty && showNoticeModal && (
        <NoticeModal
          propertyId={activeProperty.id}
          onClose={() => setShowNoticeModal(false)}
          onSuccess={() => {}}
        />
      )}

      <ReceiptModal
        payment={activeReceipt}
        onClose={() => setActiveReceipt(null)}
      />
    </div>
  );
};
