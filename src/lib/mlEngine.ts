import {
  DepartmentForecast,
  EmployeeRecord,
  FeatureDriver,
  HorizonMetrics,
  ModelArtifact,
  SimulatorContribution,
  SimulatorPredictionResult,
  SimulatorProfile,
  WhatIfScenario,
  WorkforcePrediction,
} from '../types/workforce';
import { getHorizonOutcome, isEligibleForHorizon } from './dataEngine';

const NUMERIC_FEATURES = [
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
] as const;

const CATEGORICAL_FEATURES = [
  'Department',
  'Job_Role',
  'Work_Location',
  'Work_Arrangement',
  'Shift_Pattern',
  'Employment_Type',
] as const;

const FEATURE_LABELS: Record<string, string> = {
  Tenure_Months: 'Tenure (Months)',
  Annual_Salary_CAD: 'Annual Salary (CAD)',
  Overtime_Hours_Last_30_Days: 'Monthly Overtime (hrs)',
  Workload_Score: 'Workload Score',
  Job_Satisfaction_Score: 'Job Satisfaction',
  Work_Life_Balance_Score: 'Work-Life Balance',
  Manager_Support_Score: 'Manager Support',
  Engagement_Score: 'Employee Engagement',
  Performance_Rating: 'Performance Rating',
  Training_Hours_Last_90_Days: 'Training Hours (90d)',
  Absence_Days_Last_90_Days: 'Absence Days (90d)',
  Months_Since_Last_Promotion: 'Months Since Promotion',
};

function sigmoid(z: number): number {
  if (z > 30) return 1 - 1e-13;
  if (z < -30) return 1e-13;
  return 1 / (1 + Math.exp(-z));
}

function medianValue(values: number[]): number {
  if (values.length === 0) return 0;
  const sorted = [...values].sort((a, b) => a - b);
  const mid = Math.floor(sorted.length / 2);
  return sorted.length % 2 === 0 ? (sorted[mid - 1] + sorted[mid]) / 2 : sorted[mid];
}

function modeValue(values: string[]): string {
  const counts = new Map<string, number>();
  for (const v of values) {
    if (!v) continue;
    counts.set(v, (counts.get(v) ?? 0) + 1);
  }
  let best = '';
  let bestCount = -1;
  for (const [k, c] of counts.entries()) {
    if (c > bestCount) {
      best = k;
      bestCount = c;
    }
  }
  return best;
}

function formatFeatureLabel(key: string): string {
  if (FEATURE_LABELS[key]) return FEATURE_LABELS[key];
  if (key.includes('=')) {
    const [col, val] = key.split('=');
    const cleanCol = col.replace(/_/g, ' ');
    return `${cleanCol}: ${val}`;
  }
  return key.replace(/_/g, ' ');
}

function computeRocAuc(probs: number[], labels: number[]): number {
  const posCount = labels.filter((y) => y === 1).length;
  const negCount = labels.length - posCount;
  if (posCount === 0 || negCount === 0) return 0.5;

  const pairs = probs
    .map((p, i) => ({ p, y: labels[i] }))
    .sort((a, b) => b.p - a.p);

  let tp = 0;
  let fp = 0;
  let prevTp = 0;
  let prevFp = 0;
  let area = 0;

  let i = 0;
  while (i < pairs.length) {
    let j = i;
    while (j < pairs.length && pairs[j].p === pairs[i].p) {
      if (pairs[j].y === 1) tp++;
      else fp++;
      j++;
    }
    area += ((fp - prevFp) * (tp + prevTp)) / 2;
    prevTp = tp;
    prevFp = fp;
    i = j;
  }
  return area / (posCount * negCount);
}

function evaluateThreshold(probs: number[], labels: number[], threshold: number) {
  let tp = 0;
  let fp = 0;
  let tn = 0;
  let fn = 0;
  for (let i = 0; i < probs.length; i++) {
    const pred = probs[i] >= threshold ? 1 : 0;
    const y = labels[i];
    if (pred === 1 && y === 1) tp++;
    else if (pred === 1 && y === 0) fp++;
    else if (pred === 0 && y === 0) tn++;
    else fn++;
  }
  const accuracy = (tp + tn) / (probs.length || 1);
  const precision = tp + fp > 0 ? tp / (tp + fp) : 0;
  const recall = tp + fn > 0 ? tp / (tp + fn) : 0;
  const f1 = precision + recall > 0 ? (2 * precision * recall) / (precision + recall) : 0;
  return { accuracy, precision, recall, f1 };
}

