import React, { useCallback, useEffect, useState } from 'react';
import { motion } from 'motion/react';
import {
  AlertCircle,
  CheckCircle2,
  Clock,
  Info,
  RefreshCw,
  ShieldAlert,
  SlidersHorizontal,
} from 'lucide-react';
import { simulateIndividualProfile } from '../lib/mlEngine';
import {
  DatasetSummary,
  ModelArtifact,
  SimulatorPredictionResult,
  SimulatorProfile,
} from '../types/workforce';

interface EmployeeAttritionSimulatorProps {
  dataset: DatasetSummary;
  model30: ModelArtifact;
  model60: ModelArtifact;
  model90: ModelArtifact;
}

interface SamplePreset {
  id: string;
  label: string;
  summary: string;
  profile: SimulatorProfile;
}

const SAMPLE_PROFILES: SamplePreset[] = [
  {
    id: 'high-strain',
    label: 'High-Strain Field Technician',
    summary: 'High overtime, low satisfaction, weak manager support',
    profile: {
      Department: 'Maintenance',
      Job_Role: 'Maintenance Technician',
      Work_Location: 'Fort McMurray',
      Work_Arrangement: 'Field',
      Shift_Pattern: 'Night',
      Employment_Type: 'Permanent',
      Annual_Salary_CAD: 96000,
      Tenure_Months: 38,
      Overtime_Hours_Last_30_Days: 27,
      Workload_Score: 5,
      Job_Satisfaction_Score: 1,
      Work_Life_Balance_Score: 2,
      Manager_Support_Score: 2,
      Engagement_Score: 36,
      Performance_Rating: 3,
      Training_Hours_Last_90_Days: 10,
      Absence_Days_Last_90_Days: 4,
      Months_Since_Last_Promotion: 42,
    },
  },
  {
    id: 'mid-career',
    label: 'Mid-Tenure Corporate Engineer',
    summary: 'Moderate overtime, mixed work-life balance, overdue promotion',
    profile: {
      Department: 'Engineering',
      Job_Role: 'Project Engineer',
      Work_Location: 'Calgary',
      Work_Arrangement: 'Office',
      Shift_Pattern: 'Day',
      Employment_Type: 'Permanent',
      Annual_Salary_CAD: 118000,
      Tenure_Months: 84,
      Overtime_Hours_Last_30_Days: 18,
      Workload_Score: 4,
      Job_Satisfaction_Score: 3,
      Work_Life_Balance_Score: 2,
      Manager_Support_Score: 3,
      Engagement_Score: 62,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 20,
      Absence_Days_Last_90_Days: 2,
      Months_Since_Last_Promotion: 48,
    },
  },
  {
    id: 'supported',
    label: 'Supported Operations Specialist',
    summary: 'Balanced workload, strong manager support, high satisfaction',
    profile: {
      Department: 'Production',
      Job_Role: 'Process Engineer',
      Work_Location: 'Grande Prairie',
      Work_Arrangement: 'Field',
      Shift_Pattern: 'Rotational',
      Employment_Type: 'Permanent',
      Annual_Salary_CAD: 136000,
      Tenure_Months: 64,
      Overtime_Hours_Last_30_Days: 6,
      Workload_Score: 2,
      Job_Satisfaction_Score: 5,
      Work_Life_Balance_Score: 4,
      Manager_Support_Score: 5,
      Engagement_Score: 88,
      Performance_Rating: 4,
      Training_Hours_Last_90_Days: 44,
      Absence_Days_Last_90_Days: 1,
      Months_Since_Last_Promotion: 14,
    },
  },
];

