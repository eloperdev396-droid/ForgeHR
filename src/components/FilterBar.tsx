import React from 'react';
import { RotateCcw } from 'lucide-react';
import { WorkforceFilters } from '../types/workforce';

interface FilterBarProps {
  filters: WorkforceFilters;
  onChange: (next: WorkforceFilters) => void;
  departments: string[];
  jobRoles: string[];
  workLocations: string[];
  shiftPatterns: string[];
}

export const FilterBar: React.FC<FilterBarProps> = ({
  filters,
  onChange,
  departments,
  jobRoles,
  workLocations,
  shiftPatterns,
}) => {
  const hasActiveFilter =
    filters.department !== 'All' ||
    filters.jobRole !== 'All' ||
    filters.workLocation !== 'All' ||
    filters.shiftPattern !== 'All';

  const selectClass =
    'w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1C1F26] px-3 py-2 text-xs font-medium text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 focus:border-[#FF6B00]';

  return (
    <div className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-4">
      <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-5 gap-3 items-end">
        <div>
          <label
            htmlFor="filter-department"
            className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5"
          >
            Department
          </label>
          <select
            id="filter-department"
            value={filters.department}
            onChange={(e) => onChange({ ...filters, department: e.target.value })}
            className={selectClass}
          >
            <option value="All">All Departments</option>
            {departments.map((d) => (
              <option key={d} value={d}>
                {d}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-role"
            className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5"
          >
            Job Role
          </label>
          <select
            id="filter-role"
            value={filters.jobRole}
            onChange={(e) => onChange({ ...filters, jobRole: e.target.value })}
            className={selectClass}
          >
            <option value="All">All Job Roles</option>
            {jobRoles.map((r) => (
              <option key={r} value={r}>
                {r}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-location"
            className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5"
          >
            Work Location
          </label>
          <select
            id="filter-location"
            value={filters.workLocation}
            onChange={(e) => onChange({ ...filters, workLocation: e.target.value })}
            className={selectClass}
          >
            <option value="All">All Locations</option>
            {workLocations.map((l) => (
              <option key={l} value={l}>
                {l}
              </option>
            ))}
          </select>
        </div>

        <div>
          <label
            htmlFor="filter-shift"
            className="block text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-1.5"
          >
            Shift Pattern
          </label>
          <select
            id="filter-shift"
            value={filters.shiftPattern}
            onChange={(e) => onChange({ ...filters, shiftPattern: e.target.value })}
            className={selectClass}
          >
            <option value="All">All Shifts</option>
            {shiftPatterns.map((s) => (
              <option key={s} value={s}>
                {s}
              </option>
            ))}
          </select>
        </div>

        <div className="flex items-center justify-end">
          <button
            type="button"
            disabled={!hasActiveFilter}
            onClick={() =>
              onChange({
                department: 'All',
                jobRole: 'All',
                workLocation: 'All',
                shiftPattern: 'All',
              })
            }
            className="w-full sm:w-auto inline-flex items-center justify-center gap-1.5 px-3.5 py-2 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-[#FF6B00] hover:text-[#FF6B00] dark:hover:text-[#FF8C42] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Filters</span>
          </button>
        </div>
      </div>
    </div>
  );
};