function findOptimalThresholdOnTrain(probs: number[], labels: number[]): number {
  // For horizons with lower base rates (30d/60d), select threshold maximizing F1 on training fold
  // while keeping 0.5 for balanced/standard 90d if F1 at 0.5 is solid, or tuning cleanly in [0.15, 0.55].
  let bestThreshold = 0.5;
  let bestF1 = -1;
  for (let t = 0.14; t <= 0.55; t += 0.02) {
    const { f1 } = evaluateThreshold(probs, labels, t);
    if (f1 > bestF1) {
      bestF1 = f1;
      bestThreshold = Number(t.toFixed(2));
    }
  }
  return bestThreshold;
}

type FeatureInput = EmployeeRecord | SimulatorProfile | Partial<Record<string, string | number | null>>;

function featurizeRecord(
  rec: FeatureInput,
  medians: Record<string, number>,
  modes: Record<string, string>,
  means: Record<string, number>,
  stds: Record<string, number>,
  categories: Record<string, string[]>
): number[] {
  const row = rec as unknown as Record<string, string | number | null | undefined>;
  const x: number[] = [1]; // intercept
  for (const col of NUMERIC_FEATURES) {
    const raw = row[col];
    const num = typeof raw === 'number' && Number.isFinite(raw) ? raw : medians[col];
    x.push((num - means[col]) / (stds[col] || 1));
  }
  for (const col of CATEGORICAL_FEATURES) {
    const cats = categories[col] ?? [];
    if (cats.length <= 1) continue;
    const raw = typeof row[col] === 'string' && row[col] ? (row[col] as string) : modes[col];
    for (const cat of cats.slice(1)) {
      x.push(raw === cat ? 1 : 0);
    }
  }
  return x;
}

