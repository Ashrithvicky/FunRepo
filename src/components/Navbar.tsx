import React, { useState, useRef, useEffect } from 'react';
import { useAuth } from '../context/AuthContext';
import { Building2, LogOut, ShieldCheck, UserCheck, Home, ChevronDown, User, Menu, ArrowLeft } from 'lucide-react';
import { ProfileModal } from './ProfileModal';
import { BrandLogo } from './BrandLogo';

interface NavbarProps {
  onToggleMobileMenu?: () => void;
  onBackToPortfolio?: () => void;
}

export const Navbar: React.FC<NavbarProps> = ({ onToggleMobileMenu, onBackToPortfolio }) => {
  const { user, activeProperty, logout } = useAuth();
  const [dropdownOpen, setDropdownOpen] = useState(false);
  const [showProfileModal, setShowProfileModal] = useState(false);
  const dropdownRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    const handleClickOutside = (event: MouseEvent) => {
      if (dropdownRef.current && !dropdownRef.current.contains(event.target as Node)) {
        setDropdownOpen(false);
      }
    };
    const handleKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        setDropdownOpen(false);
      }
    };
    document.addEventListener('mousedown', handleClickOutside);
    document.addEventListener('keydown', handleKeyDown);
    return () => {
      document.removeEventListener('mousedown', handleClickOutside);
      document.removeEventListener('keydown', handleKeyDown);
    };
  }, []);

  const getRoleBadge = (role?: string) => {
    switch (role) {
      case 'superadmin':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-purple-100 text-purple-700 border border-purple-200 shrink-0">
            <ShieldCheck className="w-3 h-3" /> Super Admin
          </span>
        );
      case 'admin':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-blue-100 text-blue-700 border border-blue-200 shrink-0">
            <Building2 className="w-3 h-3" /> Admin
          </span>
        );
      case 'tenant':
        return (
          <span className="inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold bg-emerald-100 text-emerald-700 border border-emerald-200 shrink-0">
            <UserCheck className="w-3 h-3" /> Tenant
          </span>
        );
      default:
        return null;
    }
  };

  return (
    <>
      <header className="sticky top-0 z-30 min-h-14 pt-[env(safe-area-inset-top)] bg-white border-b border-slate-200 shadow-sm flex items-center justify-between gap-2 px-3">
        {/* Left: Menu button (Admin) + Brand (+ Property for Tenant) */}
        <div className="flex items-center gap-2 min-w-0">
          {(user?.role === 'admin' || user?.role === 'superadmin') && onToggleMobileMenu && (
            <button
              type="button"
              onClick={onToggleMobileMenu}
              aria-label="Open management menu"
              className="p-1.5 -ml-1 text-slate-700 hover:text-brand-600 hover:bg-slate-100 rounded-xl transition active:scale-95 shrink-0"
            >
              <Menu className="w-5 h-5" />
            </button>
          )}
          {onBackToPortfolio ? (
            <button
              type="button"
              onClick={onBackToPortfolio}
              className="inline-flex items-center gap-1 px-2.5 py-1.5 rounded-xl bg-slate-100 hover:bg-slate-200 text-slate-800 font-bold text-[11px] transition active:scale-95 shrink-0"
            >
              <ArrowLeft className="w-3.5 h-3.5" />
              <span>All Properties</span>
            </button>
          ) : (
            <BrandLogo
              showIcon={false}
              className={`flex items-center gap-2.5 ${!onToggleMobileMenu ? 'pl-2' : ''}`}
              iconClassName="w-7 h-7 rounded-lg object-contain shadow-xs shrink-0"
              textClassName="font-extrabold text-slate-900 tracking-tight text-sm block leading-none"
            />
          )}
          {activeProperty && user?.role === 'tenant' && (
            <div className="flex items-center gap-1 text-[11px] text-slate-500 font-semibold border-l border-slate-200 pl-2 min-w-0">
              <Home className="w-3 h-3 text-slate-400 shrink-0" />
              <span className="truncate max-w-[110px]">{activeProperty.name}</span>
            </div>
          )}
        </div>

        {/* Right side: Role Badge & User Profile Dropdown */}
        <div className="flex items-center gap-2 shrink-0">
          {getRoleBadge(user?.role)}

          {/* User Profile Button with Dropdown */}
          <div className="relative border-l border-slate-200 pl-2" ref={dropdownRef}>
            <button
              type="button"
              onClick={() => setDropdownOpen(!dropdownOpen)}
              aria-expanded={dropdownOpen}
              aria-haspopup="true"
              className="flex items-center gap-1 p-0.5 rounded-xl hover:bg-slate-100 transition border border-transparent hover:border-slate-200 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-brand-500 active:scale-95 min-h-[36px]"
            >
              {/* Avatar Circle ("Name Card") */}
              <div className="w-7 h-7 rounded-full bg-brand-50 border border-brand-200 flex items-center justify-center font-bold text-brand-700 text-[11px] shadow-sm shrink-0">
                {user?.name
                  ? user.name
                      .split(' ')
                      .map((n) => n[0])
                      .join('')
                      .toUpperCase()
                      .slice(0, 2)
                  : 'U'}
              </div>

              <ChevronDown
                className={`w-3.5 h-3.5 text-slate-400 transition-transform duration-200 ${
                  dropdownOpen ? 'rotate-180 text-brand-600' : ''
                }`}
              />
            </button>

            {/* Profile & Sign Out Dropdown Menu */}
            {dropdownOpen && (
              <div
                role="menu"
                className="absolute right-0 mt-2 w-48 bg-white rounded-2xl shadow-xl border border-slate-200 py-1.5 z-40 animate-in fade-in zoom-in-95 duration-100"
              >
                <div className="px-3.5 py-2 border-b border-slate-100">
                  <p className="font-bold text-xs text-slate-800 truncate">{user?.name}</p>
                </div>

                {/* My Profile Option */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDropdownOpen(false);
                    setShowProfileModal(true);
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-slate-700 hover:text-brand-600 hover:bg-slate-50 transition text-left"
                >
                  <User className="w-4 h-4 text-slate-400" />
                  <span>My Profile</span>
                </button>

                <div className="h-px bg-slate-100 my-1" />

                {/* Sign Out Option */}
                <button
                  type="button"
                  role="menuitem"
                  onClick={() => {
                    setDropdownOpen(false);
                    logout();
                  }}
                  className="w-full flex items-center gap-2.5 px-3.5 py-2.5 text-xs font-semibold text-rose-600 hover:bg-rose-50 transition text-left"
                >
                  <LogOut className="w-4 h-4 text-rose-500" />
                  <span>Sign Out</span>
                </button>
              </div>
            )}
          </div>
        </div>
      </header>

      {/* Profile Modal rendered outside <header> so sticky/backdrop styles never clip fixed overlays */}
      {showProfileModal && <ProfileModal onClose={() => setShowProfileModal(false)} />}
    </>
  );
};
