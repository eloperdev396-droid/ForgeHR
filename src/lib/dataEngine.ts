import Papa from 'papaparse';
import {
  DatasetSummary,
  EmployeeRecord,
  RecordType,
  WorkforceFilters,
} from '../types/workforce';

export const DEFAULT_CSV_URL =
  '/assets/aistudio/Forge_Oil_and_Gas_Employee_Attrition__1__c10d79eb.csv';
export const DEFAULT_REFERENCE_DATE = '2026-12-01';

const REQUIRED_COLUMNS = [
  'Employee_ID',
  'Record_Type',
  'Snapshot_Date',
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
  'Tenure_Months',
  'Annual_Salary_CAD',
  'Overtime_Hours_Last_30_Days',
  'Workload_Score',
  'Job_Satisfaction_Score',
  'Work_Life_Balance_Score',
  'Manager_Support_Score',
  'Engagement_Score',
  'Performance_Rating',
  'Training_Hours_Last_90_Days',
  'Absence_Days_Last_90_Days',
  'Months_Since_Last_Promotion',
  'Estimated_Replacement_Cost_CAD',
  'Attrition_Within_90_Days',
  'Exit_Date',
  'Employment_Status',
];

function toNumberOrNull(val: unknown): number | null {
  if (val === undefined || val === null) return null;
  const trimmed = String(val).trim();
  if (trimmed === '' || trimmed.toLowerCase() === 'na' || trimmed.toLowerCase() === 'null') {
    return null;
  }
  const n = Number(trimmed);
  return Number.isFinite(n) ? n : null;
}

function toStringClean(val: unknown): string {
  if (val === undefined || val === null) return '';
  return String(val).trim();
}

export function daysBetween(startIso: string, endIso: string): number | null {
  const s = Date.parse(startIso);
  const e = Date.parse(endIso);
  if (!Number.isFinite(s) || !Number.isFinite(e)) return null;
  return (e - s) / 86400000;
}

export function isEligibleForHorizon(
  record: EmployeeRecord,
  horizonDays: 30 | 60 | 90,
  referenceDate: string
): boolean {
  if (record.Record_Type !== 'Historical') return false;
  const followUpDays = daysBetween(record.Snapshot_Date, referenceDate);
  if (followUpDays === null || followUpDays < horizonDays) return false;
  if (record.Attrition_Within_90_Days === null) return false;
  if (horizonDays < 90 && record.Attrition_Within_90_Days === 1) {
    if (!record.Exit_Date) return false;
    const exitDelta = daysBetween(record.Snapshot_Date, record.Exit_Date);
    if (exitDelta === null || exitDelta < 0) return false;
  }
  return true;
}

export function getHorizonOutcome(
  record: EmployeeRecord,
  horizonDays: 30 | 60 | 90
): 0 | 1 | null {
  if (record.Attrition_Within_90_Days === null) return null;
  if (record.Attrition_Within_90_Days === 0) return 0;
  if (horizonDays === 90) return 1;
  if (!record.Exit_Date) return null;
  const delta = daysBetween(record.Snapshot_Date, record.Exit_Date);
  if (delta === null || delta < 0) return null;
  return delta <= horizonDays ? 1 : 0;
}

