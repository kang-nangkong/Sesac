import { evaluateIndicators, type SummaryCardData } from './judgement';
export interface DetailItem {
  category: string;
  name: string;
  value: string;
  unit: string;
  evaluation: string;
}

export interface FlaskCheckupRecord {
  checkup_date?: string | null;
  organization_name?: string | null;
  checkup_type?: string | null;
  blood_pressure_raw?: string | null;
  systolic?: number | null;
  diastolic?: number | null;
  fasting_blood_glucose?: number | null;
  total_cholesterol?: number | null;
  hdl_cholesterol?: number | null;
  ldl_cholesterol?: number | null;
  triglyceride?: number | null;
  bmi?: number | null;
  waist?: number | null;
  hemoglobin?: number | null;
  serum_creatinine?: number | null;
  gfr?: number | null;
  ast?: number | null;
  alt?: number | null;
  gamma_gtp?: number | null;
  evaluations?: {
    overall?: string | null;
    bp_eval?: string | null;
    glucose_eval?: string | null;
    lipid_eval?: string | null;
  };
  is_empty_result?: boolean;
}

export interface FlaskHealthRecordResponse {
  record_id?: string;
  user_id?: string;
  is_empty_result?: boolean;
  record?: FlaskCheckupRecord | null;
  previous_record?: FlaskCheckupRecord | null;
  synced_at?: string;
}

export interface FlaskUser {
  user_id: string;
  name: string;
  birthdate?: string;
  phone_no?: string;
  status: string;
  has_checkup_data: boolean;
  ai_personalization_agreed?: boolean;
}

export interface FlaskAuthMeResponse {
  authenticated: boolean;
  user: FlaskUser | null;
  health_record?: FlaskHealthRecordResponse | null;
}

/**
 * Converts Flask checkup record into S-02-03 SummaryCardData
 */
export function convertFlaskRecordToSummary(
  record: FlaskCheckupRecord | null | undefined,
  fallbackDate?: string,
  previousRecord?: FlaskCheckupRecord | null
): SummaryCardData {
  if (!record) {
    return evaluateIndicators({
      bpSystolic: null,
      bpDiastolic: null,
      fastingGlucose: null,
      totalChol: null,
      checkupDate: fallbackDate || '검진 정보 없음',
      orgName: '지정 검진기관',
    });
  }

  // Format checkup date: YYYY-MM-DD or YYYY.MM.DD -> YYYY.MM.DD
  const rawDate = record.checkup_date || fallbackDate || '';
  const formattedDate = rawDate.replace(/-/g, '.');

  const prevParsed = previousRecord ? {
    checkupDate: previousRecord.checkup_date,
    bpSystolic: previousRecord.systolic,
    bpDiastolic: previousRecord.diastolic,
    fastingGlucose: previousRecord.fasting_blood_glucose,
    totalChol: previousRecord.total_cholesterol,
  } : null;

  return evaluateIndicators({
    bpSystolic: record.systolic ?? null,
    bpDiastolic: record.diastolic ?? null,
    fastingGlucose: record.fasting_blood_glucose ?? null,
    totalChol: record.total_cholesterol ?? null,
    checkupDate: formattedDate || '최근 검진일',
    orgName: record.organization_name || '국민건강보험공단 지정검진기관',
    evaluation: record.evaluations?.overall || null,
    previousRecord: prevParsed,
  });
}

/**
 * Converts Flask checkup record into S-03 DetailItem list
 */
export function convertFlaskRecordToDetailItems(
  record: FlaskCheckupRecord | null | undefined
): DetailItem[] {
  if (!record) return [];

  const items: DetailItem[] = [];

  // 1. 신체 계측
  if (record.bmi != null) {
    items.push({
      category: '신체 계측',
      name: '체질량지수(BMI)',
      value: String(record.bmi),
      unit: 'kg/m²',
      evaluation: record.bmi >= 25 ? '비만' : record.bmi >= 23 ? '과체중' : '정상',
    });
  }
  if (record.waist != null) {
    items.push({
      category: '신체 계측',
      name: '허리둘레',
      value: String(record.waist),
      unit: 'cm',
      evaluation: record.waist >= 90 ? '복부비만 주의' : '정상',
    });
  }

  // 2. 혈액 검사
  if (record.hemoglobin != null) {
    items.push({
      category: '혈액 검사',
      name: '혈색소',
      value: String(record.hemoglobin),
      unit: 'g/dL',
      evaluation: '정상',
    });
  }

  // 지질 세부 항목 (HDL, LDL, 중성지방)
  if (record.hdl_cholesterol != null) {
    items.push({
      category: '혈액 검사',
      name: 'HDL 콜레스테롤',
      value: String(record.hdl_cholesterol),
      unit: 'mg/dL',
      evaluation: record.hdl_cholesterol < 40 ? '낮음(주의)' : '정상',
    });
  }
  if (record.ldl_cholesterol != null) {
    items.push({
      category: '혈액 검사',
      name: 'LDL 콜레스테롤',
      value: String(record.ldl_cholesterol),
      unit: 'mg/dL',
      evaluation: record.ldl_cholesterol >= 130 ? '높음(주의)' : '정상',
    });
  }
  if (record.triglyceride != null) {
    items.push({
      category: '혈액 검사',
      name: '중성지방',
      value: String(record.triglyceride),
      unit: 'mg/dL',
      evaluation: record.triglyceride >= 150 ? '높음(주의)' : '정상',
    });
  }

  // 3. 간기능 검사
  if (record.ast != null) {
    items.push({
      category: '간기능 검사',
      name: 'AST',
      value: String(record.ast),
      unit: 'U/L',
      evaluation: record.ast > 40 ? '주의' : '정상',
    });
  }
  if (record.alt != null) {
    items.push({
      category: '간기능 검사',
      name: 'ALT',
      value: String(record.alt),
      unit: 'U/L',
      evaluation: record.alt > 35 ? '주의' : '정상',
    });
  }
  if (record.gamma_gtp != null) {
    items.push({
      category: '간기능 검사',
      name: '감마지티피(γ-GTP)',
      value: String(record.gamma_gtp),
      unit: 'U/L',
      evaluation: record.gamma_gtp > 63 ? '주의' : '정상',
    });
  }

  // 4. 신장기능 검사
  if (record.serum_creatinine != null) {
    items.push({
      category: '신장기능 검사',
      name: '혈청크레아티닌',
      value: String(record.serum_creatinine),
      unit: 'mg/dL',
      evaluation: record.serum_creatinine > 1.2 ? '주의' : '정상',
    });
  }
  if (record.gfr != null) {
    items.push({
      category: '신장기능 검사',
      name: '신사구체여과율(eGFR)',
      value: String(record.gfr),
      unit: 'mL/min',
      evaluation: record.gfr < 60 ? '감소(주의)' : '정상',
    });
  }

  return items;
}
