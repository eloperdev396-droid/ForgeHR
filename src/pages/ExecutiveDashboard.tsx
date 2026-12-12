import React, { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  Banknote,
  Clock,
  RefreshCw,
  Smile,
  TrendingDown,
  UserMinus,
  Users,
} from 'lucide-react';
import type { Data, Layout } from 'plotly.js';
import { FilterBar } from '../components/FilterBar';
import { KpiCard } from '../components/KpiCard';
import { PlotlyChart } from '../components/PlotlyChart';
import {
  computeCorrelationMatrix,
  filterRecords,
  isEligibleForHorizon,
  mean,
} from '../lib/dataEngine';
import {
  DatasetSummary,
  ModelArtifact,
  WorkforceFilters,
  WorkforcePrediction,
} from '../types/workforce';

interface ExecutiveDashboardProps {
  dataset: DatasetSummary;
  filters: WorkforceFilters;
  onFiltersChange: (next: WorkforceFilters) => void;
  predictions: WorkforcePrediction[];
  model90: ModelArtifact;
  theme: 'light' | 'dark';
}

function formatCad(amount: number): string {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    maximumFractionDigits: 0,
  }).format(amount);
}

export const ExecutiveDashboard: React.FC<ExecutiveDashboardProps> = ({
  dataset,
  filters,
  onFiltersChange,
  predictions,
  model90,
  theme,
}) => {
  const isDark = theme === 'dark';
  const textColor = isDark ? '#E5E7EB' : '#171717';
  const mutedColor = isDark ? '#9CA3AF' : '#6B7280';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  const filteredCurrent = useMemo(
    () => filterRecords(dataset.current, filters),
    [dataset.current, filters]
  );
  const filteredRecentExits = useMemo(
    () => filterRecords(dataset.recentExits, filters),
    [dataset.recentExits, filters]
  );
  const filteredHistoricalEligible = useMemo(
    () =>
      filterRecords(dataset.historical, filters).filter((r) =>
        isEligibleForHorizon(r, 90, dataset.referenceDate)
      ),
    [dataset.historical, filters, dataset.referenceDate]
  );

  const filteredCurrentIds = useMemo(
    () => new Set(filteredCurrent.map((r) => r.Employee_ID)),
    [filteredCurrent]
  );
  const filteredPredictions = useMemo(
    () => predictions.filter((p) => filteredCurrentIds.has(p.employeeId)),
    [predictions, filteredCurrentIds]
  );

  // KPIs
  const totalActive = filteredCurrent.length;
  const recentResignations = filteredRecentExits.length;
  const recentExitCost = filteredRecentExits.reduce(
    (sum, r) => sum + (r.Estimated_Replacement_Cost_CAD ?? 0),
    0
  );

  const histExitCount = filteredHistoricalEligible.filter(
    (r) => r.Attrition_Within_90_Days === 1
  ).length;
  const histAttritionRate =
    filteredHistoricalEligible.length > 0
      ? (histExitCount / filteredHistoricalEligible.length) * 100
      : 0;

  const avgSatisfaction = mean(filteredCurrent.map((r) => r.Job_Satisfaction_Score));
  const avgOvertime = mean(filteredCurrent.map((r) => r.Overtime_Hours_Last_30_Days));

  const expectedDepartures90 = filteredPredictions.reduce((sum, p) => sum + p.p90, 0);
  const expectedReplacementCost90 = filteredPredictions.reduce(
    (sum, p) => sum + p.p90 * p.replacementCost,
    0
  );

  // 1. Historical Attrition Trends (cohort-based, not monthly headcounts)
  const trendChart = useMemo(() => {
    const byDate = new Map<string, { total: number; exits: number }>();
    for (const rec of filteredHistoricalEligible) {
      const entry = byDate.get(rec.Snapshot_Date) ?? { total: 0, exits: 0 };
      entry.total += 1;
      if (rec.Attrition_Within_90_Days === 1) entry.exits += 1;
      byDate.set(rec.Snapshot_Date, entry);
    }
    const dates = Array.from(byDate.keys()).sort();
    const rates = dates.map((d) => {
      const item = byDate.get(d)!;
      return Number(((item.exits / item.total) * 100).toFixed(1));
    });
    const hoverText = dates.map((d) => {
      const item = byDate.get(d)!;
      return `${d}<br>90-Day Rate: ${((item.exits / item.total) * 100).toFixed(1)}%<br>Cohort exits: ${item.exits} of ${item.total} observations`;
    });

    const data: Data[] = [
      {
        x: dates,
        y: rates,
        type: 'scatter',
        mode: 'lines+markers',
        name: 'Cohort 90d Rate',
        line: { color: '#FF6B00', width: 2.5 },
        marker: { color: '#FF8C42', size: 6 },
        text: hoverText,
        hoverinfo: 'text',
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Historical Snapshot Date' },
        gridcolor: gridColor,
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: {
        title: { text: '90-Day Attrition Rate (%)' },
        gridcolor: gridColor,
        rangemode: 'tozero',
        tickfont: { size: 11, color: mutedColor },
      },
      margin: { t: 16, r: 16, b: 48, l: 52 },
    };
    return { data, layout };
  }, [filteredHistoricalEligible, textColor, mutedColor, gridColor]);

  // 2. Attrition Rate by Department
  const deptAttritionChart = useMemo(() => {
    const byDept = new Map<string, { total: number; exits: number }>();
    for (const rec of filteredHistoricalEligible) {
      const entry = byDept.get(rec.Department) ?? { total: 0, exits: 0 };
      entry.total += 1;
      if (rec.Attrition_Within_90_Days === 1) entry.exits += 1;
      byDept.set(rec.Department, entry);
    }
    const items = Array.from(byDept.entries())
      .map(([dept, stats]) => ({
        dept,
        rate: Number(((stats.exits / stats.total) * 100).toFixed(1)),
        total: stats.total,
        exits: stats.exits,
      }))
      .sort((a, b) => a.rate - b.rate);

    const data: Data[] = [
      {
        y: items.map((i) => i.dept),
        x: items.map((i) => i.rate),
        type: 'bar',
        orientation: 'h',
        marker: {
          color: items.map((i) => (i.rate >= 32 ? '#FF6B00' : i.rate >= 27 ? '#F59E0B' : '#10B981')),
          line: { width: 0 },
        },
        text: items.map((i) => `${i.rate}% (${i.exits}/${i.total})`),
        textposition: 'outside',
        hovertemplate: '%{y}: %{x}% (%{text})<extra></extra>',
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Historical 90-Day Attrition Rate (%)' },
        gridcolor: gridColor,
        range: [0, Math.max(45, ...items.map((i) => i.rate + 10))],
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: {
        automargin: true,
        tickfont: { size: 11, color: textColor },
      },
      margin: { t: 12, r: 44, b: 44, l: 120 },
    };
    return { data, layout, items };
  }, [filteredHistoricalEligible, textColor, mutedColor, gridColor]);

  // 3. Job Satisfaction vs Historical Attrition
  const satisfactionChart = useMemo(() => {
    const scores = [1, 2, 3, 4, 5];
    const rates = scores.map((s) => {
      const subset = filteredHistoricalEligible.filter((r) => r.Job_Satisfaction_Score === s);
      if (subset.length === 0) return 0;
      const exits = subset.filter((r) => r.Attrition_Within_90_Days === 1).length;
      return Number(((exits / subset.length) * 100).toFixed(1));
    });
    const counts = scores.map(
      (s) => filteredHistoricalEligible.filter((r) => r.Job_Satisfaction_Score === s).length
    );

    const data: Data[] = [
      {
        x: scores.map((s) => `Score ${s}`),
        y: rates,
        type: 'bar',
        marker: {
          color: ['#FF6B00', '#FF8C42', '#F59E0B', '#06B6D4', '#10B981'],
        },
        text: rates.map((r, i) => `${r}% (n=${counts[i]})`),
        textposition: 'outside',
        hovertemplate: '%{x}<br>90d Attrition: %{y}%<br>%{text}<extra></extra>',
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Job Satisfaction Score (1 = Lowest, 5 = Highest)' },
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: {
        title: { text: '90-Day Attrition Rate (%)' },
        gridcolor: gridColor,
        range: [0, Math.max(55, ...rates.map((r) => r + 10))],
        tickfont: { size: 11, color: mutedColor },
      },
      margin: { t: 16, r: 16, b: 48, l: 52 },
    };
    return { data, layout };
  }, [filteredHistoricalEligible, textColor, mutedColor, gridColor]);

  // 4. Overtime and Workload Analysis
  const overtimeWorkloadChart = useMemo(() => {
    const otBands = [
      { label: '0–7 hrs', min: 0, max: 7 },
      { label: '8–15 hrs', min: 8, max: 15 },
      { label: '16–22 hrs', min: 16, max: 22 },
      { label: '23+ hrs', min: 23, max: 999 },
    ];
    const workloadGroups = [
      { label: 'Low Workload (1–2)', color: '#10B981', match: (w: number) => w <= 2 },
      { label: 'Moderate Workload (3)', color: '#06B6D4', match: (w: number) => w === 3 },
      { label: 'High Workload (4–5)', color: '#FF6B00', match: (w: number) => w >= 4 },
    ];

    const data: Data[] = workloadGroups.map((wg) => ({
      x: otBands.map((b) => b.label),
      y: otBands.map((b) => {
        const sub = filteredHistoricalEligible.filter(
          (r) =>
            r.Overtime_Hours_Last_30_Days !== null &&
            r.Workload_Score !== null &&
            r.Overtime_Hours_Last_30_Days >= b.min &&
            r.Overtime_Hours_Last_30_Days <= b.max &&
            wg.match(r.Workload_Score)
        );
        if (sub.length === 0) return 0;
        const exits = sub.filter((r) => r.Attrition_Within_90_Days === 1).length;
        return Number(((exits / sub.length) * 100).toFixed(1));
      }),
      name: wg.label,
      type: 'bar',
      marker: { color: wg.color },
      hovertemplate: '%{x} · ' + wg.label + '<br>Attrition: %{y}%<extra></extra>',
    }));

    const layout: Partial<Layout> = {
      barmode: 'group',
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Monthly Overtime Band' },
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: {
        title: { text: '90-Day Attrition Rate (%)' },
        gridcolor: gridColor,
        rangemode: 'tozero',
        tickfont: { size: 11, color: mutedColor },
      },
      legend: { orientation: 'h', y: 1.15, x: 0, font: { size: 11 } },
      margin: { t: 36, r: 16, b: 48, l: 52 },
    };
    return { data, layout };
  }, [filteredHistoricalEligible, textColor, mutedColor, gridColor]);

  // 5. Employee Retention Factors (Retained vs Resigned comparison normalized to 0-100 scale)
  const retentionFactorsChart = useMemo(() => {
    const retained = filteredHistoricalEligible.filter((r) => r.Attrition_Within_90_Days === 0);
    const resigned = filteredHistoricalEligible.filter((r) => r.Attrition_Within_90_Days === 1);

    const metrics: {
      label: string;
      getVal: (r: (typeof filteredHistoricalEligible)[number]) => number | null;
      scaleMax: number;
      unit: string;
    }[] = [
      { label: 'Job Satisfaction', getVal: (r) => r.Job_Satisfaction_Score, scaleMax: 5, unit: '/5' },
      { label: 'Engagement', getVal: (r) => r.Engagement_Score, scaleMax: 100, unit: '/100' },
      { label: 'Manager Support', getVal: (r) => r.Manager_Support_Score, scaleMax: 5, unit: '/5' },
      { label: 'Work-Life Balance', getVal: (r) => r.Work_Life_Balance_Score, scaleMax: 5, unit: '/5' },
      { label: 'Training (90d)', getVal: (r) => r.Training_Hours_Last_90_Days, scaleMax: 60, unit: ' hrs' },
      { label: 'Monthly Overtime', getVal: (r) => r.Overtime_Hours_Last_30_Days, scaleMax: 30, unit: ' hrs' },
    ];

    const retVals = metrics.map((m) => mean(retained.map(m.getVal)));
    const resVals = metrics.map((m) => mean(resigned.map(m.getVal)));

    const data: Data[] = [
      {
        y: metrics.map((m) => m.label),
        x: metrics.map((m, idx) => Number(((retVals[idx] / m.scaleMax) * 100).toFixed(1))),
        name: 'Retained (Active at 90d)',
        type: 'bar',
        orientation: 'h',
        marker: { color: '#10B981' },
        customdata: metrics.map((m, idx) => `${retVals[idx].toFixed(1)}${m.unit}`),
        hovertemplate: '%{y} (Retained): %{customdata} (%{x}% of scale)<extra></extra>',
      },
      {
        y: metrics.map((m) => m.label),
        x: metrics.map((m, idx) => Number(((resVals[idx] / m.scaleMax) * 100).toFixed(1))),
        name: 'Resigned (<90d)',
        type: 'bar',
        orientation: 'h',
        marker: { color: '#FF6B00' },
        customdata: metrics.map((m, idx) => `${resVals[idx].toFixed(1)}${m.unit}`),
        hovertemplate: '%{y} (Resigned): %{customdata} (%{x}% of scale)<extra></extra>',
      },
    ];

    const layout: Partial<Layout> = {
      barmode: 'group',
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Normalized Factor Index (% of Scale Maximum)' },
        gridcolor: gridColor,
        range: [0, 105],
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: { automargin: true, tickfont: { size: 11, color: textColor } },
      legend: { orientation: 'h', y: 1.14, x: 0, font: { size: 11 } },
      margin: { t: 32, r: 16, b: 44, l: 120 },
    };
    return { data, layout };
  }, [filteredHistoricalEligible, textColor, mutedColor, gridColor]);

  // 6. Departmental Workforce Distribution (Current active workforce)
  const workforceDistChart = useMemo(() => {
    const counts = new Map<string, number>();
    for (const emp of filteredCurrent) {
      counts.set(emp.Department, (counts.get(emp.Department) ?? 0) + 1);
    }
    const entries = Array.from(counts.entries()).sort((a, b) => b[1] - a[1]);
    const colors = ['#FF6B00', '#FF8C42', '#06B6D4', '#8B5CF6', '#10B981', '#F59E0B', '#3B82F6', '#EC4899', '#64748B'];

    const data: Data[] = [
      {
        x: entries.map((e) => e[0]),
        y: entries.map((e) => e[1]),
        type: 'bar',
        marker: { color: entries.map((_, idx) => colors[idx % colors.length]) },
        text: entries.map((e) => `${e[1]} (${totalActive ? ((e[1] / totalActive) * 100).toFixed(0) : 0}%)`),
        textposition: 'outside',
        hovertemplate: '%{x}<br>Active Headcount: %{y}<extra></extra>',
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        tickangle: -20,
        automargin: true,
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: {
        title: { text: 'Active Employees' },
        gridcolor: gridColor,
        range: [0, Math.max(10, ...entries.map((e) => e[1] + 6))],
        tickfont: { size: 11, color: mutedColor },
      },
      margin: { t: 16, r: 16, b: 64, l: 48 },
    };
    return { data, layout };
  }, [filteredCurrent, totalActive, textColor, mutedColor, gridColor]);

  // 7. Correlation Heat Map
  const corrHeatmap = useMemo(() => {
    const { labels, matrix } = computeCorrelationMatrix(
      filteredHistoricalEligible,
      dataset.referenceDate
    );
    const data: Data[] = [
      {
        z: matrix,
        x: labels,
        y: labels,
        type: 'heatmap',
        zmin: -1,
        zmax: 1,
        colorscale: [
          [0, '#06B6D4'],
          [0.5, isDark ? '#1F242D' : '#F8F9FC'],
          [1, '#FF6B00'],
        ],
        hovertemplate: '%{y} vs %{x}<br>Pearson r: %{z:.2f}<extra></extra>',
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        tickangle: -30,
        automargin: true,
        tickfont: { size: 10, color: mutedColor },
      },
      yaxis: {
        automargin: true,
        autorange: 'reversed',
        tickfont: { size: 10, color: textColor },
      },
      margin: { t: 12, r: 16, b: 78, l: 118 },
    };
    return { data, layout };
  }, [filteredHistoricalEligible, dataset.referenceDate, isDark, textColor, mutedColor]);

  // Gemini AI Executive Summary
  const [aiSummary, setAiSummary] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);
  const lastFetchedSignature = useRef<string>('');

  const fetchExecutiveSummary = useCallback(async () => {
    setAiLoading(true);
    setAiError(null);
    try {
      const payload = {
        filters,
        kpis: {
          activeEmployees: totalActive,
          recentResignationsLastMonth: recentResignations,
          historical90DayAttritionRatePct: Number(histAttritionRate.toFixed(1)),
          eligibleHistoricalSampleSize: filteredHistoricalEligible.length,
          averageSatisfactionOutOf5: Number(avgSatisfaction.toFixed(2)),
          averageMonthlyOvertimeHours: Number(avgOvertime.toFixed(1)),
          expectedDeparturesNext90Days: Number(expectedDepartures90.toFixed(1)),
          estimatedReplacementCostExposureCAD: Math.round(expectedReplacementCost90),
          recentExitsReplacementCostCAD: Math.round(recentExitCost),
        },
        recentExits: filteredRecentExits.map((r) => ({
          department: r.Department,
          role: r.Job_Role,
          location: r.Work_Location,
          exitDate: r.Exit_Date,
          satisfaction: r.Job_Satisfaction_Score,
          managerSupport: r.Manager_Support_Score,
          engagement: r.Engagement_Score,
        })),
        departmentStats: deptAttritionChart.items.slice(-5).reverse(),
        topDrivers: model90.drivers.slice(0, 6).map((d) => ({
          factor: d.label,
          direction: d.direction,
          standardizedLogOdds: Number(d.coefficient.toFixed(3)),
        })),
      };

      const res = await fetch('/api/gemini/executive-summary', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify(payload),
      });
      const json = await res.json();
      if (!res.ok) {
        throw new Error(json.error || 'Failed to generate executive summary.');
      }
      setAiSummary(json.summary);
    } catch (err) {
      setAiError(err instanceof Error ? err.message : 'Unable to reach AI executive summary service.');
    } finally {
      setAiLoading(false);
    }
  }, [
    filters,
    totalActive,
    recentResignations,
    histAttritionRate,
    filteredHistoricalEligible.length,
    avgSatisfaction,
    avgOvertime,
    expectedDepartures90,
    expectedReplacementCost90,
    recentExitCost,
    filteredRecentExits,
    deptAttritionChart.items,
    model90.drivers,
  ]);

  useEffect(() => {
    const sig = `${dataset.loadedAt}|${filters.department}|${filters.jobRole}|${filters.workLocation}|${filters.shiftPattern}`;
    if (lastFetchedSignature.current !== sig && totalActive >= 0) {
      lastFetchedSignature.current = sig;
      fetchExecutiveSummary();
    }
  }, [dataset.loadedAt, filters, totalActive, fetchExecutiveSummary]);

  return (
    <div className="space-y-6">
      {/* Filter Bar */}
      <FilterBar
        filters={filters}
        onChange={onFiltersChange}
        departments={dataset.departments}
        jobRoles={dataset.jobRoles}
        workLocations={dataset.workLocations}
        shiftPatterns={dataset.shiftPatterns}
      />

      {/* 7 Executive KPI Cards */}
      <section aria-label="Key Workforce Metrics">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-7 gap-4">
          <KpiCard
            label="Active Employees"
            value={String(totalActive)}
            subtitle="Current headcount as of 1 Dec 2026"
            icon={Users}
            accent="neutral"
          />
          <KpiCard
            label="Recent Resignations"
            value={String(recentResignations)}
            subtitle={`${formatCad(recentExitCost)} exit replacement cost`}
            icon={UserMinus}
            accent="orange"
          />
          <KpiCard
            label="Historical 90d Rate"
            value={`${histAttritionRate.toFixed(1)}%`}
            subtitle={`${histExitCount} of ${filteredHistoricalEligible.length} eligible records`}
            icon={TrendingDown}
            accent="amber"
          />
          <KpiCard
            label="Avg. Satisfaction"
            value={`${avgSatisfaction.toFixed(2)} / 5`}
            subtitle="Active workforce survey score"
            icon={Smile}
            accent="emerald"
          />
          <KpiCard
            label="Avg. Monthly Overtime"
            value={`${avgOvertime.toFixed(1)} hrs`}
            subtitle="Last 30 days per active employee"
            icon={Clock}
            accent="cyan"
          />
          <KpiCard
            label="Expected 90d Exits"
            value={expectedDepartures90.toFixed(1)}
            subtitle="Model-predicted departures"
            icon={AlertTriangle}
            accent="orange"
          />
          <KpiCard
            label="Replacement Exposure"
            value={formatCad(expectedReplacementCost90)}
            subtitle="90-day risk-weighted CAD exposure"
            icon={Banknote}
            accent="purple"
          />
        </div>
      </section>

      {/* AI Executive Brief + Recent Exits Context */}
      <div className="grid grid-cols-1 xl:grid-cols-3 gap-6 items-stretch">
        <section className="xl:col-span-2 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5 flex flex-col justify-between">
          <div>
            <div className="flex flex-wrap items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <div>
                <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
                  AI Executive Workforce Summary
                </h2>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Synthesized from filtered KPIs and historical model associations · Observational correlation does not prove causation
                </p>
              </div>
              <button
                type="button"
                onClick={fetchExecutiveSummary}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium bg-[#FFF0E5] text-[#FF6B00] hover:bg-[#FF6B00] hover:text-white dark:bg-[#FF6B00]/15 dark:text-[#FF8C42] dark:hover:bg-[#FF6B00] dark:hover:text-white transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{aiLoading ? 'Generating...' : 'Regenerate Brief'}</span>
              </button>
            </div>

            <div className="mt-4">
              {aiLoading && !aiSummary ? (
                <div className="space-y-2.5 animate-pulse">
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-11/12" />
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-full" />
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-4/5" />
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-10/12 mt-3" />
                  <div className="h-3.5 bg-neutral-200 dark:bg-neutral-800 rounded w-3/4" />
                </div>
              ) : aiError ? (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3.5 text-xs text-amber-900 dark:text-amber-200">
                  <p className="font-medium">Unable to generate AI executive summary</p>
                  <p className="mt-1 opacity-90">{aiError}</p>
                </div>
              ) : (
                <div className="text-sm leading-relaxed text-neutral-700 dark:text-neutral-200 whitespace-pre-line">
                  {aiSummary}
                </div>
              )}
            </div>
          </div>
        </section>

        {/* Recent Exits Table */}
        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Recent Voluntary Exits
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Departures recorded in the 30 days prior to 1 Dec 2026
            </p>
          </div>

          {filteredRecentExits.length === 0 ? (
            <p className="mt-6 text-xs text-neutral-500 dark:text-neutral-400">
              No recent exits match the current filters.
            </p>
          ) : (
            <div className="mt-3 divide-y divide-neutral-100 dark:divide-neutral-800">
              {filteredRecentExits.map((exit) => (
                <div key={exit.Employee_ID} className="py-3 first:pt-1 last:pb-0">
                  <div className="flex items-center justify-between gap-2">
                    <span className="text-sm font-semibold text-[#171717] dark:text-white">
                      {exit.Job_Role}
                    </span>
                    <span className="text-xs font-mono-num text-[#FF6B00] dark:text-[#FF8C42]">
                      {exit.Exit_Date}
                    </span>
                  </div>
                  <div className="mt-1 text-xs text-neutral-500 dark:text-neutral-400 flex flex-wrap items-center gap-1.5">
                    <span>{exit.Employee_ID}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exit.Department}</span>
                    <span aria-hidden="true">·</span>
                    <span>{exit.Work_Location}</span>
                  </div>
                  <div className="mt-1.5 text-xs text-neutral-600 dark:text-neutral-300 font-mono-num flex flex-wrap gap-x-3 gap-y-1">
                    <span>Sat: {exit.Job_Satisfaction_Score}/5</span>
                    <span>Mgr: {exit.Manager_Support_Score}/5</span>
                    <span>Eng: {exit.Engagement_Score}/100</span>
                    <span>Cost: {formatCad(exit.Estimated_Replacement_Cost_CAD ?? 0)}</span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </section>
      </div>

      {/* Charts Row 1: Historical Trends + Attrition by Department */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Historical Employee Attrition Trends
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              90-day attrition rate by snapshot cohort (cohort rates, not monthly headcounts)
            </p>
          </div>
          {filteredHistoricalEligible.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-xs text-neutral-500">
              No eligible historical records match the active filters.
            </div>
          ) : (
            <PlotlyChart data={trendChart.data} layout={trendChart.layout} height={300} />
          )}
        </section>

        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Attrition Rate by Department
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Historical 90-day resignation rate across departments with exit/cohort counts
            </p>
          </div>
          {filteredHistoricalEligible.length === 0 ? (
            <div className="h-[300px] flex items-center justify-center text-xs text-neutral-500">
              No eligible historical records match the active filters.
            </div>
          ) : (
            <PlotlyChart data={deptAttritionChart.data} layout={deptAttritionChart.layout} height={300} />
          )}
        </section>
      </div>

      {/* Charts Row 2: Job Satisfaction vs Attrition + Overtime & Workload Analysis */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Job Satisfaction vs. Historical Attrition
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Lower satisfaction scores show substantially higher 90-day departure rates
            </p>
          </div>
          <PlotlyChart data={satisfactionChart.data} layout={satisfactionChart.layout} height={300} />
        </section>

        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Overtime and Workload Analysis
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Combined impact of monthly overtime hours and perceived workload intensity
            </p>
          </div>
          <PlotlyChart
            data={overtimeWorkloadChart.data}
            layout={overtimeWorkloadChart.layout}
            height={300}
          />
        </section>
      </div>

      {/* Charts Row 3: Employee Retention Factors + Departmental Workforce Distribution */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Employee Retention Factors
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Mean factor comparison between retained and resigned historical cohorts
            </p>
          </div>
          <PlotlyChart
            data={retentionFactorsChart.data}
            layout={retentionFactorsChart.layout}
            height={310}
          />
        </section>

        <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Departmental Workforce Distribution
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Active workforce headcount across departments (snapshot {dataset.referenceDate})
            </p>
          </div>
          <PlotlyChart
            data={workforceDistChart.data}
            layout={workforceDistChart.layout}
            height={310}
          />
        </section>
      </div>

      {/* Charts Row 4: Full-Width Correlation Heat Map */}
      <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
        <div className="mb-2">
          <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
            Workforce Variable Correlation Heat Map
          </h2>
          <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
            Pairwise Pearson correlations across eligible historical observations (association only, not causal proof)
          </p>
        </div>
        <PlotlyChart data={corrHeatmap.data} layout={corrHeatmap.layout} height={410} />
      </section>
    </div>
  );
};