export function parseWorkforceCsv(csvText: string, sourceLabel: string): DatasetSummary {
  const parsed = Papa.parse<Record<string, string>>(csvText, {
    header: true,
    skipEmptyLines: true,
    transformHeader: (h) => h.trim(),
  });

  if (parsed.errors && parsed.errors.length > 0 && parsed.data.length === 0) {
    throw new Error(`CSV parsing failed: ${parsed.errors[0].message}`);
  }

  const fields = parsed.meta.fields ?? [];
  const missingCols = REQUIRED_COLUMNS.filter((c) => !fields.includes(c));
  if (missingCols.length > 0) {
    throw new Error(
      `CSV is missing required columns: ${missingCols.slice(0, 6).join(', ')}${
        missingCols.length > 6 ? ` (+${missingCols.length - 6} more)` : ''
      }`
    );
  }

  const warnings: string[] = [];
  const records: EmployeeRecord[] = [];

  for (let idx = 0; idx < parsed.data.length; idx++) {
    const raw = parsed.data[idx];
    const empId = toStringClean(raw.Employee_ID);
    const recTypeRaw = toStringClean(raw.Record_Type);
    if (!empId || !recTypeRaw) continue;

    let recordType: RecordType;
    if (recTypeRaw === 'Historical' || recTypeRaw === 'Current' || recTypeRaw === 'Recent Exit') {
      recordType = recTypeRaw;
    } else {
      warnings.push(`Row ${idx + 2}: unrecognized Record_Type "${recTypeRaw}" skipped.`);
      continue;
    }

    records.push({
      Employee_ID: empId,
      Record_Type: recordType,
      Snapshot_Date: toStringClean(raw.Snapshot_Date),
      Department: toStringClean(raw.Department) || 'Unassigned',
      Job_Role: toStringClean(raw.Job_Role) || 'Unassigned',
      Work_Location: toStringClean(raw.Work_Location) || 'Calgary',
      Work_Arrangement: toStringClean(raw.Work_Arrangement) || 'Office',
      Shift_Pattern: toStringClean(raw.Shift_Pattern) || 'Day',
      Employment_Type: toStringClean(raw.Employment_Type) || 'Permanent',
      Hire_Date: toStringClean(raw.Hire_Date),
      Tenure_Months: toNumberOrNull(raw.Tenure_Months),
      Annual_Salary_CAD: toNumberOrNull(raw.Annual_Salary_CAD),
      Overtime_Hours_Last_30_Days: toNumberOrNull(raw.Overtime_Hours_Last_30_Days),
      Workload_Score: toNumberOrNull(raw.Workload_Score),
      Job_Satisfaction_Score: toNumberOrNull(raw.Job_Satisfaction_Score),
      Work_Life_Balance_Score: toNumberOrNull(raw.Work_Life_Balance_Score),
      Manager_Support_Score: toNumberOrNull(raw.Manager_Support_Score),
      Engagement_Score: toNumberOrNull(raw.Engagement_Score),
      Performance_Rating: toNumberOrNull(raw.Performance_Rating),
      Training_Hours_Last_90_Days: toNumberOrNull(raw.Training_Hours_Last_90_Days),
      Absence_Days_Last_90_Days: toNumberOrNull(raw.Absence_Days_Last_90_Days),
      Months_Since_Last_Promotion: toNumberOrNull(raw.Months_Since_Last_Promotion),
      Estimated_Replacement_Cost_CAD: toNumberOrNull(raw.Estimated_Replacement_Cost_CAD),
      Attrition_Within_90_Days: toNumberOrNull(raw.Attrition_Within_90_Days),
      Exit_Date: toStringClean(raw.Exit_Date) || null,
      Employment_Status: toStringClean(raw.Employment_Status),
    });
  }

  const historical = records.filter((r) => r.Record_Type === 'Historical');
  const current = records.filter((r) => r.Record_Type === 'Current');
  const recentExits = records.filter((r) => r.Record_Type === 'Recent Exit');

  if (historical.length < 30 || current.length === 0) {
    throw new Error(
      `Dataset requires at least 30 Historical records and 1 Current employee record (found ${historical.length} historical, ${current.length} current).`
    );
  }

  const currentDates = current
    .map((r) => r.Snapshot_Date)
    .filter((d) => /^\d{4}-\d{2}-\d{2}$/.test(d))
    .sort();
  const referenceDate =
    currentDates.length > 0 ? currentDates[currentDates.length - 1] : DEFAULT_REFERENCE_DATE;

  const uniqueSorted = (vals: string[]) => Array.from(new Set(vals.filter(Boolean))).sort();

  return {
    records,
    historical,
    current,
    recentExits,
    referenceDate,
    departments: uniqueSorted(records.map((r) => r.Department)),
    jobRoles: uniqueSorted(records.map((r) => r.Job_Role)),
    workLocations: uniqueSorted(records.map((r) => r.Work_Location)),
    shiftPatterns: uniqueSorted(records.map((r) => r.Shift_Pattern)),
    workArrangements: uniqueSorted(records.map((r) => r.Work_Arrangement)),
    employmentTypes: uniqueSorted(records.map((r) => r.Employment_Type)),
    validationWarnings: warnings,
    sourceLabel,
    loadedAt: new Date().toISOString(),
  };
}