export const EmployeeAttritionSimulator: React.FC<EmployeeAttritionSimulatorProps> = ({
  dataset,
  model30,
  model60,
  model90,
}) => {
  const [selectedPreset, setSelectedPreset] = useState<string>(SAMPLE_PROFILES[0].id);
  const [profile, setProfile] = useState<SimulatorProfile>(SAMPLE_PROFILES[0].profile);
  const [validationError, setValidationError] = useState<string | null>(null);
  const [result, setResult] = useState<SimulatorPredictionResult>(() =>
    simulateIndividualProfile(SAMPLE_PROFILES[0].profile, model30, model60, model90)
  );
  const [aiExplanation, setAiExplanation] = useState<string>('');
  const [aiLoading, setAiLoading] = useState<boolean>(false);
  const [aiError, setAiError] = useState<string | null>(null);

  const fetchSimulatorAi = useCallback(
    async (prof: SimulatorProfile, pred: SimulatorPredictionResult) => {
      setAiLoading(true);
      setAiError(null);
      try {
        const res = await fetch('/api/gemini/simulator-insight', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({
            profile: prof,
            prediction: {
              p30Pct: pred.p30 !== null ? Number((pred.p30 * 100).toFixed(1)) : null,
              p60Pct: pred.p60 !== null ? Number((pred.p60 * 100).toFixed(1)) : null,
              p90Pct: Number((pred.p90 * 100).toFixed(1)),
              retention90Pct: Number((pred.retention90 * 100).toFixed(1)),
              likelyWindow: pred.likelyWindow.label,
            },
            drivers: pred.drivers.slice(0, 5).map((d) => ({
              factor: d.label,
              direction: d.direction,
              value: d.currentValue,
            })),
            interventions: pred.interventions,
          }),
        });
        const json = await res.json();
        if (!res.ok) {
          throw new Error(json.error || 'Unable to fetch Gemini explanation.');
        }
        setAiExplanation(json.explanation);
      } catch (err) {
        setAiError(err instanceof Error ? err.message : 'Error generating explanation.');
      } finally {
        setAiLoading(false);
      }
    },
    []
  );

  // Run initial prediction & AI explanation once on mount / dataset reload
  useEffect(() => {
    const initialPred = simulateIndividualProfile(profile, model30, model60, model90);
    setResult(initialPred);
    fetchSimulatorAi(profile, initialPred);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [dataset.loadedAt]);

  const validateProfile = (p: SimulatorProfile): string | null => {
    if (!Number.isFinite(p.Annual_Salary_CAD) || p.Annual_Salary_CAD < 35000 || p.Annual_Salary_CAD > 400000) {
      return 'Annual Salary must be between CA$35,000 and CA$400,000.';
    }
    if (!Number.isFinite(p.Tenure_Months) || p.Tenure_Months < 0 || p.Tenure_Months > 480) {
      return 'Tenure must be between 0 and 480 months.';
    }
    if (
      !Number.isFinite(p.Overtime_Hours_Last_30_Days) ||
      p.Overtime_Hours_Last_30_Days < 0 ||
      p.Overtime_Hours_Last_30_Days > 120
    ) {
      return 'Monthly overtime must be between 0 and 120 hours.';
    }
    if (!Number.isFinite(p.Engagement_Score) || p.Engagement_Score < 0 || p.Engagement_Score > 100) {
      return 'Engagement score must be between 0 and 100.';
    }
    if (
      !Number.isFinite(p.Training_Hours_Last_90_Days) ||
      p.Training_Hours_Last_90_Days < 0 ||
      p.Training_Hours_Last_90_Days > 240
    ) {
      return 'Training hours (90d) must be between 0 and 240.';
    }
    if (
      !Number.isFinite(p.Months_Since_Last_Promotion) ||
      p.Months_Since_Last_Promotion < 0 ||
      p.Months_Since_Last_Promotion > 240
    ) {
      return 'Months since last promotion must be between 0 and 240.';
    }
    if (
      !Number.isFinite(p.Absence_Days_Last_90_Days) ||
      p.Absence_Days_Last_90_Days < 0 ||
      p.Absence_Days_Last_90_Days > 60
    ) {
      return 'Absence days (90d) must be between 0 and 60.';
    }
    return null;
  };

  const handlePredict = (e: React.FormEvent) => {
    e.preventDefault();
    const err = validateProfile(profile);
    if (err) {
      setValidationError(err);
      return;
    }
    setValidationError(null);
    const nextPred = simulateIndividualProfile(profile, model30, model60, model90);
    setResult(nextPred);
    fetchSimulatorAi(profile, nextPred);
  };

  const handleLoadPreset = (preset: SamplePreset) => {
    setSelectedPreset(preset.id);
    setProfile(preset.profile);
    setValidationError(null);
    const nextPred = simulateIndividualProfile(preset.profile, model30, model60, model90);
    setResult(nextPred);
    fetchSimulatorAi(preset.profile, nextPred);
  };

  const pct90 = Math.round(result.p90 * 1000) / 10;
  const retention90Pct = Math.round(result.retention90 * 1000) / 10;
  const radius = 64;
  const circumference = 2 * Math.PI * radius;
  const dashOffset = circumference * (1 - result.p90);

  const riskTier =
    result.p90 >= 0.5
      ? { label: 'Elevated Exit Risk', color: '#DC2626', textClass: 'text-red-600 dark:text-red-400' }
      : result.p90 >= 0.28
        ? { label: 'Moderate Watch', color: '#FF6B00', textClass: 'text-[#FF6B00] dark:text-[#FF8C42]' }
        : { label: 'Strong Retention Outlook', color: '#10B981', textClass: 'text-emerald-600 dark:text-emerald-400' };

  const inputClass =
    'w-full rounded-lg border border-neutral-200 dark:border-neutral-700 bg-white dark:bg-[#1C1F26] px-3 py-2 text-xs font-medium text-[#171717] dark:text-neutral-100 focus:outline-none focus:ring-2 focus:ring-[#FF6B00]/30 focus:border-[#FF6B00]';

  return (
    <div className="space-y-6">
      {/* Ethical Boundary Banner */}
      <div className="rounded-xl bg-[#FFF0E5] dark:bg-[#FF6B00]/10 border border-[#FF6B00]/25 px-4 py-3 flex items-start gap-3">
        <ShieldAlert className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" aria-hidden="true" />
        <p className="text-xs text-[#171717] dark:text-neutral-200 leading-relaxed">
          <strong>Hypothetical &amp; Educational Demonstration Only:</strong> This simulator evaluates hypothetical workplace profiles to help leadership explore supportive retention improvements. It must not be used to rank identifiable employees or make adverse employment decisions.
        </p>
      </div>

      {/* Three Preloaded Sample Profiles */}
      <section aria-label="Sample Hypothetical Profiles">
        <div className="grid grid-cols-1 md:grid-cols-3 gap-3">
          {SAMPLE_PROFILES.map((preset) => {
            const active = selectedPreset === preset.id;
            return (
              <button
                key={preset.id}
                type="button"
                onClick={() => handleLoadPreset(preset)}
                className={`text-left rounded-xl p-4 border transition-colors ${
                  active
                    ? 'bg-white dark:bg-[#14161B] border-[#FF6B00] ring-1 ring-[#FF6B00]/30'
                    : 'bg-white dark:bg-[#14161B] border-neutral-200/80 dark:border-neutral-800 hover:border-[#FF8C42]'
                }`}
              >
                <div className="flex items-center justify-between gap-2">
                  <span className="text-xs font-semibold text-[#171717] dark:text-white">
                    {preset.label}
                  </span>
                  {active && (
                    <span className="text-[11px] font-medium text-[#FF6B00] dark:text-[#FF8C42]">
                      Loaded
                    </span>
                  )}
                </div>
                <p className="mt-1 text-xs text-neutral-500 dark:text-neutral-400">
                  {preset.summary}
                </p>
              </button>
            );
          })}
        </div>
      </section>

      <div className="grid grid-cols-1 xl:grid-cols-12 gap-6 items-start">
        {/* Input Form */}
        <form
          onSubmit={handlePredict}
          className="xl:col-span-6 rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5 space-y-5"
        >
          <div className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
            <div className="flex items-center gap-2">
              <SlidersHorizontal className="w-4 h-4 text-[#FF6B00]" aria-hidden="true" />
              <h2 className="font-display text-base font-semibold text-[#171717] dark:text-white">
                Hypothetical Employee Profile
              </h2>
            </div>
            <span className="text-xs text-neutral-500 dark:text-neutral-400">
              All fields editable
            </span>
          </div>

          {validationError && (
            <div className="rounded-lg border border-red-300 dark:border-red-800 bg-red-50 dark:bg-red-950/30 p-3 text-xs text-red-700 dark:text-red-300 flex items-center gap-2">
              <AlertCircle className="w-4 h-4 shrink-0" />
              <span>{validationError}</span>
            </div>
          )}

          {/* Role & Location */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="sim-dept" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Department
              </label>
              <select
                id="sim-dept"
                value={profile.Department}
                onChange={(e) => setProfile((p) => ({ ...p, Department: e.target.value }))}
                className={inputClass}
              >
                {dataset.departments.map((d) => (
                  <option key={d} value={d}>
                    {d}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-role" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Job Role
              </label>
              <select
                id="sim-role"
                value={profile.Job_Role}
                onChange={(e) => setProfile((p) => ({ ...p, Job_Role: e.target.value }))}
                className={inputClass}
              >
                {dataset.jobRoles.map((r) => (
                  <option key={r} value={r}>
                    {r}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-loc" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Work Location
              </label>
              <select
                id="sim-loc"
                value={profile.Work_Location}
                onChange={(e) => setProfile((p) => ({ ...p, Work_Location: e.target.value }))}
                className={inputClass}
              >
                {dataset.workLocations.map((l) => (
                  <option key={l} value={l}>
                    {l}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-shift" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Shift Pattern
              </label>
              <select
                id="sim-shift"
                value={profile.Shift_Pattern}
                onChange={(e) => setProfile((p) => ({ ...p, Shift_Pattern: e.target.value }))}
                className={inputClass}
              >
                {dataset.shiftPatterns.map((s) => (
                  <option key={s} value={s}>
                    {s}
                  </option>
                ))}
              </select>
            </div>
          </div>

          {/* Numeric Inputs */}
          <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
            <div>
              <label htmlFor="sim-salary" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Annual Salary (CAD)
              </label>
              <input
                id="sim-salary"
                type="number"
                min={35000}
                max={400000}
                step={1000}
                value={profile.Annual_Salary_CAD}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Annual_Salary_CAD: Number(e.target.value) }))
                }
                className={`${inputClass} font-mono-num`}
              />
            </div>

            <div>
              <label htmlFor="sim-tenure" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Tenure (Months)
              </label>
              <input
                id="sim-tenure"
                type="number"
                min={0}
                max={480}
                value={profile.Tenure_Months}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Tenure_Months: Number(e.target.value) }))
                }
                className={`${inputClass} font-mono-num`}
              />
            </div>

            <div>
              <label htmlFor="sim-overtime" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Monthly Overtime (hrs)
              </label>
              <input
                id="sim-overtime"
                type="number"
                min={0}
                max={120}
                value={profile.Overtime_Hours_Last_30_Days}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    Overtime_Hours_Last_30_Days: Number(e.target.value),
                  }))
                }
                className={`${inputClass} font-mono-num`}
              />
            </div>
          </div>

          {/* Sliders: 1-5 Workplace Scores */}
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4 pt-1">
            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-workload" className="font-medium text-neutral-700 dark:text-neutral-200">
                  Workload Score (1–5)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00]">
                  {profile.Workload_Score} / 5
                </span>
              </div>
              <input
                id="sim-workload"
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Workload_Score}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Workload_Score: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-satisfaction" className="font-medium text-neutral-700 dark:text-neutral-200">
                  Job Satisfaction (1–5)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00]">
                  {profile.Job_Satisfaction_Score} / 5
                </span>
              </div>
              <input
                id="sim-satisfaction"
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Job_Satisfaction_Score}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Job_Satisfaction_Score: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-wlb" className="font-medium text-neutral-700 dark:text-neutral-200">
                  Work-Life Balance (1–5)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00]">
                  {profile.Work_Life_Balance_Score} / 5
                </span>
              </div>
              <input
                id="sim-wlb"
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Work_Life_Balance_Score}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Work_Life_Balance_Score: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>

            <div>
              <div className="flex justify-between text-xs mb-1">
                <label htmlFor="sim-mgr" className="font-medium text-neutral-700 dark:text-neutral-200">
                  Management Support (1–5)
                </label>
                <span className="font-mono-num font-semibold text-[#FF6B00]">
                  {profile.Manager_Support_Score} / 5
                </span>
              </div>
              <input
                id="sim-mgr"
                type="range"
                min={1}
                max={5}
                step={1}
                value={profile.Manager_Support_Score}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Manager_Support_Score: Number(e.target.value) }))
                }
                className="w-full forge-slider bg-neutral-200 dark:bg-neutral-700"
              />
            </div>
          </div>

          {/* Engagement, Performance, Training, Promotion */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-3.5">
            <div>
              <label htmlFor="sim-eng" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Engagement (0–100)
              </label>
              <input
                id="sim-eng"
                type="number"
                min={0}
                max={100}
                value={profile.Engagement_Score}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Engagement_Score: Number(e.target.value) }))
                }
                className={`${inputClass} font-mono-num`}
              />
            </div>

            <div>
              <label htmlFor="sim-perf" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Performance (1–5)
              </label>
              <select
                id="sim-perf"
                value={profile.Performance_Rating}
                onChange={(e) =>
                  setProfile((p) => ({ ...p, Performance_Rating: Number(e.target.value) }))
                }
                className={`${inputClass} font-mono-num`}
              >
                {[1, 2, 3, 4, 5].map((v) => (
                  <option key={v} value={v}>
                    {v}
                  </option>
                ))}
              </select>
            </div>

            <div>
              <label htmlFor="sim-train" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Training (90d hrs)
              </label>
              <input
                id="sim-train"
                type="number"
                min={0}
                max={240}
                value={profile.Training_Hours_Last_90_Days}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    Training_Hours_Last_90_Days: Number(e.target.value),
                  }))
                }
                className={`${inputClass} font-mono-num`}
              />
            </div>

            <div>
              <label htmlFor="sim-promo" className="block text-xs font-medium text-neutral-600 dark:text-neutral-300 mb-1">
                Since Promo (mo)
              </label>
              <input
                id="sim-promo"
                type="number"
                min={0}
                max={240}
                value={profile.Months_Since_Last_Promotion}
                onChange={(e) =>
                  setProfile((p) => ({
                    ...p,
                    Months_Since_Last_Promotion: Number(e.target.value),
                  }))
                }
                className={`${inputClass} font-mono-num`}
              />
            </div>
          </div>

          {/* Transparent Editable Model Defaults (Arrangement, Employment Type, Absence Days) */}
          <div className="pt-2 border-t border-neutral-100 dark:border-neutral-800">
            <p className="text-xs font-medium text-neutral-500 dark:text-neutral-400 mb-2.5">
              Additional Model Features (transparent editable defaults)
            </p>
            <div className="grid grid-cols-1 sm:grid-cols-3 gap-3.5">
              <div>
                <label htmlFor="sim-arr" className="block text-xs text-neutral-600 dark:text-neutral-300 mb-1">
                  Work Arrangement
                </label>
                <select
                  id="sim-arr"
                  value={profile.Work_Arrangement}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, Work_Arrangement: e.target.value }))
                  }
                  className={inputClass}
                >
                  {dataset.workArrangements.map((a) => (
                    <option key={a} value={a}>
                      {a}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-emptype" className="block text-xs text-neutral-600 dark:text-neutral-300 mb-1">
                  Employment Type
                </label>
                <select
                  id="sim-emptype"
                  value={profile.Employment_Type}
                  onChange={(e) =>
                    setProfile((p) => ({ ...p, Employment_Type: e.target.value }))
                  }
                  className={inputClass}
                >
                  {dataset.employmentTypes.map((t) => (
                    <option key={t} value={t}>
                      {t}
                    </option>
                  ))}
                </select>
              </div>

              <div>
                <label htmlFor="sim-absence" className="block text-xs text-neutral-600 dark:text-neutral-300 mb-1">
                  Absence Days (90d)
                </label>
                <input
                  id="sim-absence"
                  type="number"
                  min={0}
                  max={60}
                  value={profile.Absence_Days_Last_90_Days}
                  onChange={(e) =>
                    setProfile((p) => ({
                      ...p,
                      Absence_Days_Last_90_Days: Number(e.target.value),
                    }))
                  }
                  className={`${inputClass} font-mono-num`}
                />
              </div>
            </div>
          </div>

          {/* Primary Orange CTA */}
          <button
            type="submit"
            className="w-full py-3 px-5 rounded-lg bg-[#FF6B00] hover:bg-[#E55E00] text-white font-display font-semibold text-sm transition-colors cursor-pointer"
          >
            Predict Employee Attrition
          </button>
        </form>

        {/* Prediction Results */}
        <div className="xl:col-span-6 space-y-6">
          {/* Circular Gauge + Horizon Forecast Timeline */}
          <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
            <div className="flex flex-col sm:flex-row items-center gap-6">
              {/* Animated Circular Probability Gauge */}
              <div className="relative w-40 h-40 shrink-0 flex items-center justify-center">
                <svg className="w-40 h-40 -rotate-90" viewBox="0 0 160 160" aria-hidden="true">
                  <circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke="currentColor"
                    className="text-neutral-100 dark:text-neutral-800"
                    strokeWidth="12"
                  />
                  <motion.circle
                    cx="80"
                    cy="80"
                    r={radius}
                    fill="none"
                    stroke={riskTier.color}
                    strokeWidth="12"
                    strokeLinecap="round"
                    strokeDasharray={circumference}
                    initial={{ strokeDashoffset: circumference }}
                    animate={{ strokeDashoffset: dashOffset }}
                    transition={{ duration: 0.65, ease: [0.16, 1, 0.3, 1] }}
                  />
                </svg>
                <div className="absolute inset-0 flex flex-col items-center justify-center text-center">
                  <span className="text-2xl font-bold font-mono-num text-[#171717] dark:text-white">
                    {pct90.toFixed(1)}%
                  </span>
                  <span className="text-[11px] text-neutral-500 dark:text-neutral-400">
                    90-Day Exit Risk
                  </span>
                </div>
              </div>

              {/* Visual Retention Outlook Summary */}
              <div className="flex-1 min-w-0 space-y-3 text-center sm:text-left">
                <div>
                  <p className={`text-sm font-semibold ${riskTier.textClass}`}>
                    {riskTier.label}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-1">
                    Estimated 90-day retention probability:{' '}
                    <strong className="font-mono-num text-[#171717] dark:text-white">
                      {retention90Pct.toFixed(1)}%
                    </strong>
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                    Model uncertainty band (90% CI):{' '}
                    <span className="font-mono-num">
                      {(result.uncertaintyBand90[0] * 100).toFixed(1)}% –{' '}
                      {(result.uncertaintyBand90[1] * 100).toFixed(1)}%
                    </span>
                  </p>
                </div>

                {/* Horizon Timeline Bar */}
                <div className="grid grid-cols-3 gap-2.5 pt-1">
                  <div className="rounded-lg bg-[#F8F9FC] dark:bg-[#0D0E12] border border-neutral-200/70 dark:border-neutral-800 p-2.5">
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">30-Day Horizon</p>
                    <p className="mt-1 text-sm font-bold font-mono-num text-[#171717] dark:text-white">
                      {result.p30 !== null ? `${(result.p30 * 100).toFixed(1)}%` : 'N/A'}
                    </p>
                    <p className="text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400">
                      {result.retention30 !== null
                        ? `${(result.retention30 * 100).toFixed(1)}% stay`
                        : 'Unsupported'}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#F8F9FC] dark:bg-[#0D0E12] border border-neutral-200/70 dark:border-neutral-800 p-2.5">
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">60-Day Horizon</p>
                    <p className="mt-1 text-sm font-bold font-mono-num text-[#171717] dark:text-white">
                      {result.p60 !== null ? `${(result.p60 * 100).toFixed(1)}%` : 'N/A'}
                    </p>
                    <p className="text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400">
                      {result.retention60 !== null
                        ? `${(result.retention60 * 100).toFixed(1)}% stay`
                        : 'Unsupported'}
                    </p>
                  </div>

                  <div className="rounded-lg bg-[#F8F9FC] dark:bg-[#0D0E12] border border-neutral-200/70 dark:border-neutral-800 p-2.5">
                    <p className="text-[11px] text-neutral-500 dark:text-neutral-400">90-Day Horizon</p>
                    <p className="mt-1 text-sm font-bold font-mono-num text-[#FF6B00] dark:text-[#FF8C42]">
                      {pct90.toFixed(1)}%
                    </p>
                    <p className="text-[11px] font-mono-num text-emerald-600 dark:text-emerald-400">
                      {retention90Pct.toFixed(1)}% stay
                    </p>
                  </div>
                </div>
              </div>
            </div>

            {/* Incremental Resignation Window */}
            <div className="mt-5 pt-4 border-t border-neutral-100 dark:border-neutral-800">
              <div className="flex items-start gap-2.5">
                <Clock className="w-4 h-4 text-[#FF6B00] shrink-0 mt-0.5" aria-hidden="true" />
                <div className="flex-1">
                  <p className="text-xs font-semibold text-[#171717] dark:text-white">
                    Estimated Resignation Time Window: {result.likelyWindow.label}
                  </p>
                  <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 leading-relaxed">
                    {result.likelyWindow.detail}
                  </p>
                  {result.likelyWindow.supported && result.likelyWindow.incrementalProbs && (
                    <div className="mt-2.5 h-2.5 w-full rounded-full overflow-hidden flex bg-neutral-100 dark:bg-neutral-800">
                      <div
                        style={{
                          width: `${result.likelyWindow.incrementalProbs.d0_30 * 100}%`,
                        }}
                        className="bg-[#DC2626]"
                        title={`Days 1–30: ${(result.likelyWindow.incrementalProbs.d0_30 * 100).toFixed(1)}%`}
                      />
                      <div
                        style={{
                          width: `${result.likelyWindow.incrementalProbs.d31_60 * 100}%`,
                        }}
                        className="bg-[#FF6B00]"
                        title={`Days 31–60: ${(result.likelyWindow.incrementalProbs.d31_60 * 100).toFixed(1)}%`}
                      />
                      <div
                        style={{
                          width: `${result.likelyWindow.incrementalProbs.d61_90 * 100}%`,
                        }}
                        className="bg-[#F59E0B]"
                        title={`Days 61–90: ${(result.likelyWindow.incrementalProbs.d61_90 * 100).toFixed(1)}%`}
                      />
                      <div
                        style={{
                          width: `${result.likelyWindow.incrementalProbs.beyond90 * 100}%`,
                        }}
                        className="bg-emerald-500"
                        title={`Retained (>90d): ${(result.likelyWindow.incrementalProbs.beyond90 * 100).toFixed(1)}%`}
                      />
                    </div>
                  )}
                </div>
              </div>
            </div>
          </section>

          {/* Main Workplace Factors Influencing Prediction */}
          <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
            <h3 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
              Main Workplace Factors Influencing Prediction
            </h3>
            <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5 mb-3">
              Profile feature contributions relative to historical workforce average (90-day log-odds)
            </p>
            <div className="space-y-2.5">
              {result.drivers.map((d) => {
                const widthPct = Math.min(100, Math.abs(d.contributionLogOdds) * 90);
                const increases = d.direction === 'increases_risk';
                return (
                  <div key={d.label} className="space-y-1">
                    <div className="flex items-center justify-between text-xs">
                      <span className="font-medium text-[#171717] dark:text-neutral-200">
                        {d.label}{' '}
                        <span className="text-neutral-400 font-normal">({d.currentValue})</span>
                      </span>
                      <span
                        className={`font-mono-num font-medium ${
                          increases
                            ? 'text-[#FF6B00] dark:text-[#FF8C42]'
                            : 'text-emerald-600 dark:text-emerald-400'
                        }`}
                      >
                        {increases ? 'Increases risk' : 'Reduces risk'} (
                        {d.contributionLogOdds >= 0 ? '+' : ''}
                        {d.contributionLogOdds.toFixed(2)})
                      </span>
                    </div>
                    <div className="h-1.5 rounded-full bg-neutral-100 dark:bg-neutral-800 overflow-hidden">
                      <div
                        style={{ width: `${Math.max(6, widthPct)}%` }}
                        className={`h-full rounded-full ${
                          increases ? 'bg-[#FF6B00]' : 'bg-emerald-500'
                        }`}
                      />
                    </div>
                  </div>
                );
              })}
            </div>
          </section>

          {/* Gemini Plain-Language Explanation */}
          <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
            <div className="flex items-center justify-between gap-3 pb-3 border-b border-neutral-100 dark:border-neutral-800">
              <div>
                <h3 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
                  AI Plain-Language Assessment
                </h3>
                <p className="text-xs text-neutral-500 dark:text-neutral-400 mt-0.5">
                  Executive interpretation and supportive guidance
                </p>
              </div>
              <button
                type="button"
                onClick={() => fetchSimulatorAi(profile, result)}
                disabled={aiLoading}
                className="inline-flex items-center gap-1.5 px-2.5 py-1.5 rounded-lg text-xs font-medium bg-[#FFF0E5] text-[#FF6B00] hover:bg-[#FF6B00] hover:text-white dark:bg-[#FF6B00]/15 dark:text-[#FF8C42] transition-colors whitespace-nowrap shrink-0 disabled:opacity-50"
              >
                <RefreshCw
                  className={`w-3.5 h-3.5 ${aiLoading ? 'animate-spin' : ''}`}
                  aria-hidden="true"
                />
                <span>{aiLoading ? 'Explaining...' : 'Refresh'}</span>
              </button>
            </div>

            <div className="mt-3">
              {aiLoading && !aiExplanation ? (
                <div className="space-y-2 animate-pulse">
                  <div className="h-3 bg-neutral-200 dark:bg-neutral-800 rounded w-11/12" />
                  <div className="h-3 bg-neutral-200 dark:bg-neutral-800 rounded w-full" />
                  <div className="h-3 bg-neutral-200 dark:bg-neutral-800 rounded w-4/5" />
                </div>
              ) : aiError ? (
                <div className="rounded-lg border border-amber-300 dark:border-amber-700/60 bg-amber-50 dark:bg-amber-950/30 p-3 text-xs text-amber-900 dark:text-amber-200">
                  {aiError}
                </div>
              ) : (
                <p className="text-xs sm:text-sm leading-relaxed text-neutral-700 dark:text-neutral-200 whitespace-pre-line">
                  {aiExplanation}
                </p>
              )}
            </div>
          </section>

          {/* Recommended Supportive Interventions */}
          <section className="rounded-xl bg-white dark:bg-[#14161B] border border-neutral-200/80 dark:border-neutral-800 p-5">
            <h3 className="font-display text-sm font-semibold text-[#171717] dark:text-white">
              Recommended Supportive Retention Interventions
            </h3>
            <div className="mt-3 space-y-3">
              {result.interventions.map((item) => (
                <div
                  key={item.title}
                  className="flex items-start gap-2.5 text-xs leading-relaxed"
                >
                  <CheckCircle2
                    className="w-4 h-4 text-emerald-600 dark:text-emerald-400 shrink-0 mt-0.5"
                    aria-hidden="true"
                  />
                  <div>
                    <p className="font-semibold text-[#171717] dark:text-white">
                      {item.title}{' '}
                      <span className="font-normal text-neutral-400">· {item.targetFactor}</span>
                    </p>
                    <p className="text-neutral-600 dark:text-neutral-300 mt-0.5">
                      {item.rationale}
                    </p>
                  </div>
                </div>
              ))}
            </div>
            <div className="mt-4 pt-3 border-t border-neutral-100 dark:border-neutral-800 flex items-center gap-2 text-[11px] text-neutral-500 dark:text-neutral-400">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>
                Adjust any working condition on the left and click &ldquo;Predict Employee Attrition&rdquo; to test retention impact.
              </span>
            </div>
          </section>
        </div>
      </div>
    </div>
  );
};