export function trainHorizonModel(
  historicalRecords: EmployeeRecord[],
  horizonDays: 30 | 60 | 90,
  referenceDate: string
): ModelArtifact {
  const eligible = historicalRecords
    .filter((r) => isEligibleForHorizon(r, horizonDays, referenceDate))
    .sort((a, b) => a.Snapshot_Date.localeCompare(b.Snapshot_Date));

  const outcomes = eligible.map((r) => getHorizonOutcome(r, horizonDays));
  const validRows: { record: EmployeeRecord; y: 0 | 1 }[] = [];
  for (let i = 0; i < eligible.length; i++) {
    const y = outcomes[i];
    if (y === 0 || y === 1) {
      validRows.push({ record: eligible[i], y });
    }
  }

  const positiveCount = validRows.filter((r) => r.y === 1).length;
  const unsupportedMetrics = (reason: string): ModelArtifact => ({
    horizonDays,
    supported: false,
    unsupportedReason: reason,
    numericFeatures: [...NUMERIC_FEATURES],
    categoricalFeatures: [...CATEGORICAL_FEATURES],
    medians: {},
    modes: {},
    means: {},
    stds: {},
    categories: {},
    featureNames: [],
    weights: [0],
    metrics: {
      horizonDays,
      supported: false,
      unsupportedReason: reason,
      eligibleCount: validRows.length,
      positiveCount,
      baseRate: validRows.length ? positiveCount / validRows.length : 0,
      trainCount: 0,
      testCount: 0,
      trainDateRange: ['', ''],
      testDateRange: ['', ''],
      thresholdUsed: 0.5,
      accuracy: 0,
      precision: 0,
      recall: 0,
      f1: 0,
      rocAuc: 0.5,
      brierScore: 0,
    },
    drivers: [],
  });

  if (validRows.length < 40 || positiveCount < 8 || validRows.length - positiveCount < 8) {
    return unsupportedMetrics(
      `Insufficient complete ${horizonDays}-day follow-up outcomes (${validRows.length} eligible records, ${positiveCount} exits).`
    );
  }

  // Chronological split: earliest 75% snapshots train, latest 25% snapshots test
  const splitIdx = Math.floor(validRows.length * 0.75);
  const trainSet = validRows.slice(0, splitIdx);
  const testSet = validRows.slice(splitIdx);

  const trainPos = trainSet.filter((r) => r.y === 1).length;
  const testPos = testSet.filter((r) => r.y === 1).length;
  if (trainPos < 4 || testPos < 3) {
    return unsupportedMetrics(
      `Too few exits in chronological split for reliable ${horizonDays}-day evaluation.`
    );
  }

  // Fit preprocessing strictly on training data
  const medians: Record<string, number> = {};
  const means: Record<string, number> = {};
  const stds: Record<string, number> = {};

  for (const col of NUMERIC_FEATURES) {
    const rawVals = trainSet
      .map((r) => r.record[col])
      .filter((v): v is number => typeof v === 'number' && Number.isFinite(v));
    const med = medianValue(rawVals);
    medians[col] = med;

    const imputed = trainSet.map((r) => {
      const v = r.record[col];
      return typeof v === 'number' && Number.isFinite(v) ? v : med;
    });
    const m = imputed.reduce((a, b) => a + b, 0) / imputed.length;
    const variance = imputed.reduce((a, b) => a + (b - m) ** 2, 0) / imputed.length;
    means[col] = m;
    stds[col] = Math.sqrt(variance) || 1;
  }

  const modes: Record<string, string> = {};
  const categories: Record<string, string[]> = {};
  for (const col of CATEGORICAL_FEATURES) {
    const vals = trainSet.map((r) => r.record[col]).filter(Boolean);
    modes[col] = modeValue(vals);
    categories[col] = Array.from(new Set(vals)).sort();
  }

  const featureNames: string[] = ['Intercept', ...NUMERIC_FEATURES];
  for (const col of CATEGORICAL_FEATURES) {
    const cats = categories[col];
    if (cats.length > 1) {
      for (const cat of cats.slice(1)) {
        featureNames.push(`${col}=${cat}`);
      }
    }
  }

  const XTrain = trainSet.map((r) =>
    featurizeRecord(r.record, medians, modes, means, stds, categories)
  );
  const yTrain = trainSet.map((r) => r.y);
  const XTest = testSet.map((r) =>
    featurizeRecord(r.record, medians, modes, means, stds, categories)
  );
  const yTest = testSet.map((r) => r.y);

  // Train L2-regularized Logistic Regression using Adam optimizer for clean convergence
  const dim = featureNames.length;
  const weights = new Array(dim).fill(0);
  // Initialize intercept to log-odds of training base rate
  const p0 = Math.min(Math.max(trainPos / trainSet.length, 0.01), 0.99);
  weights[0] = Math.log(p0 / (1 - p0));

  const mVec = new Array(dim).fill(0);
  const vVec = new Array(dim).fill(0);
  const lr = 0.04;
  const beta1 = 0.9;
  const beta2 = 0.999;
  const eps = 1e-8;
  const l2Lambda = 3.5; // prevents overfitting on small categorical dummy levels
  const epochs = 450;

  for (let epoch = 1; epoch <= epochs; epoch++) {
    const grad = new Array(dim).fill(0);
    for (let i = 0; i < XTrain.length; i++) {
      let z = 0;
      const xi = XTrain[i];
      for (let j = 0; j < dim; j++) z += weights[j] * xi[j];
      const err = sigmoid(z) - yTrain[i];
      for (let j = 0; j < dim; j++) grad[j] += err * xi[j];
    }
    const n = XTrain.length;
    for (let j = 0; j < dim; j++) {
      const reg = j === 0 ? 0 : (l2Lambda * weights[j]) / n;
      const g = grad[j] / n + reg;
      mVec[j] = beta1 * mVec[j] + (1 - beta1) * g;
      vVec[j] = beta2 * vVec[j] + (1 - beta2) * g * g;
      const mHat = mVec[j] / (1 - Math.pow(beta1, epoch));
      const vHat = vVec[j] / (1 - Math.pow(beta2, epoch));
      weights[j] -= (lr * mHat) / (Math.sqrt(vHat) + eps);
    }
  }

  const predictMatrix = (X: number[][]) =>
    X.map((xi) => {
      let z = 0;
      for (let j = 0; j < dim; j++) z += weights[j] * xi[j];
      return sigmoid(z);
    });

  const trainProbs = predictMatrix(XTrain);
  const testProbs = predictMatrix(XTest);

  const thresholdUsed =
    horizonDays === 90 ? 0.45 : findOptimalThresholdOnTrain(trainProbs, yTrain);
  const evalTest = evaluateThreshold(testProbs, yTest, thresholdUsed);
  const rocAuc = computeRocAuc(testProbs, yTest);
  const brierScore =
    testProbs.reduce((acc, p, i) => acc + (p - yTest[i]) ** 2, 0) / (testProbs.length || 1);

  const drivers: FeatureDriver[] = [];
  for (let j = 1; j < dim; j++) {
    const coef = weights[j];
    drivers.push({
      featureKey: featureNames[j],
      label: formatFeatureLabel(featureNames[j]),
      coefficient: coef,
      oddsRatio: Math.exp(coef),
      direction: coef >= 0 ? 'increases_risk' : 'reduces_risk',
    });
  }
  drivers.sort((a, b) => Math.abs(b.coefficient) - Math.abs(a.coefficient));

  const metrics: HorizonMetrics = {
    horizonDays,
    supported: true,
    eligibleCount: validRows.length,
    positiveCount,
    baseRate: positiveCount / validRows.length,
    trainCount: trainSet.length,
    testCount: testSet.length,
    trainDateRange: [trainSet[0].record.Snapshot_Date, trainSet[trainSet.length - 1].record.Snapshot_Date],
    testDateRange: [testSet[0].record.Snapshot_Date, testSet[testSet.length - 1].record.Snapshot_Date],
    thresholdUsed,
    accuracy: evalTest.accuracy,
    precision: evalTest.precision,
    recall: evalTest.recall,
    f1: evalTest.f1,
    rocAuc,
    brierScore,
  };

  return {
    horizonDays,
    supported: true,
    numericFeatures: [...NUMERIC_FEATURES],
    categoricalFeatures: [...CATEGORICAL_FEATURES],
    medians,
    modes,
    means,
    stds,
    categories,
    featureNames,
    weights,
    metrics,
    drivers,
  };
}

