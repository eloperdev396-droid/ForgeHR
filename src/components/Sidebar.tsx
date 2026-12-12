import React from 'react';
import {
  BarChart3,
  ChevronLeft,
  ChevronRight,
  Flame,
  SlidersHorizontal,
  TrendingUp,
} from 'lucide-react';

export type NavPage = 'executive' | 'predictive' | 'simulator';

interface SidebarProps {
  activePage: NavPage;
  onSelectPage: (page: NavPage) => void;
  collapsed: boolean;
  onToggleCollapse: () => void;
  mobileOpen: boolean;
  onCloseMobile: () => void;
}

const NAV_ITEMS: { id: NavPage; label: string; icon: React.ComponentType<{ className?: string }> }[] = [
  { id: 'executive', label: 'Executive Dashboard', icon: BarChart3 },
  { id: 'predictive', label: 'Predictive Analytics', icon: TrendingUp },
  { id: 'simulator', label: 'Employee Attrition Simulator', icon: SlidersHorizontal },
];

export const Sidebar: React.FC<SidebarProps> = ({
  activePage,
  onSelectPage,
  collapsed,
  onToggleCollapse,
  mobileOpen,
  onCloseMobile,
}) => {
  const sidebarContent = (
    <div className="flex flex-col h-full bg-[#171717] text-white border-r border-neutral-800 select-none">
      {/* Brand Lockup */}
      <div className="flex items-center justify-between h-16 px-4 border-b border-neutral-800/80">
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-8 h-8 rounded-lg bg-[#FF6B00] flex items-center justify-center shrink-0">
            <Flame className="w-4 h-4 text-white" aria-hidden="true" />
          </div>
          {!collapsed && (
            <span className="font-display font-bold text-base tracking-tight text-white whitespace-nowrap truncate">
              Forge Oil &amp; Gas
            </span>
          )}
        </div>
        <button
          type="button"
          onClick={onToggleCollapse}
          aria-label={collapsed ? 'Expand sidebar' : 'Collapse sidebar'}
          className="hidden lg:flex items-center justify-center w-7 h-7 rounded-md text-neutral-400 hover:text-white hover:bg-neutral-800 transition-colors shrink-0"
        >
          {collapsed ? (
            <ChevronRight className="w-4 h-4" />
          ) : (
            <ChevronLeft className="w-4 h-4" />
          )}
        </button>
      </div>

      {/* Navigation: Exactly three navigation items */}
      <nav className="flex-1 px-3 py-5 space-y-1.5" aria-label="Primary Navigation">
        {NAV_ITEMS.map((item) => {
          const Icon = item.icon;
          const isActive = activePage === item.id;
          return (
            <button
              key={item.id}
              type="button"
              onClick={() => {
                onSelectPage(item.id);
                onCloseMobile();
              }}
              title={collapsed ? item.label : undefined}
              className={`w-full flex items-center gap-3 px-3 py-2.5 rounded-lg text-sm font-medium transition-colors whitespace-nowrap ${
                isActive
                  ? 'bg-[#FF6B00] text-white'
                  : 'text-neutral-300 hover:text-white hover:bg-neutral-800/80'
              } ${collapsed ? 'justify-center px-2' : ''}`}
            >
              <Icon className="w-4 h-4 shrink-0" aria-hidden="true" />
              {!collapsed && <span className="truncate">{item.label}</span>}
            </button>
          );
        })}
      </nav>

      {/* Quiet Calgary HQ attribution */}
      {!collapsed && (
        <div className="px-4 py-4 border-t border-neutral-800/80 text-xs text-neutral-400 leading-relaxed">
          <p className="font-medium text-neutral-300">Workforce Intelligence</p>
          <p className="mt-0.5">Calgary, Alberta · Synthetic Demo</p>
        </div>
      )}
    </div>
  );

  return (
    <>
      {/* Desktop persistent collapsible sidebar */}
      <aside
        className={`hidden lg:block shrink-0 transition-[width] duration-200 ${
          collapsed ? 'w-[72px]' : 'w-[260px]'
        }`}
      >
        <div className="sticky top-0 h-screen">{sidebarContent}</div>
      </aside>

      {/* Mobile slide-over drawer */}
      {mobileOpen && (
        <div className="fixed inset-0 z-50 lg:hidden flex">
          <div
            className="fixed inset-0 bg-black/50 backdrop-blur-xs"
            onClick={onCloseMobile}
            aria-hidden="true"
          />
          <div className="relative w-64 max-w-[80vw] h-full z-10">{sidebarContent}</div>
        </div>
      )}
    </>
  );
};
