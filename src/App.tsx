import React, { useState, useEffect } from 'react';
import { useAuth } from './context/AuthContext';
import { Navbar } from './components/Navbar';
import { ManagementPortal } from './components/ManagementPortal';
import { SignIn } from './pages/SignIn';
import { TenantPortal } from './pages/tenant/TenantPortal';
import { TenantProfileCreation } from './pages/tenant/TenantProfileCreation';
import { SuperAdminPortal } from './pages/superadmin/SuperAdminPortal';
import { AppInitSkeleton } from './components/LoadingStates';

export const App: React.FC = () => {
  const { user, token, loading } = useAuth();
  const [tenantProfileCompleted, setTenantProfileCompleted] = useState(false);

  useEffect(() => {
    if (!user) {
      setTenantProfileCompleted(false);
    }
  }, [user]);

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

  // Super Admin Portal (replica of Admin Management Portal)
  if (user.role === 'superadmin') {
    return <SuperAdminPortal />;
  }

  // PG Admin Multi-Property Management View
  return <ManagementPortal />;
};
