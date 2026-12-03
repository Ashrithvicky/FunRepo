import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { MobileNav } from './components/MobileNav';
import { SignIn } from './pages/SignIn';
import { Dashboard } from './pages/owner/Dashboard';
import { RoomsView } from './pages/owner/RoomsView';
import { TenantsView } from './pages/owner/TenantsView';
import { RentPaymentsView } from './pages/owner/RentPaymentsView';
import { RemindersView } from './pages/owner/RemindersView';
import { ExpensesReportsView } from './pages/owner/ExpensesReportsView';
import { ComplaintsView } from './pages/owner/ComplaintsView';
import { NoticesView } from './pages/owner/NoticesView';
import { BackupView } from './pages/owner/BackupView';
import { TenantPortal } from './pages/tenant/TenantPortal';
import { TenantProfileCreation } from './pages/tenant/TenantProfileCreation';
import { SuperAdminPortal } from './pages/superadmin/SuperAdminPortal';

// Modals
import { RoomModal } from './components/RoomModal';
import { TenantModal } from './components/TenantModal';
import { ExpenseModal } from './components/ExpenseModal';
import { NoticeModal } from './components/NoticeModal';
import { ReceiptModal } from './components/ReceiptModal';
import { AppInitSkeleton } from './components/LoadingStates';
import { api } from './services/api';
import { OwnerTab, Payment, Room, Tenant } from './types';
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
} from 'lucide-react';

export const App: React.FC = () => {
  const { user, token, activeProperty, loading } = useAuth();
  const [currentTab, setCurrentTab] = useState<OwnerTab>('dashboard');
  const [tenantProfileCompleted, setTenantProfileCompleted] = useState(false);

  useEffect(() => {
    if (!user) {
      setTenantProfileCompleted(false);
    }
  }, [user]);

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

  // Left slide-out Admin drawer
  const [showAdminDrawer, setShowAdminDrawer] = useState(false);

  useEffect(() => {
    window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
  }, [currentTab, activeProperty?.id, user?.id]);

  useEffect(() => {
    if (!showAdminDrawer) return;
    const handleKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setShowAdminDrawer(false);
    };
    window.addEventListener('keydown', handleKeyDown);
    return () => window.removeEventListener('keydown', handleKeyDown);
  }, [showAdminDrawer]);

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

  if (loading) {
    return <AppInitSkeleton />;
  }

  if (!token || !user) {
    return <SignIn />;
  }

  // Tenant Resident Portal View (Profile creation placeholder on sign-in)
  if (user.role === 'tenant') {
    return (
      <div className="min-h-screen bg-slate-100 flex justify-center">
        <div className="w-full max-w-lg min-h-screen bg-slate-50 flex flex-col relative shadow-sm">
          <Navbar />
          <main className="flex-1 p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
            {!tenantProfileCompleted ? (
              <TenantProfileCreation
                onContinueToDashboard={() => {
                  setTenantProfileCompleted(true);
                  window.scrollTo({ top: 0, left: 0, behavior: 'instant' });
                }}
              />
            ) : (
              <TenantPortal />
            )}
          </main>
        </div>
      </div>
    );
  }

  // Super Admin Platform Administration View
  if (user.role === 'superadmin') {
    return (
      <div className="min-h-screen bg-slate-100 flex justify-center">
        <div className="w-full max-w-lg min-h-screen bg-slate-50 flex flex-col relative shadow-sm">
          <Navbar />
          <main className="flex-1 p-3 pb-[calc(1.5rem+env(safe-area-inset-bottom))]">
            <SuperAdminPortal />
          </main>
        </div>
      </div>
    );
  }

  const adminNavItems: { id: OwnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'rooms', label: 'Rooms & Beds', icon: Grid },
    { id: 'tenants', label: 'Tenants', icon: Users },
    { id: 'rent', label: 'Rent & Payments', icon: IndianRupee },
    { id: 'reminders', label: 'Reminders & Receipts', icon: BellRing },
    { id: 'expenses', label: 'Expenses & Cash Flow', icon: PieChart },
    { id: 'complaints', label: 'Maintenance Tickets', icon: Wrench },
    { id: 'notices', label: 'Notices & Board', icon: Megaphone },
    { id: 'backup', label: 'Backup & Export', icon: Download },
  ];

  const mobileFabConfig: Partial<Record<OwnerTab, { label: string; onClick: () => void }>> = {
    notices: { label: 'Post Announcement', onClick: () => setShowNoticeModal(true) },
  };
  const activeFab = activeProperty ? mobileFabConfig[currentTab] : undefined;

  // PG Owner Multi-Property Management View
  return (
    <div className="min-h-screen bg-slate-100 flex justify-center">
      <div className="w-full max-w-lg min-h-screen bg-slate-50 flex flex-col relative shadow-sm">
        {/* Mobile-only top bar with left drawer toggle */}
        <Navbar onToggleMobileMenu={() => setShowAdminDrawer(true)} />

        <main className="flex-1 p-3 pb-[calc(5.25rem+env(safe-area-inset-bottom))]">
          {!activeProperty ? (
            <div className="text-center py-16 bg-white rounded-3xl border border-slate-200">
              <h2 className="text-lg font-bold text-slate-800">No properties assigned</h2>
              <p className="text-xs text-slate-500 mt-1">Please contact the platform super administrator to assign a PG property.</p>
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

      {/* Admin Dark Slide-Out Menu Drawer (60% width) */}
      {showAdminDrawer && (
        <div
          className="fixed inset-0 z-50 flex justify-center bg-slate-900/60"
          onClick={() => setShowAdminDrawer(false)}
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
                  onClick={() => setShowAdminDrawer(false)}
                  aria-label="Close menu"
                  className="p-1.5 text-slate-400 hover:text-white rounded-lg hover:bg-slate-800 transition"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>

              {/* Assigned PG Banner */}
              {activeProperty && (
                <div className="mx-3 px-3 py-2.5 rounded-xl bg-slate-800/80 border border-slate-700/60 flex items-center gap-2.5 shrink-0">
                  <Building className="w-4 h-4 text-brand-400 shrink-0" />
                  <div className="min-w-0">
                    <span className="text-[10px] font-bold text-slate-400 block tracking-wider">Assigned PG</span>
                    <span className="text-xs font-bold text-white truncate block">{activeProperty.name}</span>
                  </div>
                </div>
              )}

              {/* Navigation Items */}
              <nav className="flex-1 px-2.5 py-3 space-y-1 overflow-y-auto">
                <div className="px-2.5 pb-1.5 text-[10px] uppercase tracking-wider font-bold text-slate-500">
                  Management
                </div>
                {adminNavItems.map((item) => {
                  const Icon = item.icon;
                  const isActive = currentTab === item.id;
                  return (
                    <button
                      key={item.id}
                      type="button"
                      onClick={() => {
                        setCurrentTab(item.id);
                        setShowAdminDrawer(false);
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
          onClose={() => setShowRoomModal(false)}
          onSuccess={() => {
            fetchModalData();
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
