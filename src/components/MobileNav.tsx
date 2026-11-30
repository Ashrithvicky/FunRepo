import React from 'react';
import { LayoutDashboard, Grid, Users, IndianRupee, Menu } from 'lucide-react';
import { OwnerTab } from '../types';

interface MobileNavProps {
  currentTab: OwnerTab;
  onTabChange: (tab: OwnerTab) => void;
  onOpenMore: () => void;
}

const MORE_TABS: OwnerTab[] = ['expenses', 'reminders', 'complaints', 'notices', 'backup'];

export const MobileNav: React.FC<MobileNavProps> = ({ currentTab, onTabChange, onOpenMore }) => {
  const quickTabs: { id: OwnerTab; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
    { id: 'dashboard', label: 'Home', icon: LayoutDashboard },
    { id: 'rooms', label: 'Rooms', icon: Grid },
    { id: 'tenants', label: 'Tenants', icon: Users },
    { id: 'rent', label: 'Rent', icon: IndianRupee },
  ];

  const isMoreActive = MORE_TABS.includes(currentTab);

  return (
    <nav
      aria-label="Mobile Navigation"
      className="fixed bottom-0 left-1/2 -translate-x-1/2 w-full max-w-lg z-40 bg-white border-t border-slate-200 px-1.5 pt-1 pb-[max(0.375rem,env(safe-area-inset-bottom))] flex items-center justify-around shadow-[0_-4px_20px_rgba(15,23,42,0.06)] select-none"
    >
      {quickTabs.map((item) => {
        const Icon = item.icon;
        const isActive = currentTab === item.id;
        return (
          <button
            key={item.id}
            type="button"
            onClick={() => onTabChange(item.id)}
            className={`relative flex flex-col items-center justify-center min-w-[58px] py-1 px-2 rounded-xl transition active:scale-95 ${
              isActive
                ? 'text-brand-600 font-bold bg-brand-50/80'
                : 'text-slate-500 hover:text-slate-800 font-medium'
            }`}
          >
            <Icon className="w-[18px] h-[18px] mb-0.5" />
            <span className="text-[10px] leading-tight">{item.label}</span>
          </button>
        );
      })}
      <button
        type="button"
        onClick={onOpenMore}
        className={`relative flex flex-col items-center justify-center min-w-[58px] py-1 px-2 rounded-xl transition active:scale-95 ${
          isMoreActive
            ? 'text-brand-600 font-bold bg-brand-50/80'
            : 'text-slate-500 hover:text-slate-800 font-medium'
        }`}
      >
        <Menu className="w-[18px] h-[18px] mb-0.5" />
        <span className="text-[10px] leading-tight">More</span>
      </button>
    </nav>
  );
};
