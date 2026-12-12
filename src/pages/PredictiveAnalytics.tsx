import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  Banknote,
  ChevronDown,
  ChevronUp,
  Info,
  Layers,
  RotateCcw,
  TrendingDown,
  Users,
} from 'lucide-react';
import type { Data, Layout } from 'plotly.js';
import { KpiCard } from '../components/KpiCard';
import { PlotlyChart } from '../components/PlotlyChart';
import {
  aggregateDepartmentForecasts,
  applyScenarioToEmployee,
  buildSurfaceGrid,
  predictWorkforce,
} from '../lib/mlEngine';
import {
  DatasetSummary,
  ModelArtifact,
  SimulatorProfile,
  WhatIfScenario,
  WorkforcePrediction,
} from '../types/workforce';

interface PredictiveAnalyticsProps {
  dataset: DatasetSummary;
  model30: ModelArtifact;
  model60: ModelArtifact;
  model90: ModelArtifact;
  baselinePredictions: WorkforcePrediction[];
  theme: 'light' | 'dark';
}

function formatCad(amount: number): string {
  return new Intl.NumberFormat('en-CA', {
    style: 'currency',
    currency: 'CAD',
    maximumFractionDigits: 0,
  }).format(amount);
}

function computeUncertainty(preds: WorkforcePrediction[], horizon: 30 | 60 | 90) {
  let sumP = 0;
  let varP = 0;
  let sumCost = 0;
  let varCost = 0;

  for (const item of preds) {
    const p = horizon === 30 ? item.p30 : horizon === 60 ? item.p60 : item.p90;
    if (p === null) return null;
    sumP += p;
    varP += p * (1 - p);
    sumCost += p * item.replacementCost;
    varCost += p * (1 - p) * item.replacementCost * item.replacementCost;
  }
  const sdP = Math.sqrt(varP);
  const sdCost = Math.sqrt(varCost);
  return {
    expected: sumP,
    low: Math.max(0, sumP - 1.645 * sdP),
    high: Math.min(preds.length, sumP + 1.645 * sdP),
    cost: sumCost,
    costLow: Math.max(0, sumCost - 1.645 * sdCost),
    costHigh: sumCost + 1.645 * sdCost,
  };
}

const DEFAULT_SCENARIO: WhatIfScenario = {
  salaryIncreasePct: 0,
  overtimeReductionPct: 0,
  satisfactionBoost: 0,
  workloadReduction: 0,
  managerSupportBoost: 0,
};

