/**
 * HARU 건강관리 서비스 - 데이터 사전 기준 상수 및 정의
 * 원본: 데이터 사전_V0.1_261211.xlsx 및 NHIS 임상 기준 기반
 *
 * 본 파일은 순수 데이터 사전 상수 및 TypeScript 인터페이스만 포함하며,
 * 계산 로직이나 판정 엔진 코드는 포함하지 않습니다 (순환 참조 방지).
 */

export const DATA_DICTIONARY_VERSION = 'V0.1_261211';

export type IndicatorKey = 'bp' | 'glucose' | 'cholesterol';

export type ResultBadge = '정상' | '경계' | '주의' | '정보 없음' | '판정 보류';

export type JudgementGrade = 'NORMAL' | 'CAUTION' | 'DANGER' | 'WITHHELD' | 'MISSING';

export interface DataDictionaryItem {
  id: string; // T01-01, T02-01 등
  indicatorKey: IndicatorKey;
  name: string;
  definition: string; // G열
  resultBadge: ResultBadge; // H열
  grade: JudgementGrade;
  detailedStage: string; // I열
  warningDisplay: boolean; // J열 (노출함: true, 노출하지 않음: false)
  warningMessage: string; // K열
  unit: string;
}

// 1. 유효 입력 범위 정의 (데이터 사전 시트 기준)
export const VALID_RANGES = {
  bpSystolic: { min: 50, max: 250, unit: 'mmHg' },
  bpDiastolic: { min: 30, max: 150, unit: 'mmHg' },
  fastingGlucose: { min: 30, max: 600, unit: 'mg/dL' },
  totalCholesterol: { min: 50, max: 500, unit: 'mg/dL' },
} as const;

// 2. 지표별 공통 메타데이터 (정의 및 단위)
export const INDICATOR_META: Record<IndicatorKey, { name: string; definition: string; unit: string }> = {
  bp: {
    name: '혈압',
    definition: '심장이 피를 보낼 때와 쉴 때 혈관이 받는 압력이에요.',
    unit: 'mmHg',
  },
  glucose: {
    name: '혈당',
    definition: '공복 상태에서 측정한 혈액 속 포도당의 양이에요.',
    unit: 'mg/dL',
  },
  cholesterol: {
    name: '총콜레스테롤',
    definition: '혈액 속 여러 종류의 콜레스테롤을 합친 검사값이에요.',
    unit: 'mg/dL',
  },
};

// 3. 혈압 판정 기준 규칙 (T01-01 ~ T03-02)
export const BP_RULES = {
  STAGE_2_HYPERTENSION: {
    id: 'T03-02',
    indicatorKey: 'bp' as IndicatorKey,
    name: '혈압',
    definition: INDICATOR_META.bp.definition,
    resultBadge: '주의' as ResultBadge,
    grade: 'DANGER' as JudgementGrade,
    detailedStage: '2기 고혈압 범위',
    warningDisplay: true,
    warningMessage: '이 구간이 이어지면 고혈압 위험이 있어요',
    unit: 'mmHg',
  },
  STAGE_1_HYPERTENSION: {
    id: 'T03-01',
    indicatorKey: 'bp' as IndicatorKey,
    name: '혈압',
    definition: INDICATOR_META.bp.definition,
    resultBadge: '주의' as ResultBadge,
    grade: 'DANGER' as JudgementGrade,
    detailedStage: '1기 고혈압 범위',
    warningDisplay: true,
    warningMessage: '이 구간이 이어지면 고혈압 위험이 있어요',
    unit: 'mmHg',
  },
  BORDERLINE_B: {
    id: 'T02-02',
    indicatorKey: 'bp' as IndicatorKey,
    name: '혈압',
    definition: INDICATOR_META.bp.definition,
    resultBadge: '경계' as ResultBadge,
    grade: 'CAUTION' as JudgementGrade,
    detailedStage: '정상B(경계)',
    warningDisplay: true,
    warningMessage: '검진 당시 혈압이 경계 범위였어요.',
    unit: 'mmHg',
  },
  BORDERLINE_A: {
    id: 'T02-01',
    indicatorKey: 'bp' as IndicatorKey,
    name: '혈압',
    definition: INDICATOR_META.bp.definition,
    resultBadge: '경계' as ResultBadge,
    grade: 'CAUTION' as JudgementGrade,
    detailedStage: '정상B(경계)',
    warningDisplay: true,
    warningMessage: '검진 당시 혈압이 경계 범위였어요.',
    unit: 'mmHg',
  },
  NORMAL: {
    id: 'T01-01',
    indicatorKey: 'bp' as IndicatorKey,
    name: '혈압',
    definition: INDICATOR_META.bp.definition,
    resultBadge: '정상' as ResultBadge,
    grade: 'NORMAL' as JudgementGrade,
    detailedStage: '정상 범위',
    warningDisplay: false,
    warningMessage: '',
    unit: 'mmHg',
  },
};

