import React, { useRef } from 'react';
import { Menu, Moon, RefreshCw, Sun, Upload } from 'lucide-react';
import { NavPage } from './Sidebar';

interface HeaderProps {
  activePage: NavPage;
  theme: 'light' | 'dark';
  onToggleTheme: () => void;
  onUploadCsv: (file: File) => void;
  onRefreshDefault: () => void;
  onOpenMobileNav: () => void;
  referenceDate: string;
  sourceLabel: string;
  isLoading: boolean;
}

const PAGE_TITLES: Record<NavPage, string> = {
  executive: 'Executive Dashboard',
  predictive: 'Predictive Analytics',
  simulator: 'Employee Attrition Simulator',
};

function formatDisplayDate(isoDate: string): string {
  if (isoDate === '2026-12-01') return '1 December 2026';
  const parsed = new Date(`${isoDate}T00:00:00`);
  if (Number.isNaN(parsed.getTime())) return isoDate;
  return parsed.toLocaleDateString('en-CA', {
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  });
}

export const Header: React.FC<HeaderProps> = ({
  activePage,
  theme,
  onToggleTheme,
  onUploadCsv,
  onRefreshDefault,
  onOpenMobileNav,
  referenceDate,
  sourceLabel,
  isLoading,
}) => {
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const handleFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (file) {
      onUploadCsv(file);
      e.target.value = '';
    }
  };

  return (
    <header className="sticky top-0 z-30 h-16 bg-white/95 dark:bg-[#14161B]/95 backdrop-blur-sm border-b border-neutral-200 dark:border-neutral-800 px-4 sm:px-6 flex items-center justify-between gap-4">
      <div className="flex items-center gap-3 min-w-0">
        <button
          type="button"
          onClick={onOpenMobileNav}
          aria-label="Open navigation menu"
          className="lg:hidden p-2 -ml-1 rounded-lg text-neutral-600 dark:text-neutral-300 hover:bg-neutral-100 dark:hover:bg-neutral-800"
        >
          <Menu className="w-5 h-5" />
        </button>
        <div className="min-w-0">
          <h1 className="font-display text-base sm:text-lg font-semibold text-[#171717] dark:text-white truncate">
            {PAGE_TITLES[activePage]}
          </h1>
          <div className="hidden sm:flex items-center gap-2 text-xs text-neutral-500 dark:text-neutral-400 truncate">
            <span>Snapshot: {formatDisplayDate(referenceDate)}</span>
            <span aria-hidden="true">·</span>
            <span className="truncate max-w-[260px]">{sourceLabel}</span>
          </div>
        </div>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        <input
          ref={fileInputRef}
          type="file"
          accept=".csv,text/csv"
          onChange={handleFileChange}
          className="hidden"
          aria-label="Upload workforce CSV dataset"
        />

        <button
          type="button"
          onClick={() => fileInputRef.current?.click()}
          disabled={isLoading}
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1C1F26] text-[#171717] dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <Upload className="w-3.5 h-3.5" aria-hidden="true" />
          <span className="hidden sm:inline">Upload CSV</span>
        </button>

        <button
          type="button"
          onClick={onRefreshDefault}
          disabled={isLoading}
          title="Reload dataset and retrain models"
          className="inline-flex items-center gap-1.5 px-3 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1C1F26] text-[#171717] dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
        >
          <RefreshCw
            className={`w-3.5 h-3.5 ${isLoading ? 'animate-spin' : ''}`}
            aria-hidden="true"
          />
          <span className="hidden sm:inline">Refresh</span>
        </button>

        <button
          type="button"
          onClick={onToggleTheme}
          aria-label={theme === 'light' ? 'Switch to dark mode' : 'Switch to light mode'}
          className="inline-flex items-center justify-center w-9 h-9 rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1C1F26] text-[#171717] dark:text-neutral-200 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] transition-colors shrink-0"
        >
          {theme === 'light' ? (
            <Moon className="w-4 h-4" aria-hidden="true" />
          ) : (
            <Sun className="w-4 h-4" aria-hidden="true" />
          )}
        </button>
      </div>
    </header>
  );
};
