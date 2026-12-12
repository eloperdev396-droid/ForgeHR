import React, { useCallback, useEffect, useMemo, useState } from 'react';
import { AlertCircle, X } from 'lucide-react';
import { Header } from './components/Header';
import { NavPage, Sidebar } from './components/Sidebar';
import { loadDefaultWorkforceDataset, parseWorkforceCsv } from './lib/dataEngine';
import { predictWorkforce, trainHorizonModel } from './lib/mlEngine';
import { EmployeeAttritionSimulator } from './pages/EmployeeAttritionSimulator';
import { ExecutiveDashboard } from './pages/ExecutiveDashboard';
import { PredictiveAnalytics } from './pages/PredictiveAnalytics';
import { DatasetSummary, WorkforceFilters } from './types/workforce';

const DEFAULT_FILTERS: WorkforceFilters = {
  department: 'All',
  jobRole: 'All',
  workLocation: 'All',
  shiftPattern: 'All',
};

export default function App() {
  const [activePage, setActivePage] = useState<NavPage>('executive');
  const [sidebarCollapsed, setSidebarCollapsed] = useState<boolean>(false);
  const [mobileNavOpen, setMobileNavOpen] = useState<boolean>(false);

  const [theme, setTheme] = useState<'light' | 'dark'>(() => {
    try {
      const saved = localStorage.getItem('forge-theme');
      return saved === 'dark' ? 'dark' : 'light';
    } catch {
      return 'light';
    }
  });

  useEffect(() => {
    try {
      localStorage.setItem('forge-theme', theme);
    } catch {
      // ignore storage failures
    }
    if (theme === 'dark') {
      document.documentElement.classList.add('dark');
    } else {
      document.documentElement.classList.remove('dark');
    }
  }, [theme]);

  const [dataset, setDataset] = useState<DatasetSummary | null>(null);
  const [loading, setLoading] = useState<boolean>(true);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);
  const [filters, setFilters] = useState<WorkforceFilters>(DEFAULT_FILTERS);

  const loadDefault = useCallback(async () => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const summary = await loadDefaultWorkforceDataset();
      setDataset(summary);
      setFilters(DEFAULT_FILTERS);
    } catch (err) {
      setErrorMsg(
        err instanceof Error ? err.message : 'Unable to load the default Forge Oil & Gas dataset.'
      );
    } finally {
      setLoading(false);
    }
  }, []);

  useEffect(() => {
    loadDefault();
  }, [loadDefault]);

  const handleUploadCsv = async (file: File) => {
    setLoading(true);
    setErrorMsg(null);
    try {
      const text = await file.text();
      const summary = parseWorkforceCsv(text, file.name);
      setDataset(summary);
      setFilters(DEFAULT_FILTERS);
    } catch (err) {
      setErrorMsg(err instanceof Error ? err.message : 'Invalid CSV file uploaded.');
    } finally {
      setLoading(false);
    }
  };

  // Train 30, 60, and 90-day models whenever dataset changes
  const mlState = useMemo(() => {
    if (!dataset) return null;
    const model30 = trainHorizonModel(dataset.historical, 30, dataset.referenceDate);
    const model60 = trainHorizonModel(dataset.historical, 60, dataset.referenceDate);
    const model90 = trainHorizonModel(dataset.historical, 90, dataset.referenceDate);
    const predictions = predictWorkforce(dataset.current, model30, model60, model90);
    return { model30, model60, model90, predictions };
  }, [dataset]);

  return (
    <div className="min-h-screen flex bg-[#F8F9FC] dark:bg-[#0D0E12] text-[#171717] dark:text-[#F4F5F7] transition-colors">
      <Sidebar
        activePage={activePage}
        onSelectPage={setActivePage}
        collapsed={sidebarCollapsed}
        onToggleCollapse={() => setSidebarCollapsed((c) => !c)}
        mobileOpen={mobileNavOpen}
        onCloseMobile={() => setMobileNavOpen(false)}
      />

      <div className="flex-1 min-w-0 flex flex-col">
        <Header
          activePage={activePage}
          theme={theme}
          onToggleTheme={() => setTheme((t) => (t === 'light' ? 'dark' : 'light'))}
          onUploadCsv={handleUploadCsv}
          onRefreshDefault={loadDefault}
          onOpenMobileNav={() => setMobileNavOpen(true)}
          referenceDate={dataset?.referenceDate ?? '2026-12-01'}
          sourceLabel={dataset?.sourceLabel ?? 'Loading dataset...'}
          isLoading={loading}
        />

        <main className="flex-1 p-4 sm:p-6 max-w-[1600px] w-full mx-auto space-y-5">
          {errorMsg && (
            <div
              role="alert"
              className="rounded-xl border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/40 px-4 py-3 flex items-start justify-between gap-3 text-xs text-red-800 dark:text-red-200"
            >
              <div className="flex items-start gap-2.5">
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div>
                  <p className="font-semibold">Dataset Validation Error</p>
                  <p className="mt-0.5">{errorMsg}</p>
                </div>
              </div>
              <button
                type="button"
                onClick={() => setErrorMsg(null)}
                aria-label="Dismiss error"
                className="p-1 rounded hover:bg-red-100 dark:hover:bg-red-900/40"
              >
                <X className="w-3.5 h-3.5" />
              </button>
            </div>
          )}

          {dataset && dataset.validationWarnings.length > 0 && (
            <div className="rounded-xl border border-amber-300 dark:border-amber-800 bg-amber-50 dark:bg-amber-950/30 px-4 py-2.5 text-xs text-amber-900 dark:text-amber-200">
              <strong>Dataset notices:</strong> {dataset.validationWarnings.slice(0, 3).join(' ')}
            </div>
          )}

          {loading && !dataset ? (
            <div className="space-y-6 animate-pulse">
              <div className="h-20 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200 dark:border-neutral-800" />
              <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
                {[1, 2, 3, 4].map((i) => (
                  <div
                    key={i}
                    className="h-28 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200 dark:border-neutral-800"
                  />
                ))}
              </div>
              <div className="h-80 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200 dark:border-neutral-800" />
            </div>
          ) : dataset && mlState ? (
            <>
              {activePage === 'executive' && (
                <ExecutiveDashboard
                  dataset={dataset}
                  filters={filters}
                  onFiltersChange={setFilters}
                  predictions={mlState.predictions}
                  model90={mlState.model90}
                  theme={theme}
                />
              )}

              {activePage === 'predictive' && (
                <PredictiveAnalytics
                  dataset={dataset}
                  model30={mlState.model30}
                  model60={mlState.model60}
                  model90={mlState.model90}
                  baselinePredictions={mlState.predictions}
                  theme={theme}
                />
              )}

              {activePage === 'simulator' && (
                <EmployeeAttritionSimulator
                  dataset={dataset}
                  model30={mlState.model30}
                  model60={mlState.model60}
                  model90={mlState.model90}
                />
              )}
            </>
          ) : null}
        </main>

        <footer className="border-t border-neutral-200/80 dark:border-neutral-800 px-4 sm:px-6 py-3.5 text-xs text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center justify-between gap-2 max-w-[1600px] w-full mx-auto">
          <span>Forge Oil and Gas · Calgary, Alberta · Synthetic Workforce Dataset</span>
          <span>
            Historical ({dataset?.historical.length ?? 0}) · Current ({dataset?.current.length ?? 0}) · Recent Exits ({dataset?.recentExits.length ?? 0})
          </span>
        </footer>
      </div>
    </div>
  );
}
