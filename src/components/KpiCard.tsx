import React from 'react';
import { LucideIcon } from 'lucide-react';

interface KpiCardProps {
  label: string;
  value: string;
  subtitle: string;
  icon: LucideIcon;
  accent?: 'orange' | 'emerald' | 'amber' | 'cyan' | 'purple' | 'neutral';
}

const ACCENT_MAP: Record<NonNullable<KpiCardProps['accent']>, string> = {
  orange: 'bg-[#FFF0E5] text-[#FF6B00] dark:bg-[#FF6B00]/15 dark:text-[#FF8C42]',
  emerald: 'bg-emerald-50 text-emerald-700 dark:bg-emerald-500/15 dark:text-emerald-400',
  amber: 'bg-amber-50 text-amber-700 dark:bg-amber-500/15 dark:text-amber-400',
  cyan: 'bg-cyan-50 text-cyan-700 dark:bg-cyan-500/15 dark:text-cyan-400',
  purple: 'bg-violet-50 text-violet-700 dark:bg-violet-500/15 dark:text-violet-400',
  neutral: 'bg-neutral-100 text-neutral-700 dark:bg-neutral-800 dark:text-neutral-300',
};

export const KpiCard: React.FC<KpiCardProps> = ({
  label,
  value,
  subtitle,
  icon: Icon,
  accent = 'orange',
}) => {
  return (
    <div className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-4 transition-colors">
      <div className="flex items-start justify-between gap-3">
        <div className="min-w-0">
          <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 truncate">
            {label}
          </p>
          <p className="mt-2 text-2xl font-bold tracking-tight text-[#171717] dark:text-white font-mono-num">
            {value}
          </p>
        </div>
        <div
          className={`w-9 h-9 rounded-lg flex items-center justify-center shrink-0 ${ACCENT_MAP[accent]}`}
        >
          <Icon className="w-4 h-4" aria-hidden="true" />
        </div>
      </div>
      <p className="mt-2.5 text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed">
        {subtitle}
      </p>
    </div>
  );
};