export async function loadDefaultWorkforceDataset(): Promise<DatasetSummary> {
  const response = await fetch(DEFAULT_CSV_URL, { cache: 'no-store' });
  if (!response.ok) {
    throw new Error(`Unable to fetch primary dataset (${response.status} ${response.statusText}).`);
  }
  const text = await response.text();
  return parseWorkforceCsv(text, 'Forge_Oil_and_Gas_Employee_Attrition.csv');
}

export function filterRecords(
  records: EmployeeRecord[],
  filters: WorkforceFilters
): EmployeeRecord[] {
  return records.filter((r) => {
    if (filters.department !== 'All' && r.Department !== filters.department) return false;
    if (filters.jobRole !== 'All' && r.Job_Role !== filters.jobRole) return false;
    if (filters.workLocation !== 'All' && r.Work_Location !== filters.workLocation) return false;
    if (filters.shiftPattern !== 'All' && r.Shift_Pattern !== filters.shiftPattern) return false;
    return true;
  });
}

export function mean(nums: (number | null)[]): number {
  const valid = nums.filter((v): v is number => v !== null && Number.isFinite(v));
  if (valid.length === 0) return 0;
  return valid.reduce((a, b) => a + b, 0) / valid.length;
}

export function pearsonCorrelation(xs: number[], ys: number[]): number {
  if (xs.length !== ys.length || xs.length < 3) return 0;
  const mx = xs.reduce((a, b) => a + b, 0) / xs.length;
  const my = ys.reduce((a, b) => a + b, 0) / ys.length;
  let num = 0;
  let dx = 0;
  let dy = 0;
  for (let i = 0; i < xs.length; i++) {
    const vx = xs[i] - mx;
    const vy = ys[i] - my;
    num += vx * vy;
    dx += vx * vx;
    dy += vy * vy;
  }
  const denom = Math.sqrt(dx * dy);
  return denom === 0 ? 0 : num / denom;
}

export interface CorrelationMatrixData {
  labels: string[];
  matrix: number[][];
}

export function computeCorrelationMatrix(
  historicalRecords: EmployeeRecord[],
  referenceDate: string
): CorrelationMatrixData {
  const eligible = historicalRecords.filter((r) => isEligibleForHorizon(r, 90, referenceDate));
  const vars: { key: keyof EmployeeRecord; label: string }[] = [
    { key: 'Attrition_Within_90_Days', label: '90d Attrition' },
    { key: 'Job_Satisfaction_Score', label: 'Job Satisfaction' },
    { key: 'Overtime_Hours_Last_30_Days', label: 'Monthly Overtime' },
    { key: 'Engagement_Score', label: 'Engagement' },
    { key: 'Workload_Score', label: 'Workload' },
    { key: 'Manager_Support_Score', label: 'Manager Support' },
    { key: 'Work_Life_Balance_Score', label: 'Work-Life Balance' },
    { key: 'Months_Since_Last_Promotion', label: 'Since Promotion' },
    { key: 'Training_Hours_Last_90_Days', label: 'Training Hours' },
    { key: 'Annual_Salary_CAD', label: 'Annual Salary' },
  ];

  const matrix: number[][] = vars.map(() => vars.map(() => 0));
  for (let i = 0; i < vars.length; i++) {
    for (let j = i; j < vars.length; j++) {
      if (i === j) {
        matrix[i][j] = 1;
        continue;
      }
      const xs: number[] = [];
      const ys: number[] = [];
      for (const rec of eligible) {
        const vx = rec[vars[i].key];
        const vy = rec[vars[j].key];
        if (typeof vx === 'number' && typeof vy === 'number') {
          xs.push(vx);
          ys.push(vy);
        }
      }
      const corr = Number(pearsonCorrelation(xs, ys).toFixed(3));
      matrix[i][j] = corr;
      matrix[j][i] = corr;
    }
  }

  return {
    labels: vars.map((v) => v.label),
    matrix,
  };
}