// 4. 공복혈당 판정 기준 규칙 (T08-02, T08-01, T05-01, T06-01, T07-01)
export const GLUCOSE_RULES = {
  HYPOGLYCEMIA_SEVERE: {
    id: 'T08-02',
    indicatorKey: 'glucose' as IndicatorKey,
    name: '혈당',
    definition: INDICATOR_META.glucose.definition,
    resultBadge: '주의' as ResultBadge,
    grade: 'DANGER' as JudgementGrade,
    detailedStage: '검진 당시 혈당 매우 낮음',
    warningDisplay: true,
    warningMessage: '검진 당시 혈당이 매우 낮아 의료진과 상담을 권장해요',
    unit: 'mg/dL',
  },
  HYPOGLYCEMIA_MILD: {
    id: 'T08-01',
    indicatorKey: 'glucose' as IndicatorKey,
    name: '혈당',
    definition: INDICATOR_META.glucose.definition,
    resultBadge: '경계' as ResultBadge,
    grade: 'CAUTION' as JudgementGrade,
    detailedStage: '검진 당시 혈당 낮음',
    warningDisplay: true,
    warningMessage: '검진 당시 혈당이 정상 범위보다 낮았어요',
    unit: 'mg/dL',
  },
  NORMAL: {
    id: 'T05-01',
    indicatorKey: 'glucose' as IndicatorKey,
    name: '혈당',
    definition: INDICATOR_META.glucose.definition,
    resultBadge: '정상' as ResultBadge,
    grade: 'NORMAL' as JudgementGrade,
    detailedStage: '정상 범위',
    warningDisplay: false,
    warningMessage: '',
    unit: 'mg/dL',
  },
  IMPAIRED_FASTING_GLUCOSE: {
    id: 'T06-01',
    indicatorKey: 'glucose' as IndicatorKey,
    name: '혈당',
    definition: INDICATOR_META.glucose.definition,
    resultBadge: '경계' as ResultBadge,
    grade: 'CAUTION' as JudgementGrade,
    detailedStage: '공복혈당장애 범위',
    warningDisplay: true,
    warningMessage: '당뇨병 전단계 범위에요.',
    unit: 'mg/dL',
  },
  DIABETES_SUSPECTED: {
    id: 'T07-01',
    indicatorKey: 'glucose' as IndicatorKey,
    name: '혈당',
    definition: INDICATOR_META.glucose.definition,
    resultBadge: '주의' as ResultBadge,
    grade: 'DANGER' as JudgementGrade,
    detailedStage: '당뇨병 확인 필요',
    warningDisplay: true,
    warningMessage: '높은 혈당이 이어지면 당뇨병 위험이 높아질 수 있어요.',
    unit: 'mg/dL',
  },
};