export function predictProbability(
  model: ModelArtifact,
  record: FeatureInput
): number {
  if (!model.supported) return 0;
  const x = featurizeRecord(
    record,
    model.medians,
    model.modes,
    model.means,
    model.stds,
    model.categories
  );
  let z = 0;
  for (let j = 0; j < model.weights.length; j++) {
    z += model.weights[j] * x[j];
  }
  return sigmoid(z);
}

export function predictWorkforce(
  currentEmployees: EmployeeRecord[],
  model30: ModelArtifact,
  model60: ModelArtifact,
  model90: ModelArtifact
): WorkforcePrediction[] {
  return currentEmployees.map((emp) => {
    const raw90 = predictProbability(model90, emp);
    const raw60 = model60.supported ? Math.min(raw90, predictProbability(model60, emp)) : null;
    const raw30 =
      model30.supported && raw60 !== null
        ? Math.min(raw60, predictProbability(model30, emp))
        : model30.supported
          ? Math.min(raw90, predictProbability(model30, emp))
          : null;

    return {
      employeeId: emp.Employee_ID,
      department: emp.Department,
      jobRole: emp.Job_Role,
      workLocation: emp.Work_Location,
      shiftPattern: emp.Shift_Pattern,
      replacementCost:
        emp.Estimated_Replacement_Cost_CAD ?? (emp.Annual_Salary_CAD ? emp.Annual_Salary_CAD * 0.45 : 45000),
      p30: raw30,
      p60: raw60,
      p90: raw90,
    };
  });
}

export function applyScenarioToEmployee(
  emp: EmployeeRecord,
  scenario: WhatIfScenario
): EmployeeRecord {
  const sal = emp.Annual_Salary_CAD ?? 110000;
  const ot = emp.Overtime_Hours_Last_30_Days ?? 14;
  const sat = emp.Job_Satisfaction_Score ?? 3;
  const wk = emp.Workload_Score ?? 3;
  const mgr = emp.Manager_Support_Score ?? 3;
  const eng = emp.Engagement_Score ?? 65;

  const newSal = Math.round(sal * (1 + scenario.salaryIncreasePct / 100));
  const newOt = Math.max(0, ot * (1 - scenario.overtimeReductionPct / 100));
  const newSat = Math.min(5, sat + scenario.satisfactionBoost);
  const newWk = Math.max(1, wk - scenario.workloadReduction);
  const newMgr = Math.min(5, mgr + scenario.managerSupportBoost);
  // Keep engagement consistent if satisfaction rises slightly, or leave raw feature pure to avoid double counting.
  // We keep Engagement_Score fixed so each slider moves ONLY its direct feature without hidden assumptions!
  return {
    ...emp,
    Annual_Salary_CAD: newSal,
    Estimated_Replacement_Cost_CAD:
      emp.Estimated_Replacement_Cost_CAD ?? Math.round(newSal * 0.45),
    Overtime_Hours_Last_30_Days: newOt,
    Job_Satisfaction_Score: newSat,
    Workload_Score: newWk,
    Manager_Support_Score: newMgr,
    Engagement_Score: eng,
  };
}