export const PredictiveAnalytics: React.FC<PredictiveAnalyticsProps> = ({
  dataset,
  model30,
  model60,
  model90,
  baselinePredictions,
  theme,
}) => {
  const isDark = theme === 'dark';
  const textColor = isDark ? '#E5E7EB' : '#171717';
  const mutedColor = isDark ? '#9CA3AF' : '#6B7280';
  const gridColor = isDark ? 'rgba(255,255,255,0.08)' : 'rgba(0,0,0,0.07)';

  const [surfaceMode, setSurfaceMode] = useState<'3d' | '2d'>('3d');
  const [perfOpen, setPerfOpen] = useState<boolean>(false);
  const [scenario, setScenario] = useState<WhatIfScenario>(DEFAULT_SCENARIO);

  // Horizon uncertainty metrics on current workforce
  const stats30 = useMemo(
    () => (model30.supported ? computeUncertainty(baselinePredictions, 30) : null),
    [baselinePredictions, model30.supported]
  );
  const stats60 = useMemo(
    () => (model60.supported ? computeUncertainty(baselinePredictions, 60) : null),
    [baselinePredictions, model60.supported]
  );
  const stats90 = useMemo(
    () => computeUncertainty(baselinePredictions, 90)!,
    [baselinePredictions]
  );

  // Departmental forecasts
  const deptForecasts = useMemo(
    () => aggregateDepartmentForecasts(baselinePredictions),
    [baselinePredictions]
  );

  const deptForecastChart = useMemo(() => {
    const sorted = [...deptForecasts].sort((a, b) => a.expectedDepartures90 - b.expectedDepartures90);
    const data: Data[] = [
      {
        y: sorted.map((d) => d.department),
        x: sorted.map((d) => Number(d.expectedDepartures90.toFixed(1))),
        type: 'bar',
        orientation: 'h',
        name: 'Expected 90d Exits',
        marker: { color: '#FF6B00' },
        text: sorted.map((d) => `${d.expectedDepartures90.toFixed(1)} (${formatCad(d.expectedCost90)})`),
        textposition: 'outside',
        hovertemplate: '%{y}<br>Expected 90d Exits: %{x:.1f}<br>%{text}<extra></extra>',
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Expected 90-Day Departures (Headcount)' },
        gridcolor: gridColor,
        range: [0, Math.max(12, ...sorted.map((d) => d.expectedDepartures90 + 5))],
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: { automargin: true, tickfont: { size: 11, color: textColor } },
      margin: { t: 12, r: 90, b: 44, l: 120 },
    };
    return { data, layout };
  }, [deptForecasts, textColor, mutedColor, gridColor]);

  // Key factors chart (standardized logistic coefficients)
  const driversChart = useMemo(() => {
    const top = model90.drivers.slice(0, 12).reverse();
    const data: Data[] = [
      {
        y: top.map((d) => d.label),
        x: top.map((d) => Number(d.coefficient.toFixed(3))),
        type: 'bar',
        orientation: 'h',
        marker: {
          color: top.map((d) => (d.coefficient >= 0 ? '#FF6B00' : '#10B981')),
        },
        hovertemplate:
          '%{y}<br>Std. Log-Odds: %{x:+.3f}<br>Odds Ratio: %{customdata:.2f}x<extra></extra>',
        customdata: top.map((d) => d.oddsRatio),
      },
    ];
    const layout: Partial<Layout> = {
      font: { color: textColor, family: 'DM Sans, sans-serif' },
      xaxis: {
        title: { text: 'Standardized Log-Odds Weight (<- Reduces Risk | Increases Risk ->)' },
        gridcolor: gridColor,
        zeroline: true,
        zerolinecolor: mutedColor,
        tickfont: { size: 11, color: mutedColor },
      },
      yaxis: { automargin: true, tickfont: { size: 11, color: textColor } },
      margin: { t: 12, r: 24, b: 48, l: 156 },
    };
    return { data, layout };
  }, [model90.drivers, textColor, mutedColor, gridColor]);

  // Representative profile for 3D Surface
  const representativeProfile: SimulatorProfile = useMemo(() => {
    const m = model90.medians;
    const modes = model90.modes;
    return {
      Department: modes.Department || 'Engineering',
      Job_Role: modes.Job_Role || 'Project Engineer',
      Work_Location: modes.Work_Location || 'Calgary',
      Work_Arrangement: modes.Work_Arrangement || 'Office',
      Shift_Pattern: modes.Shift_Pattern || 'Day',
      Employment_Type: modes.Employment_Type || 'Permanent',
      Annual_Salary_CAD: Math.round(m.Annual_Salary_CAD ?? 115000),
      Tenure_Months: Math.round(m.Tenure_Months ?? 90),
      Overtime_Hours_Last_30_Days: Math.round(m.Overtime_Hours_Last_30_Days ?? 14),
      Workload_Score: Math.round(m.Workload_Score ?? 3),
      Job_Satisfaction_Score: Math.round(m.Job_Satisfaction_Score ?? 3),
      Work_Life_Balance_Score: Math.round(m.Work_Life_Balance_Score ?? 3),
      Manager_Support_Score: Math.round(m.Manager_Support_Score ?? 3),
      Engagement_Score: Math.round(m.Engagement_Score ?? 65),
      Performance_Rating: Math.round(m.Performance_Rating ?? 3),
      Training_Hours_Last_90_Days: Math.round(m.Training_Hours_Last_90_Days ?? 28),
      Absence_Days_Last_90_Days: Math.round(m.Absence_Days_Last_90_Days ?? 2),
      Months_Since_Last_Promotion: Math.round(m.Months_Since_Last_Promotion ?? 28),
    };
  }, [model90]);

  const surfaceData = useMemo(
    () => buildSurfaceGrid(model90, representativeProfile),
    [model90, representativeProfile]
  );

  const surfaceChart = useMemo(() => {
    const colorscale: [number, string][] = [
      [0, '#10B981'],
      [0.35, '#F59E0B'],
      [0.7, '#FF6B00'],
      [1, '#DC2626'],
    ];

    if (surfaceMode === '3d') {
      const data: Data[] = [
        {
          type: 'surface',
          x: surfaceData.overtimeGrid,
          y: surfaceData.satisfactionGrid,
          z: surfaceData.probabilityMatrix,
          colorscale,
          colorbar: {
            title: { text: '90d Risk (%)' },
            thickness: 14,
            tickfont: { color: textColor, size: 10 },
          },
          hovertemplate:
            'Monthly Overtime: %{x} hrs<br>Job Satisfaction: %{y:.2f}/5<br>Predicted 90d Attrition: %{z:.1f}%<extra></extra>',
        },
      ];
      const layout: Partial<Layout> = {
        font: { color: textColor, family: 'DM Sans, sans-serif' },
        scene: {
          xaxis: {
            title: { text: 'Overtime (hrs/mo)' },
            gridcolor: gridColor,
            color: textColor,
          },
          yaxis: {
            title: { text: 'Job Satisfaction (1–5)' },
            gridcolor: gridColor,
            color: textColor,
          },
          zaxis: {
            title: { text: '90d Attrition Prob (%)' },
            gridcolor: gridColor,
            color: textColor,
          },
          camera: { eye: { x: 1.55, y: -1.65, z: 0.95 } },
        },
        margin: { t: 10, r: 10, b: 10, l: 10 },
      };
      return { data, layout };
    } else {
      const data: Data[] = [
        {
          type: 'contour',
          x: surfaceData.overtimeGrid,
          y: surfaceData.satisfactionGrid,
          z: surfaceData.probabilityMatrix,
          colorscale,
          contours: { coloring: 'heatmap', showlabels: true },
          colorbar: {
            title: { text: '90d Risk (%)' },
            thickness: 14,
            tickfont: { color: textColor, size: 10 },
          },
          hovertemplate:
            'Monthly Overtime: %{x} hrs<br>Job Satisfaction: %{y:.2f}/5<br>Predicted 90d Attrition: %{z:.1f}%<extra></extra>',
        },
      ];
      const layout: Partial<Layout> = {
        font: { color: textColor, family: 'DM Sans, sans-serif' },
        xaxis: {
          title: { text: 'Monthly Overtime Hours' },
          gridcolor: gridColor,
          tickfont: { size: 11, color: mutedColor },
        },
        yaxis: {
          title: { text: 'Job Satisfaction Score (1–5)' },
          gridcolor: gridColor,
          tickfont: { size: 11, color: mutedColor },
        },
        margin: { t: 16, r: 24, b: 48, l: 56 },
      };
      return { data, layout };
    }
  }, [surfaceMode, surfaceData, textColor, mutedColor, gridColor]);

  // What-If Scenario Live Inference
  const scenarioHasChanges =
    scenario.salaryIncreasePct > 0 ||
    scenario.overtimeReductionPct > 0 ||
    scenario.satisfactionBoost > 0 ||
    scenario.workloadReduction > 0 ||
    scenario.managerSupportBoost > 0;

  const simulatedPredictions = useMemo(() => {
    if (!scenarioHasChanges) return baselinePredictions;
    const adjustedEmployees = dataset.current.map((emp) => applyScenarioToEmployee(emp, scenario));
    return predictWorkforce(adjustedEmployees, model30, model60, model90);
  }, [dataset.current, scenario, scenarioHasChanges, baselinePredictions, model30, model60, model90]);

  const simStats90 = useMemo(() => computeUncertainty(simulatedPredictions, 90)!, [simulatedPredictions]);
  const simStats60 = useMemo(
    () => (model60.supported ? computeUncertainty(simulatedPredictions, 60) : null),
    [simulatedPredictions, model60.supported]
  );
  const simStats30 = useMemo(
    () => (model30.supported ? computeUncertainty(simulatedPredictions, 30) : null),
    [simulatedPredictions, model30.supported]
  );

  const deltaExits90 = simStats90.expected - stats90.expected;
  const deltaCost90 = simStats90.cost - stats90.cost;

  const horizonArtifacts = [model30, model60, model90];

  return (
    <div className="space-y-6">
      {/* Forecast Summary KPIs */}
      <section aria-label="Workforce Departure Forecasts">
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-4">
          <KpiCard
            label="Expected Exits (30 Days)"
            value={stats30 ? stats30.expected.toFixed(1) : 'Unsupported'}
            subtitle={
              stats30
                ? `90% PI: ${stats30.low.toFixed(1)} – ${stats30.high.toFixed(1)} employees`
                : model30.unsupportedReason || 'Insufficient 30-day exit timestamps'
            }
            icon={Users}
            accent="cyan"
          />
          <KpiCard
            label="Expected Exits (60 Days)"
            value={stats60 ? stats60.expected.toFixed(1) : 'Unsupported'}
            subtitle={
              stats60
                ? `90% PI: ${stats60.low.toFixed(1)} – ${stats60.high.toFixed(1)} employees`
                : model60.unsupportedReason || 'Insufficient 60-day exit timestamps'
            }
            icon={Users}
            accent="amber"
          />
          <KpiCard
            label="Expected Exits (90 Days)"
            value={stats90.expected.toFixed(1)}
            subtitle={`90% PI: ${stats90.low.toFixed(1)} – ${stats90.high.toFixed(1)} of ${dataset.current.length} active`}
            icon={TrendingDown}
            accent="orange"
          />
          <KpiCard
            label="90-Day Replacement Exposure"
            value={formatCad(stats90.cost)}
            subtitle={`90% PI: ${formatCad(stats90.costLow)} – ${formatCad(stats90.costHigh)}`}
            icon={Banknote}
            accent="purple"
          />
        </div>
      </section>

      {/* Interactive 3D Attrition Surface + Key Model Factors */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-7 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="flex flex-wrap items-start justify-between gap-3 mb-2">
            <div>
              <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
                Attrition Probability Surface (90-Day Model)
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                Live inference across Monthly Overtime × Job Satisfaction using median workforce profile ({representativeProfile.Department} · {representativeProfile.Work_Location})
              </p>
            </div>
            <div className="inline-flex items-center p-1 rounded-lg bg-neutral-100 dark:bg-neutral-800 shrink-0">
              <button
                type="button"
                onClick={() => setSurfaceMode('3d')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  surfaceMode === '3d'
                    ? 'bg-white dark:bg-[#14161B] text-[#FF6B00] shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white'
                }`}
              >
                3D Surface
              </button>
              <button
                type="button"
                onClick={() => setSurfaceMode('2d')}
                className={`px-3 py-1 rounded-md text-xs font-medium transition-colors whitespace-nowrap ${
                  surfaceMode === '2d'
                    ? 'bg-white dark:bg-[#14161B] text-[#FF6B00] shadow-xs'
                    : 'text-neutral-600 dark:text-neutral-300 hover:text-[#171717] dark:hover:text-white'
                }`}
              >
                2D Contour
              </button>
            </div>
          </div>

          <PlotlyChart data={surfaceChart.data} layout={surfaceChart.layout} height={400} />
        </section>

        <section className="xl:col-span-5 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Key Factors Associated with Attrition
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Top standardized coefficients from trained L2 logistic regression (association, not causation)
            </p>
          </div>
          <PlotlyChart data={driversChart.data} layout={driversChart.layout} height={400} />
        </section>
      </div>

      {/* Departmental Forecast Chart & Financial Exposure Table */}
      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6">
        <section className="xl:col-span-6 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
          <div className="mb-2">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Forecasted Departures by Department
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Sum of individual predicted 90-day resignation probabilities per department
            </p>
          </div>
          <PlotlyChart
            data={deptForecastChart.data}
            layout={deptForecastChart.layout}
            height={330}
          />
        </section>

        <section className="xl:col-span-6 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5 overflow-hidden">
          <div className="mb-3">
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Departmental Risk &amp; CAD Exposure Breakdown
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Expected exits across 30, 60, and 90 days and risk-weighted replacement costs
            </p>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full text-xs">
              <thead>
                <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                  <th className="text-left py-2.5 pr-3 font-medium">Department</th>
                  <th className="text-right py-2.5 px-2 font-medium">Active</th>
                  <th className="text-right py-2.5 px-2 font-medium">30d</th>
                  <th className="text-right py-2.5 px-2 font-medium">60d</th>
                  <th className="text-right py-2.5 px-2 font-medium">90d</th>
                  <th className="text-right py-2.5 px-2 font-medium">Avg Risk</th>
                  <th className="text-right py-2.5 pl-2 font-medium">90d Cost (CAD)</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                {deptForecasts.map((row) => (
                  <tr
                    key={row.department}
                    className="hover:bg-neutral-50 dark:hover:bg-neutral-800/40 transition-colors"
                  >
                    <td className="py-2.5 pr-3 font-medium text-[#171717] dark:text-white">
                      {row.department}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {row.headcount}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {row.expectedDepartures30 !== null ? row.expectedDepartures30.toFixed(1) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {row.expectedDepartures60 !== null ? row.expectedDepartures60.toFixed(1) : '—'}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                      {row.expectedDepartures90.toFixed(1)}
                    </td>
                    <td className="py-2.5 px-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {(row.avgRisk90 * 100).toFixed(1)}%
                    </td>
                    <td className="py-2.5 pl-2 text-right font-mono-num font-medium text-[#171717] dark:text-neutral-100">
                      {formatCad(row.expectedCost90)}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      </div>

      {/* What-If Workforce Retention Simulator */}
      <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
        <div className="flex flex-wrap items-start justify-between gap-3 pb-4 border-b border-neutral-100 dark:border-neutral-800">
          <div>
            <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
              Workforce What-If Retention Analysis
            </h2>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
              Adjust company-wide retention levers and rerun trained models across all {dataset.current.length} active employees
            </p>
          </div>
          <button
            type="button"
            disabled={!scenarioHasChanges}
            onClick={() => setScenario(DEFAULT_SCENARIO)}
            className="inline-flex items-center gap-1.5 px-3 py-1.5 rounded-lg text-xs font-medium border border-neutral-200 dark:border-neutral-700 text-neutral-700 dark:text-neutral-300 hover:border-[#FF6B00] hover:text-[#FF6B00] disabled:opacity-40 disabled:pointer-events-none transition-colors whitespace-nowrap"
          >
            <RotateCcw className="w-3.5 h-3.5" aria-hidden="true" />
            <span>Reset Scenario</span>
          </button>
        </div>

        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 pt-5">
          {/* Sliders */}
          <div className="lg:col-span-6 space-y-4">
            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="slider-salary" className="font-medium text-[#171717] dark:text-neutral-200">
                  Salary Increase (%)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                  +{scenario.salaryIncreasePct}%
                </span>
              </div>
              <input
                id="slider-salary"
                type="range"
                min={0}
                max={25}
                step={1}
                value={scenario.salaryIncreasePct}
                onChange={(e) =>
                  setScenario((s) => ({ ...s, salaryIncreasePct: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="slider-overtime" className="font-medium text-[#171717] dark:text-neutral-200">
                  Overtime Reduction (%)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                  -{scenario.overtimeReductionPct}%
                </span>
              </div>
              <input
                id="slider-overtime"
                type="range"
                min={0}
                max={60}
                step={5}
                value={scenario.overtimeReductionPct}
                onChange={(e) =>
                  setScenario((s) => ({ ...s, overtimeReductionPct: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="slider-satisfaction" className="font-medium text-[#171717] dark:text-neutral-200">
                  Job Satisfaction Improvement (pts, max 5)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                  +{scenario.satisfactionBoost.toFixed(1)}
                </span>
              </div>
              <input
                id="slider-satisfaction"
                type="range"
                min={0}
                max={2}
                step={0.2}
                value={scenario.satisfactionBoost}
                onChange={(e) =>
                  setScenario((s) => ({ ...s, satisfactionBoost: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="slider-workload" className="font-medium text-[#171717] dark:text-neutral-200">
                  Workload Reduction (pts, min 1)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                  -{scenario.workloadReduction.toFixed(1)}
                </span>
              </div>
              <input
                id="slider-workload"
                type="range"
                min={0}
                max={2}
                step={0.2}
                value={scenario.workloadReduction}
                onChange={(e) =>
                  setScenario((s) => ({ ...s, workloadReduction: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1.5">
                <label htmlFor="slider-manager" className="font-medium text-[#171717] dark:text-neutral-200">
                  Management Support Improvement (pts, max 5)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                  +{scenario.managerSupportBoost.toFixed(1)}
                </span>
              </div>
              <input
                id="slider-manager"
                type="range"
                min={0}
                max={2}
                step={0.2}
                value={scenario.managerSupportBoost}
                onChange={(e) =>
                  setScenario((s) => ({ ...s, managerSupportBoost: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>
          </div>

          {/* Baseline vs Simulated Comparison */}
          <div className="lg:col-span-6 flex flex-col justify-between space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                    <th className="text-left py-2 pr-3 font-medium">Outcome Metric</th>
                    <th className="text-right py-2 px-3 font-medium">Baseline</th>
                    <th className="text-right py-2 px-3 font-medium">Simulated</th>
                    <th className="text-right py-2 pl-3 font-medium">Difference</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                  <tr>
                    <td className="py-3 pr-3 font-medium text-[#171717] dark:text-white">
                      30-Day Expected Exits
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {stats30 ? stats30.expected.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#171717] dark:text-white">
                      {simStats30 ? simStats30.expected.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                      {stats30 && simStats30
                        ? `${(simStats30.expected - stats30.expected).toFixed(1)}`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-3 font-medium text-[#171717] dark:text-white">
                      60-Day Expected Exits
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {stats60 ? stats60.expected.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#171717] dark:text-white">
                      {simStats60 ? simStats60.expected.toFixed(1) : '—'}
                    </td>
                    <td className="py-3 pl-3 text-right font-mono-num font-semibold text-emerald-600 dark:text-emerald-400">
                      {stats60 && simStats60
                        ? `${(simStats60.expected - stats60.expected).toFixed(1)}`
                        : '—'}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-3 font-medium text-[#171717] dark:text-white">
                      90-Day Expected Exits
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {stats90.expected.toFixed(1)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                      {simStats90.expected.toFixed(1)}
                    </td>
                    <td
                      className={`py-3 pl-3 text-right font-mono-num font-semibold ${
                        deltaExits90 <= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#FF6B00]'
                      }`}
                    >
                      {deltaExits90 > 0 ? `+${deltaExits90.toFixed(1)}` : deltaExits90.toFixed(1)}
                    </td>
                  </tr>
                  <tr>
                    <td className="py-3 pr-3 font-medium text-[#171717] dark:text-white">
                      90-Day Replacement Cost Exposure
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                      {formatCad(stats90.cost)}
                    </td>
                    <td className="py-3 px-3 text-right font-mono-num font-semibold text-[#171717] dark:text-white">
                      {formatCad(simStats90.cost)}
                    </td>
                    <td
                      className={`py-3 pl-3 text-right font-mono-num font-semibold ${
                        deltaCost90 <= 0
                          ? 'text-emerald-600 dark:text-emerald-400'
                          : 'text-[#FF6B00]'
                      }`}
                    >
                      {deltaCost90 > 0 ? `+${formatCad(deltaCost90)}` : formatCad(deltaCost90)}
                    </td>
                  </tr>
                </tbody>
              </table>
            </div>

            <div className="rounded-lg border border-neutral-200 dark:border-neutral-800 bg-[#F8F9FC] dark:bg-[#0D0E12] p-3.5 text-xs text-neutral-600 dark:text-neutral-300 flex items-start gap-2.5">
              <Info className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" aria-hidden="true" />
              <p className="leading-relaxed">
                <strong>Model-based simulation notice:</strong> Scenario outcomes are computed from trained logistic regression associations, not guaranteed causal effects. Salary adjustments reflect modest direct sensitivity in synthetic data compared with satisfaction, overtime, and workload improvements.
              </p>
            </div>
          </div>
        </div>
      </section>

      {/* Compact Collapsible Model Performance & Validation */}
      <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800">
        <button
          type="button"
          onClick={() => setPerfOpen((v) => !v)}
          aria-expanded={perfOpen}
          className="w-full flex items-center justify-between gap-4 px-5 py-4 text-left hover:bg-neutral-50/70 dark:hover:bg-neutral-800/30 transition-colors rounded-xl"
        >
          <div className="flex items-center gap-3">
            <Layers className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
            <div>
              <h2 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
                Model Validation, Chronological Split &amp; Performance Metrics
              </h2>
              <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                90-Day ROC-AUC: {model90.metrics.rocAuc.toFixed(3)} · Accuracy:{' '}
                {(model90.metrics.accuracy * 100).toFixed(1)}% · Preprocessing fit strictly on training fold
              </p>
            </div>
          </div>
          {perfOpen ? (
            <ChevronUp className="w-4 h-4 text-neutral-500 shrink-0" />
          ) : (
            <ChevronDown className="w-4 h-4 text-neutral-500 shrink-0" />
          )}
        </button>

        {perfOpen && (
          <div className="px-5 pb-5 pt-2 border-t border-neutral-100 dark:border-neutral-800 space-y-4">
            <div className="overflow-x-auto">
              <table className="w-full text-xs">
                <thead>
                  <tr className="border-b border-neutral-200 dark:border-neutral-800 text-neutral-500 dark:text-neutral-400">
                    <th className="text-left py-2 pr-3 font-medium">Horizon Model</th>
                    <th className="text-right py-2 px-2 font-medium">Train / Test</th>
                    <th className="text-right py-2 px-2 font-medium">Threshold</th>
                    <th className="text-right py-2 px-2 font-medium">Accuracy</th>
                    <th className="text-right py-2 px-2 font-medium">Precision</th>
                    <th className="text-right py-2 px-2 font-medium">Recall</th>
                    <th className="text-right py-2 px-2 font-medium">F1 Score</th>
                    <th className="text-right py-2 px-2 font-medium">ROC-AUC</th>
                    <th className="text-right py-2 pl-2 font-medium">Brier</th>
                  </tr>
                </thead>
                <tbody className="divide-y divide-neutral-100 dark:divide-neutral-800/70">
                  {horizonArtifacts.map((art) => (
                    <tr key={art.horizonDays}>
                      <td className="py-2.5 pr-3 font-medium text-[#171717] dark:text-white">
                        {art.horizonDays}-Day Logistic Regression
                      </td>
                      {art.supported ? (
                        <>
                          <td className="py-2.5 px-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                            {art.metrics.trainCount} / {art.metrics.testCount}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                            {art.metrics.thresholdUsed.toFixed(2)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-[#171717] dark:text-white">
                            {(art.metrics.accuracy * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-[#171717] dark:text-white">
                            {(art.metrics.precision * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-[#171717] dark:text-white">
                            {(art.metrics.recall * 100).toFixed(1)}%
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num text-[#171717] dark:text-white">
                            {art.metrics.f1.toFixed(3)}
                          </td>
                          <td className="py-2.5 px-2 text-right font-mono-num font-semibold text-[#FF6B00] dark:text-[#FF8C42]">
                            {art.metrics.rocAuc.toFixed(3)}
                          </td>
                          <td className="py-2.5 pl-2 text-right font-mono-num text-neutral-600 dark:text-neutral-300">
                            {art.metrics.brierScore.toFixed(3)}
                          </td>
                        </>
                      ) : (
                        <td
                          colSpan={8}
                          className="py-2.5 px-2 text-neutral-500 dark:text-neutral-400"
                        >
                          <span className="inline-flex items-center gap-1.5">
                            <AlertCircle className="w-3.5 h-3.5 text-amber-500" />
                            {art.unsupportedReason}
                          </span>
                        </td>
                      )}
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>

            <div className="text-xs text-neutral-500 dark:text-neutral-400 leading-relaxed space-y-1">
              <p>
                <strong>Training window:</strong> {model90.metrics.trainDateRange[0]} to{' '}
                {model90.metrics.trainDateRange[1]} · <strong>Holdout test window:</strong>{' '}
                {model90.metrics.testDateRange[0]} to {model90.metrics.testDateRange[1]}.
              </p>
              <p>
                <strong>Limitations &amp; Governance:</strong> Identifiers (`Employee_ID`), dates (`Snapshot_Date`, `Hire_Date`, `Exit_Date`), status/outcome columns, and protected attributes are strictly excluded. Probabilities are calibrated to historical base rates on synthetic data; individual outcomes depend on unmeasured real-world factors.
              </p>
            </div>
          </div>
        )}
      </section>
    </div>
  );
};