// 5. 총콜레스테롤 판정 기준 규칙 (T10-01 ~ T10-03)
export const CHOLESTEROL_RULES = {
  NORMAL: {
    id: 'T10-01',
    indicatorKey: 'cholesterol' as IndicatorKey,
    name: '총콜레스테롤',
    definition: INDICATOR_META.cholesterol.definition,
    resultBadge: '정상' as ResultBadge,
    grade: 'NORMAL' as JudgementGrade,
    detailedStage: '적정',
    warningDisplay: false,
    warningMessage: '',
    unit: 'mg/dL',
  },
  BORDERLINE: {
    id: 'T10-02',
    indicatorKey: 'cholesterol' as IndicatorKey,
    name: '총콜레스테롤',
    definition: INDICATOR_META.cholesterol.definition,
    resultBadge: '경계' as ResultBadge,
    grade: 'CAUTION' as JudgementGrade,
    detailedStage: '경계',
    warningDisplay: true,
    warningMessage: '콜레스테롤이 높은 편이에요.',
    unit: 'mg/dL',
  },
  HIGH: {
    id: 'T10-03',
    indicatorKey: 'cholesterol' as IndicatorKey,
    name: '총콜레스테롤',
    definition: INDICATOR_META.cholesterol.definition,
    resultBadge: '주의' as ResultBadge,
    grade: 'DANGER' as JudgementGrade,
    detailedStage: '높음',
    warningDisplay: true,
    warningMessage: '높은 수치가 이어지면 심혈관질환 위험이 높아질 수 있어요.',
    unit: 'mg/dL',
  },
};

export interface IndicatorComparison {
  hasPrevious: boolean;
  previousValueDisplay?: string;
  previousDate?: string;
  diffText?: string;
  diffDirection?: 'up' | 'down' | 'same';
  isImprovement?: boolean;
  summaryText?: string;
  isSubstituteNotice?: boolean;
  substituteNote?: string;
}

export interface BpScaleData {
  systolic: number | null;
  diastolic: number | null;
  systolicPercent: number; // 0 ~ 100
  diastolicPercent: number; // 0 ~ 100
}

export interface IndicatorSummary {
  key: IndicatorKey | 'ldl' | 'hdl' | 'triglyceride';
  name: string;
  valueDisplay: string;
  unit: string;
  grade: JudgementGrade;
  gradeLabel: ResultBadge;
  badgeColor: 'green' | 'amber' | 'red' | 'gray';
  definition: string;
  detailedStage: string;
  warningDisplay: boolean;
  warningMessage: string;
  ruleId?: string;
  subDescription: string;
  bulletNote?: string;
  isCaution: boolean;
  missing: boolean;
  withheld: boolean;
  comparison?: IndicatorComparison;
  bpScaleData?: BpScaleData;
  rangeBar?: {
    min: number;
    max: number;
    current: number;
    normalMax: number;
    boundaryMax: number;
    markerPercent: number;
  };
}

export interface SummaryCardData {
  checkupDate: string; // YYYY.MM.DD
  checkupYear: number;
  orgName: string;
  institutionEvaluation: string;
  indicators: IndicatorSummary[];
  cautionCount: number;
  allNormal: boolean;
  hasPartialMissing: boolean;
  noJudgeableIndicators: boolean;
  heroTitle: string;
  heroSubtitle: string;
}

export interface PreviousCheckupRecord {
  checkupDate?: string | null;
  bpSystolic?: number | null;
  bpDiastolic?: number | null;
  fastingGlucose?: number | null;
  totalChol?: number | null;
}

export interface EvaluateIndicatorsInput {
  bpSystolic: number | null;
  bpDiastolic: number | null;
  fastingGlucose: number | null;
  totalChol: number | null;
  hdl?: number | null;
  ldl?: number | null;
  triglyceride?: number | null;
  checkupDate: string;
  orgName?: string | null;
  evaluation?: string | null;
  previousRecord?: PreviousCheckupRecord | null;
}