export function aggregateDepartmentForecasts(
  predictions: WorkforcePrediction[]
): DepartmentForecast[] {
  const map = new Map<string, WorkforcePrediction[]>();
  for (const p of predictions) {
    const arr = map.get(p.department) ?? [];
    arr.push(p);
    map.set(p.department, arr);
  }
  const results: DepartmentForecast[] = [];
  for (const [department, list] of map.entries()) {
    const sum30 = list.every((x) => x.p30 !== null)
      ? list.reduce((a, b) => a + (b.p30 ?? 0), 0)
      : null;
    const sum60 = list.every((x) => x.p60 !== null)
      ? list.reduce((a, b) => a + (b.p60 ?? 0), 0)
      : null;
    const sum90 = list.reduce((a, b) => a + b.p90, 0);
    const sumCost = list.reduce((a, b) => a + b.p90 * b.replacementCost, 0);
    results.push({
      department,
      headcount: list.length,
      expectedDepartures30: sum30,
      expectedDepartures60: sum60,
      expectedDepartures90: sum90,
      expectedCost90: sumCost,
      avgRisk90: sum90 / list.length,
    });
  }
  return results.sort((a, b) => b.expectedDepartures90 - a.expectedDepartures90);
}

export function buildSurfaceGrid(
  model90: ModelArtifact,
  representativeProfile: SimulatorProfile
): {
  overtimeGrid: number[];
  satisfactionGrid: number[];
  probabilityMatrix: number[][];
} {
  const overtimeGrid: number[] = [];
  for (let ot = 0; ot <= 32; ot += 2) {
    overtimeGrid.push(ot);
  }
  const satisfactionGrid: number[] = [];
  for (let sat = 1; sat <= 5; sat += 0.25) {
    satisfactionGrid.push(Number(sat.toFixed(2)));
  }

  // Z[yIdx][xIdx] corresponds to satisfactionGrid[yIdx] and overtimeGrid[xIdx]
  const probabilityMatrix: number[][] = satisfactionGrid.map((sat) =>
    overtimeGrid.map((ot) => {
      const p = predictProbability(model90, {
        ...representativeProfile,
        Overtime_Hours_Last_30_Days: ot,
        Job_Satisfaction_Score: sat,
      });
      return Number((p * 100).toFixed(2));
    })
  );

  return { overtimeGrid, satisfactionGrid, probabilityMatrix };
}

