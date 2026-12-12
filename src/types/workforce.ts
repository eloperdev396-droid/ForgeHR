export type RecordType = 'Historical' | 'Current' | 'Recent Exit';

export interface EmployeeRecord {
  Employee_ID: string;
  Record_Type: RecordType;
  Snapshot_Date: string;
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Hire_Date: string;
  Tenure_Months: number | null;
  Annual_Salary_CAD: number | null;
  Overtime_Hours_Last_30_Days: number | null;
  Workload_Score: number | null;
  Job_Satisfaction_Score: number | null;
  Work_Life_Balance_Score: number | null;
  Manager_Support_Score: number | null;
  Engagement_Score: number | null;
  Performance_Rating: number | null;
  Training_Hours_Last_90_Days: number | null;
  Absence_Days_Last_90_Days: number | null;
  Months_Since_Last_Promotion: number | null;
  Estimated_Replacement_Cost_CAD: number | null;
  Attrition_Within_90_Days: number | null;
  Exit_Date: string | null;
  Employment_Status: string;
}

export interface DatasetSummary {
  records: EmployeeRecord[];
  historical: EmployeeRecord[];
  current: EmployeeRecord[];
  recentExits: EmployeeRecord[];
  referenceDate: string; // e.g., '2026-12-01'
  departments: string[];
  jobRoles: string[];
  workLocations: string[];
  shiftPatterns: string[];
  workArrangements: string[];
  employmentTypes: string[];
  validationWarnings: string[];
  sourceLabel: string;
  loadedAt: string;
}

export interface WorkforceFilters {
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
}

export interface HorizonMetrics {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  eligibleCount: number;
  positiveCount: number;
  baseRate: number;
  trainCount: number;
  testCount: number;
  trainDateRange: [string, string];
  testDateRange: [string, string];
  thresholdUsed: number;
  accuracy: number;
  precision: number;
  recall: number;
  f1: number;
  rocAuc: number;
  brierScore: number;
}

export interface FeatureDriver {
  featureKey: string;
  label: string;
  coefficient: number; // standardized log-odds weight
  oddsRatio: number;
  direction: 'increases_risk' | 'reduces_risk';
}

export interface ModelArtifact {
  horizonDays: 30 | 60 | 90;
  supported: boolean;
  unsupportedReason?: string;
  numericFeatures: string[];
  categoricalFeatures: string[];
  medians: Record<string, number>;
  modes: Record<string, string>;
  means: Record<string, number>;
  stds: Record<string, number>;
  categories: Record<string, string[]>;
  featureNames: string[];
  weights: number[]; // index 0 is intercept
  metrics: HorizonMetrics;
  drivers: FeatureDriver[];
}

export interface WorkforcePrediction {
  employeeId: string;
  department: string;
  jobRole: string;
  workLocation: string;
  shiftPattern: string;
  replacementCost: number;
  p30: number | null;
  p60: number | null;
  p90: number;
}

export interface DepartmentForecast {
  department: string;
  headcount: number;
  expectedDepartures30: number | null;
  expectedDepartures60: number | null;
  expectedDepartures90: number;
  expectedCost90: number;
  avgRisk90: number;
}

export interface WhatIfScenario {
  salaryIncreasePct: number; // 0 to 25
  overtimeReductionPct: number; // 0 to 60
  satisfactionBoost: number; // 0 to 2.0 points (capped at 5)
  workloadReduction: number; // 0 to 2.0 points (floored at 1)
  managerSupportBoost: number; // 0 to 2.0 points (capped at 5)
}

export interface SimulatorProfile {
  Department: string;
  Job_Role: string;
  Work_Location: string;
  Work_Arrangement: string;
  Shift_Pattern: string;
  Employment_Type: string;
  Annual_Salary_CAD: number;
  Tenure_Months: number;
  Overtime_Hours_Last_30_Days: number;
  Workload_Score: number;
  Job_Satisfaction_Score: number;
  Work_Life_Balance_Score: number;
  Manager_Support_Score: number;
  Engagement_Score: number;
  Performance_Rating: number;
  Training_Hours_Last_90_Days: number;
  Absence_Days_Last_90_Days: number;
  Months_Since_Last_Promotion: number;
}

export interface SimulatorContribution {
  label: string;
  contributionLogOdds: number;
  direction: 'increases_risk' | 'reduces_risk';
  currentValue: string;
}

export interface SimulatorPredictionResult {
  p30: number | null;
  p60: number | null;
  p90: number;
  retention30: number | null;
  retention60: number | null;
  retention90: number;
  uncertaintyBand90: [number, number];
  likelyWindow: {
    supported: boolean;
    label: string;
    detail: string;
    incrementalProbs?: {
      d0_30: number;
      d31_60: number;
      d61_90: number;
      beyond90: number;
    };
  };
  drivers: SimulatorContribution[];
  interventions: {
    title: string;
    rationale: string;
    targetFactor: string;
  }[];
}
