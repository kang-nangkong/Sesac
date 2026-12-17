import { evaluateIndicators, type SummaryCardData } from './judgement';
export interface DetailItem {
  category: string;
  name: string;
  value: string;
  unit: string;
  evaluation?: string;
  isNormal?: boolean;
  gender?: 'M' | 'F';
  refMax?: number;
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
  creatinine_ref_min?: number | null;
  creatinine_ref_max?: number | null;
  gfr?: number | null;
  ast?: number | null;
  alt?: number | null;
  gamma_gtp?: number | null;
  proteinuria?: string | null;
  gender?: string | null;
  sex?: string | null;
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
  gender?: string | null;
  sex?: string | null;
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

function isValidNumber(val: any): boolean {
  if (val == null) return false;
  const s = String(val).trim();
  if (s === '' || s === '-' || s === '—' || s === 'null' || s === 'undefined') return false;
  const n = Number(val);
  return !isNaN(n);
}

function parseGender(g?: string | null): 'M' | 'F' | null {
  if (!g) return null;
  const s = String(g).trim().toUpperCase();
  if (['M', 'MALE', '남', '남자', '남성', '1', '3'].includes(s)) return 'M';
  if (['F', 'FEMALE', '여', '여자', '여성', '2', '4'].includes(s)) return 'F';
  return null;
}

/**
 * Converts Flask checkup record into S-03 DetailItem list
 * 최신 데이터 사전 (데이터 사전_V0.1_261211.xlsx) 및 기획 정책 반영
 */
export function convertFlaskRecordToDetailItems(
  record: FlaskCheckupRecord | null | undefined,
  userGender?: string | null
): DetailItem[] {
  if (!record || record.is_empty_result) return [];

  const items: DetailItem[] = [];
  const gender = parseGender(record.gender || record.sex || userGender);
  const validGender = gender === 'M' || gender === 'F' ? gender : undefined;

  // 1. 신체 계측: 체질량지수(BMI)
  // 성별 무관, 한국 성인 기준:
  // < 18.5: 저체중 (경계)
  // 18.5 ~ 22.9: 정상 (정상)
  // 23.0 ~ 24.9: 비만 전단계 (경계)
  // 25.0 ~ 29.9: 1단계 비만 (경계)
  // 30.0 ~ 34.9: 2단계 비만 (주의)
  // >= 35.0: 3단계 비만 (주의)
  if (isValidNumber(record.bmi) && Number(record.bmi) > 0) {
    const bmi = Number(record.bmi);
    let evaluation = '정상';
    let isNormal = true;

    if (bmi < 18.5) {
      evaluation = '저체중(경계)';
      isNormal = false;
    } else if (bmi < 23.0) {
      evaluation = '정상';
      isNormal = true;
    } else if (bmi < 25.0) {
      evaluation = '비만 전단계(경계)';
      isNormal = false;
    } else if (bmi < 30.0) {
      evaluation = '1단계 비만(경계)';
      isNormal = false;
    } else if (bmi < 35.0) {
      evaluation = '2단계 비만(주의)';
      isNormal = false;
    } else {
      evaluation = '3단계 비만(주의)';
      isNormal = false;
    }

    items.push({
      category: '신체 계측',
      name: '체질량지수(BMI)',
      value: String(record.bmi),
      unit: 'kg/m²',
      evaluation,
      isNormal,
      gender: validGender,
    });
  }

  // 1. 신체 계측: 허리둘레
  // 성별 정보 존재 시: 남<90 정상, 여<85 정상
  // 성별 정보 부재 시 (Policy B):
  //   - waist < 85: 남/여 기준 모두 정상 -> 정상 칩
  //   - waist >= 90: 남/여 기준 모두 비정상 -> 비정상(복부비만) 칩
  //   - 85 <= waist < 90: 남/여 판정 상충 -> 칩 미노출 (Policy C)
  // 수치 자체 부재 시: 전체 미노출 (Policy D)
  if (isValidNumber(record.waist) && Number(record.waist) > 0) {
    const waist = Number(record.waist);
    const hasGender = gender === 'M' || gender === 'F';
    let isNormal: boolean | undefined = undefined;
    let evaluation: string | undefined = undefined;

    if (hasGender) {
      const isAbnormal = gender === 'M' ? waist >= 90 : waist >= 85;
      isNormal = !isAbnormal;
      evaluation = isAbnormal ? '복부비만 범위(경계)' : '정상';
    } else {
      if (waist < 85) {
        isNormal = true;
        evaluation = '정상';
      } else if (waist >= 90) {
        isNormal = false;
        evaluation = '복부비만 범위(경계)';
      } else {
        isNormal = undefined;
        evaluation = undefined;
      }
    }

    items.push({
      category: '신체 계측',
      name: '허리둘레',
      value: String(record.waist),
      unit: 'cm',
      evaluation,
      isNormal,
      gender: validGender,
    });
  }

  // 2. 혈액 검사: 혈색소
  // 남: 13.0~16.5 정상, <13.0 빈혈 확인 필요(경계), >16.5 참고범위 초과(경계)
  // 여: 12.0~15.5 정상, <12.0 빈혈 확인 필요(경계), >15.5 참고범위 초과(경계)
  // 성별 부재 시 (Policy B):
  //   - 13.0 <= hb <= 15.5: 남/여 모두 정상 -> 정상 칩
  //   - hb < 12.0: 남/여 모두 빈혈(경계) -> 비정상 칩
  //   - hb > 16.5: 남/여 모두 초과(경계) -> 비정상 칩
  //   - 12.0 <= hb < 13.0 또는 15.5 < hb <= 16.5: 판정 상충 -> 칩 미노출 (Policy C)
  // 수치 자체 부재 시: 전체 미노출 (Policy D)
  if (isValidNumber(record.hemoglobin) && Number(record.hemoglobin) > 0) {
    const hb = Number(record.hemoglobin);
    const hasGender = gender === 'M' || gender === 'F';
    let isNormal: boolean | undefined = undefined;
    let evaluation: string | undefined = undefined;

    if (hasGender) {
      if (gender === 'M') {
        if (hb < 13.0) {
          evaluation = '빈혈 확인 필요(경계)';
          isNormal = false;
        } else if (hb <= 16.5) {
          evaluation = '정상';
          isNormal = true;
        } else {
          evaluation = '참고범위 초과(경계)';
          isNormal = false;
        }
      } else {
        if (hb < 12.0) {
          evaluation = '빈혈 확인 필요(경계)';
          isNormal = false;
        } else if (hb <= 15.5) {
          evaluation = '정상';
          isNormal = true;
        } else {
          evaluation = '참고범위 초과(경계)';
          isNormal = false;
        }
      }
    } else {
      if (hb >= 13.0 && hb <= 15.5) {
        evaluation = '정상';
        isNormal = true;
      } else if (hb < 12.0) {
        evaluation = '빈혈 확인 필요(경계)';
        isNormal = false;
      } else if (hb > 16.5) {
        evaluation = '참고범위 초과(경계)';
        isNormal = false;
      } else {
        isNormal = undefined;
        evaluation = undefined;
      }
    }

    items.push({
      category: '혈액 검사',
      name: '혈색소',
      value: String(record.hemoglobin),
      unit: 'g/dL',
      evaluation,
      isNormal,
      gender: validGender,
    });
  }

  // 지질 세부 항목 (HDL, LDL, 중성지방)
  // HDL 콜레스테롤: < 40 낮음(주의), 40~59 경계, >= 60 정상
  if (isValidNumber(record.hdl_cholesterol) && Number(record.hdl_cholesterol) >= 0) {
    const hdl = Number(record.hdl_cholesterol);
    const isNormal = hdl >= 60;
    const evaluation = hdl < 40 ? '낮음(주의)' : hdl < 60 ? '경계' : '정상';
    items.push({
      category: '혈액 검사',
      name: 'HDL 콜레스테롤',
      value: String(record.hdl_cholesterol),
      unit: 'mg/dL',
      evaluation,
      isNormal,
    });
  }

  // LDL 콜레스테롤: < 130 정상, 130~159 경계, >= 160 높음(주의)
  if (isValidNumber(record.ldl_cholesterol) && Number(record.ldl_cholesterol) >= 0) {
    const ldl = Number(record.ldl_cholesterol);
    const isNormal = ldl < 130;
    const evaluation = ldl < 130 ? '정상' : ldl < 160 ? '경계' : '높음(주의)';
    items.push({
      category: '혈액 검사',
      name: 'LDL 콜레스테롤',
      value: String(record.ldl_cholesterol),
      unit: 'mg/dL',
      evaluation,
      isNormal,
    });
  }

  // 중성지방: < 150 정상, 150~199 경계, >= 200 높음(주의)
  if (isValidNumber(record.triglyceride) && Number(record.triglyceride) >= 0) {
    const tg = Number(record.triglyceride);
    const isNormal = tg < 150;
    const evaluation = tg < 150 ? '정상' : tg < 200 ? '경계' : '높음(주의)';
    items.push({
      category: '혈액 검사',
      name: '중성지방',
      value: String(record.triglyceride),
      unit: 'mg/dL',
      evaluation,
      isNormal,
    });
  }

  // 3. 간기능 검사: AST (<= 40 정상, > 40 참고범위 초과(경계))
  if (isValidNumber(record.ast) && Number(record.ast) >= 0) {
    const ast = Number(record.ast);
    const isNormal = ast <= 40;
    items.push({
      category: '간기능 검사',
      name: 'AST',
      value: String(record.ast),
      unit: 'U/L',
      evaluation: isNormal ? '정상' : '참고범위 초과(경계)',
      isNormal,
    });
  }

  // 간기능 검사: ALT (<= 35 정상, > 35 참고범위 초과(경계))
  if (isValidNumber(record.alt) && Number(record.alt) >= 0) {
    const alt = Number(record.alt);
    const isNormal = alt <= 35;
    items.push({
      category: '간기능 검사',
      name: 'ALT',
      value: String(record.alt),
      unit: 'U/L',
      evaluation: isNormal ? '정상' : '참고범위 초과(경계)',
      isNormal,
    });
  }

  // 간기능 검사: 감마지티피(γ-GTP)
  // 남: <= 63 정상, > 63 참고범위 초과(경계)
  // 여: <= 35 정상, > 35 참고범위 초과(경계)
  // 성별 부재 시 (Policy B):
  //   - gtp <= 35: 남/여 모두 정상 -> 정상 칩
  //   - gtp > 63: 남/여 모두 비정상 -> 비정상 칩
  //   - 35 < gtp <= 63: 판정 상충 -> 칩 미노출 (Policy C)
  // 수치 자체 부재 시: 전체 미노출 (Policy D)
  if (isValidNumber(record.gamma_gtp) && Number(record.gamma_gtp) >= 0) {
    const gtp = Number(record.gamma_gtp);
    const hasGender = gender === 'M' || gender === 'F';
    let isNormal: boolean | undefined = undefined;
    let evaluation: string | undefined = undefined;

    if (hasGender) {
      isNormal = gender === 'M' ? gtp <= 63 : gtp <= 35;
      evaluation = isNormal ? '정상' : '참고범위 초과(경계)';
    } else {
      if (gtp <= 35) {
        isNormal = true;
        evaluation = '정상';
      } else if (gtp > 63) {
        isNormal = false;
        evaluation = '참고범위 초과(경계)';
      } else {
        isNormal = undefined;
        evaluation = undefined;
      }
    }

    items.push({
      category: '간기능 검사',
      name: '감마지티피(γ-GTP)',
      value: String(record.gamma_gtp),
      unit: 'U/L',
      evaluation,
      isNormal,
      gender: validGender,
    });
  }

  // 4. 신장기능 검사: 혈청크레아티닌
  // 데이터 사전 (T20-01, T20-02): 원본 참고 <= 1.5 mg/dL (검사실 상한 예시 1.5 mg/dL)
  // 검사실 기준값 존재 시 해당 기준값 적용, 미제공 시 데이터 사전 기준인 1.5 mg/dL 적용 (Policy B)
  // 수치 자체 부재 시: 전체 미노출 (Policy D)
  if (isValidNumber(record.serum_creatinine) && Number(record.serum_creatinine) > 0) {
    const cr = Number(record.serum_creatinine);
    const refMax = (record.creatinine_ref_max != null && isValidNumber(record.creatinine_ref_max))
      ? Number(record.creatinine_ref_max)
      : 1.5;
    const isNormal = cr <= refMax;
    items.push({
      category: '신장기능 검사',
      name: '혈청크레아티닌',
      value: String(record.serum_creatinine),
      unit: 'mg/dL',
      evaluation: isNormal ? '정상' : '참고범위 초과(경계)',
      isNormal,
      refMax,
      gender: validGender,
    });
  }

  // 신장기능 검사: 신사구체여과율(eGFR)
  // >= 90 정상, 60~89 구간(경계), < 60 감소(주의)
  if (isValidNumber(record.gfr) && Number(record.gfr) >= 0) {
    const gfr = Number(record.gfr);
    const isNormal = gfr >= 90;
    const evaluation = gfr >= 90 ? '정상' : gfr >= 60 ? '60~89 구간(경계)' : '감소(주의)';
    items.push({
      category: '신장기능 검사',
      name: '신사구체여과율(eGFR)',
      value: String(record.gfr),
      unit: 'mL/min',
      evaluation,
      isNormal,
    });
  }

  // 5. 요검사: 요단백
  // 음성(-, 0, negative) -> 정상
  // ±, +-, 약양성, 약양성(±), trace -> 경계
  // 양성(+, 1+ 이상, positive) -> 주의 (비정상)
  if (record.proteinuria != null && String(record.proteinuria).trim() !== '') {
    const pVal = String(record.proteinuria).trim();
    const pValLower = pVal.toLowerCase();

    // 1. 경계 (약양성 판정을 양성 판정보다 우선 처리)
    const isTrace =
      ['±', '+-', '약양성', '약양성(±)', 'trace', 'Trace'].includes(pVal) ||
      pVal.includes('약양성') ||
      pVal.includes('±') ||
      pVal.includes('+-') ||
      pValLower === 'trace';

    // 2. 정상
    const isNegative =
      !isTrace &&
      (['음성', '-', '0', 'negative', 'Negative'].includes(pVal) ||
        pValLower === 'negative');

    // 3. 양성
    const isPositive =
      !isTrace &&
      !isNegative &&
      (pVal.includes('양성') ||
        pVal.includes('+') ||
        pValLower.includes('positive'));

    if (isNegative || isTrace || isPositive) {
      const isNormal = isNegative;
      const evaluation = isNegative ? '정상' : isTrace ? '경계·재확인' : '양성·원인 확인';
      items.push({
        category: '요검사',
        name: '요단백',
        value: pVal,
        unit: '',
        evaluation,
        isNormal,
      });
    }
  }

  return items;
}