export function simulateIndividualProfile(
  profile: SimulatorProfile,
  model30: ModelArtifact,
  model60: ModelArtifact,
  model90: ModelArtifact
): SimulatorPredictionResult {
  const raw90 = predictProbability(model90, profile as unknown as Record<string, string | number>);
  const raw60 = model60.supported
    ? Math.min(raw90, predictProbability(model60, profile as unknown as Record<string, string | number>))
    : null;
  const raw30 =
    model30.supported && raw60 !== null
      ? Math.min(raw60, predictProbability(model30, profile as unknown as Record<string, string | number>))
      : model30.supported
        ? Math.min(raw90, predictProbability(model30, profile as unknown as Record<string, string | number>))
        : null;

  // Binomial/model uncertainty band (~1.64 * SE from test Brier / effective N)
  const se = Math.sqrt(Math.max(0.002, model90.metrics.brierScore) / 25);
  const low90 = Math.max(0.01, raw90 - 1.64 * se);
  const high90 = Math.min(0.99, raw90 + 1.64 * se);

  // Decompose feature contributions on 90-day model
  const x = featurizeRecord(
    profile as unknown as Record<string, string | number>,
    model90.medians,
    model90.modes,
    model90.means,
    model90.stds,
    model90.categories
  );

  const numericSet = new Set<string>(NUMERIC_FEATURES);
  const drivers: SimulatorContribution[] = [];
  for (let j = 1; j < model90.featureNames.length; j++) {
    const key = model90.featureNames[j];
    const contrib = model90.weights[j] * x[j];
    if (numericSet.has(key)) {
      drivers.push({
        label: formatFeatureLabel(key),
        contributionLogOdds: contrib,
        direction: contrib >= 0 ? 'increases_risk' : 'reduces_risk',
        currentValue: String((profile as unknown as Record<string, number>)[key]),
      });
    } else if (x[j] === 1) {
      drivers.push({
        label: formatFeatureLabel(key),
        contributionLogOdds: contrib,
        direction: contrib >= 0 ? 'increases_risk' : 'reduces_risk',
        currentValue: 'Active category',
      });
    }
  }
  drivers.sort((a, b) => Math.abs(b.contributionLogOdds) - Math.abs(a.contributionLogOdds));

  // Likely resignation window using differences between consistent cumulative probabilities
  let likelyWindow: SimulatorPredictionResult['likelyWindow'];
  if (raw30 !== null && raw60 !== null && model30.supported && model60.supported) {
    const d0_30 = raw30;
    const d31_60 = Math.max(0, raw60 - raw30);
    const d61_90 = Math.max(0, raw90 - raw60);
    const beyond90 = Math.max(0, 1 - raw90);

    if (raw90 < 0.25) {
      likelyWindow = {
        supported: true,
        label: 'Low near-term exit risk (>90 days retention likely)',
        detail: `Estimated 90-day retention probability is ${(beyond90 * 100).toFixed(1)}%. No concentrated resignation window within 90 days.`,
        incrementalProbs: { d0_30, d31_60, d61_90, beyond90 },
      };
    } else {
      const windows = [
        { name: 'Days 1–30', val: d0_30 },
        { name: 'Days 31–60', val: d31_60 },
        { name: 'Days 61–90', val: d61_90 },
      ].sort((a, b) => b.val - a.val);
      likelyWindow = {
        supported: true,
        label: `Highest incremental risk in ${windows[0].name}`,
        detail: `Incremental probability decomposition: Days 1–30 (${(d0_30 * 100).toFixed(1)}%), Days 31–60 (${(d31_60 * 100).toFixed(1)}%), Days 61–90 (${(d61_90 * 100).toFixed(1)}%).`,
        incrementalProbs: { d0_30, d31_60, d61_90, beyond90 },
      };
    }
  } else {
    likelyWindow = {
      supported: false,
      label: 'Time-window breakdown unavailable',
      detail: 'Insufficient historical 30-day or 60-day exit timestamps in the current dataset to decompose 90-day risk into sub-windows.',
    };
  }

  // Build supportive retention interventions tailored to profile pressures
  const interventions: SimulatorPredictionResult['interventions'] = [];
  if (profile.Job_Satisfaction_Score <= 3) {
    interventions.push({
      title: 'Role Alignment & Stay Interview',
      rationale: `Job satisfaction is rated ${profile.Job_Satisfaction_Score}/5. Conduct a supportive stay conversation to identify task friction and growth aspirations.`,
      targetFactor: 'Job Satisfaction',
    });
  }
  if (profile.Overtime_Hours_Last_30_Days >= 18 || profile.Workload_Score >= 4) {
    interventions.push({
      title: 'Overtime Balancing & Shift Relief',
      rationale: `Monthly overtime (${profile.Overtime_Hours_Last_30_Days} hrs) and workload (${profile.Workload_Score}/5) signal sustained strain. Reallocate peak duties or introduce rotational relief.`,
      targetFactor: 'Overtime & Workload',
    });
  }
  if (profile.Manager_Support_Score <= 3) {
    interventions.push({
      title: 'Leadership Coaching & Weekly Check-Ins',
      rationale: `Manager support is ${profile.Manager_Support_Score}/5. Pair supervisor coaching with structured two-way feedback cadences.`,
      targetFactor: 'Manager Support',
    });
  }
  if (profile.Engagement_Score < 65) {
    interventions.push({
      title: 'Career Pathing & Training Investment',
      rationale: `Engagement (${profile.Engagement_Score}/100) can be strengthened through targeted technical training (${profile.Training_Hours_Last_90_Days} hrs in last 90d) and clear project ownership.`,
      targetFactor: 'Engagement',
    });
  }
  if (profile.Months_Since_Last_Promotion >= 36) {
    interventions.push({
      title: 'Progression & Compensation Benchmark Review',
      rationale: `${profile.Months_Since_Last_Promotion} months since last promotion. Review skill milestones, role broadening, and Alberta energy market pay parity.`,
      targetFactor: 'Career Progression',
    });
  }
  if (interventions.length === 0) {
    interventions.push({
      title: 'Maintain Supportive Recognition Cadence',
      rationale: 'Core workplace indicators are healthy. Continue regular career development check-ins and balanced workload monitoring.',
      targetFactor: 'Retention Stability',
    });
  }

  return {
    p30: raw30,
    p60: raw60,
    p90: raw90,
    retention30: raw30 !== null ? 1 - raw30 : null,
    retention60: raw60 !== null ? 1 - raw60 : null,
    retention90: 1 - raw90,
    uncertaintyBand90: [low90, high90],
    likelyWindow,
    drivers: drivers.slice(0, 6),
    interventions: interventions.slice(0, 4),
  };
}
