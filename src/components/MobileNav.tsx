import React from 'react';
import { LayoutDashboard, BedDouble, Users, IndianRupee, Wrench } from 'lucide-react';
import { OwnerTab } from '../types';

interface MobileNavProps {
  currentTab: OwnerTab;
  onTabChange: (tab: OwnerTab) => void;
}

export const MobileNav: React.FC<MobileNavProps> = ({ currentTab, onTabChange }) => {
  const quickTabs: { id: OwnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Dashboard', icon: LayoutDashboard },
    { id: 'rooms', label: 'Rooms', icon: BedDouble },
    { id: 'tenants', label: 'Tenants', icon: Users },
    { id: 'rent', label: 'Rent', icon: IndianRupee },
    { id: 'complaints', label: 'Tickets', icon: Wrench },
  ];

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-40 bg-white border-t border-slate-200 px-1 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around gap-0.5 shadow-[0_-4px_20px_rgba(15,23,42,0.06)] select-none"
    >
      {quickTabs.map((item) => {
        const Icon = item.icon;
        const isActive = currentTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onTabChange(item.id)}
            className={`flex-1 min-w-0 relative flex flex-col items-center justify-center py-1 px-1 rounded-xl transition active:scale-95 ${
              isActive
                ? 'text-brand-600 font-bold bg-brand-50/80'
                : 'text-slate-500 hover:text-slate-800 font-medium'
            }`}
          >
            <Icon className="w-[18px] h-[18px] mb-0.5 shrink-0" />
            <span className="text-[10px] leading-tight truncate">{item.label}</span>
          </button>
        );
      })}
    </nav>
  );
};
