/**
 * 상단 건강요약 카드 이미지 선택 로직
 *
 * 규칙 정의:
 * 1순위:
 * - 대상: 3대 지표 (공복혈당, 혈압, 총콜레스테롤)
 * - 조건: 지표 수치가 경계 이상인 경우
 * - 규칙: 2개 이상이 경계 이상이면
 *   ① 등급이 높은 항목 (주의 > 경계)
 *   ② 등급이 같으면 혈압 > 혈당 > 콜레스테롤 순으로 1개만 노출
 * - 이미지 매핑:
 *   - 공복혈당: blood_glucose.svg
 *   - 혈압: blood_pressure.svg
 *   - 총콜레스테롤: cholesterol.svg
 *
 * 2순위 (혈압·혈당·콜레스테롤에 경계·주의가 없는 경우, 2-1 → 2-2 → 2-3 순서로 처음 해당하는 1개만 노출):
 * - 2-1. heart_result_needs_review (heart_result_needs_review.svg):
 *   화면에 보이는 세부 검진 항목 중 비정상이 1개 이상인 경우
 * - 2-2. heart_result_unavailable (heart_result_unavailable.svg):
 *   ① 화면에 보이는 세부 검진 항목이 모두 판정 불가이거나 보일 세부 항목이 없는 경우
 *   OR
 *   ② 혈압·혈당·콜레스테롤이 모두 정보 없음인 경우
 * - 2-3. heart_result_normal (heart_result_normal.svg):
 *   2-1, 2-2에 해당하지 않는 경우. 판정 불가 항목은 제외하고, 판정된 항목이 모두 정상
 *
 * 공통 규칙:
 * - 세부 검진 항목은 주의, 경계 없이 정상, 비정상만 노출한다.
 * - 값이 없는 세부 검진 항목은 화면에 노출하지 않으며, 이미지 판단에서도 제외한다.
 */

export type HeroImageKey =
  | 'blood_glucose'
  | 'blood_pressure'
  | 'cholesterol'
  | 'heart_result_needs_review'
  | 'heart_result_unavailable'
  | 'heart_result_normal';

export interface HeroImageSelectionResult {
  key: HeroImageKey;
  filename: string;
  path: string;
  alt: string;
  ruleMatched: '1-bp' | '1-glucose' | '1-cholesterol' | '2-1' | '2-2' | '2-3';
  description: string;
  rule?: string;
  reason?: string;
}

export interface IndicatorEvaluationInput {
  key: 'bp' | 'glucose' | 'cholesterol';
  grade?: 'NORMAL' | 'CAUTION' | 'DANGER' | 'WITHHELD' | 'MISSING' | string;
  gradeLabel?: string; // '정상', '경계', '주의', '판정 보류', '정보 없음'
  valueDisplay?: string;
  systolic?: number | null;
  diastolic?: number | null;
  value?: number | null;
  missing?: boolean;
  withheld?: boolean;
}

export interface DetailItemInput {
  name?: string;
  value?: string | number | null;
  unit?: string;
  evaluation?: string; // '정상', '비정상', '판정보류', '판정불가', '음성', '양성' 등
  isNormal?: boolean;
}

/**
 * 세부 검진 항목 값이 유효한지 검사
 * 값이 없는 세부 검진 항목은 화면에 노출하지 않으며, 이미지 판단에서도 제외한다.
 */
export function isValidDetailValue(val: any): boolean {
  if (val == null) return false;
  const s = String(val).trim();
  return (
    s !== '' &&
    s !== '-' &&
    s !== '—' &&
    s !== '정보 없음' &&
    s !== '정보없음' &&
    s !== 'null' &&
    s !== 'undefined'
  );
}

/**
 * 세부 검진 항목의 판정 불가 여부 검사
 */
export function isDetailItemUnavailable(item: DetailItemInput): boolean {
  if (item.isNormal === undefined && (!item.evaluation || item.evaluation.trim() === '')) return true;
  const ev = (item.evaluation || '').trim();
  if (!ev) return false;
  return (
    ev === '판정보류' ||
    ev === '판정불가' ||
    ev === '확인불가' ||
    ev === '미측정' ||
    ev === '정보 없음' ||
    ev === '정보없음' ||
    ev.includes('보류') ||
    ev.includes('불가')
  );
}

/**
 * 세부 검진 항목의 비정상 여부 검사
 * 세부 검진 항목은 주의, 경계 없이 정상, 비정상만 노출한다.
 */
export function isDetailItemAbnormal(item: DetailItemInput): boolean {
  // 1. 판정 불가/보류 항목은 비정상이 아님
  if (isDetailItemUnavailable(item)) return false;

  // 2. 명시적 boolean 플래그가 있는 경우 우선 적용
  if (item.isNormal === false) return true;
  if (item.isNormal === true) return false;

  const ev = (item.evaluation || '').trim();
  if (!ev) return false;

  // 3. 명시적 정상 판정값 (과체중은 한국 비만학회/국가검진 기준 비만전단계로 '정상' 범주)
  if (ev === '정상' || ev === '과체중' || ev === '음성') return false;

  // 4. 비정상 판정값 검사 (단순 include로 인한 정상/비정상 왜곡 방지)
  return (
    ev === '비정상' ||
    ev === '주의' ||
    ev === '경계' ||
    ev === '질환의심' ||
    ev === '양성' ||
    ev === '낮음(주의)' ||
    ev === '높음(주의)' ||
    ev === '감소(주의)' ||
    ev === '복부비만 주의' ||
    ev === '비만' ||
    ev.startsWith('비정상') ||
    ev.includes('양성') ||
    ev.includes('+')
  );
}

/**
 * 3대 지표 개별 등급 가중치 계산
 * 주의 (level 2) > 경계 (level 1) > 정상/판정보류/정보없음 (level 0)
 */
function getIndicatorGradeLevel(item: IndicatorEvaluationInput): {
  level: number; // 2: 주의, 1: 경계, 0: 정상/미달
  isMissing: boolean;
} {
  const grade = item.grade || '';
  const label = (item.gradeLabel || '').trim();

  const isMissing =
    item.missing === true ||
    grade === 'MISSING' ||
    label === '정보 없음' ||
    label === '정보없음';

  if (isMissing || grade === 'WITHHELD' || label.includes('보류')) {
    return { level: 0, isMissing };
  }

  // 혈압(bp) 판정
  if (item.key === 'bp') {
    if (item.systolic != null && item.diastolic != null) {
      if (item.systolic >= 140 || item.diastolic >= 90) {
        return { level: 2, isMissing: false }; // 주의
      }
      if (item.systolic >= 120 || item.diastolic >= 80) {
        return { level: 1, isMissing: false }; // 경계
      }
      return { level: 0, isMissing: false }; // 정상
    }
    if (grade === 'DANGER' || label === '주의') return { level: 2, isMissing: false };
    if (grade === 'CAUTION' || label === '경계') return { level: 1, isMissing: false };
    return { level: 0, isMissing: false };
  }

  // 공복혈당(glucose) 판정
  if (item.key === 'glucose') {
    if (item.value != null) {
      if (item.value >= 126 || item.value < 54) return { level: 2, isMissing: false }; // 주의
      if (item.value >= 100 || item.value < 70) return { level: 1, isMissing: false }; // 경계
      return { level: 0, isMissing: false }; // 정상
    }
    if (grade === 'DANGER' || label === '주의') return { level: 2, isMissing: false };
    if (grade === 'CAUTION' || label === '경계') return { level: 1, isMissing: false };
    return { level: 0, isMissing: false };
  }

  // 총콜레스테롤(cholesterol) 판정
  if (item.key === 'cholesterol') {
    if (item.value != null) {
      if (item.value >= 240) return { level: 2, isMissing: false }; // 주의
      if (item.value >= 200) return { level: 1, isMissing: false }; // 경계
      return { level: 0, isMissing: false }; // 정상
    }
    if (grade === 'DANGER' || label === '주의') return { level: 2, isMissing: false };
    if (grade === 'CAUTION' || label === '경계') return { level: 1, isMissing: false };
    return { level: 0, isMissing: false };
  }

  return { level: 0, isMissing };
}

/**
 * 상단 건강요약 카드 일러스트 선택 로직
 */
export function selectSummaryHeroImage(params: {
  indicators?: IndicatorEvaluationInput[];
  detailItems?: DetailItemInput[] | null;
}): HeroImageSelectionResult {
  const { indicators = [], detailItems = [] } = params;

  // 1. 3대 지표 수집 (혈압, 혈당, 총콜레스테롤)
  const bpItem = indicators.find((i) => i.key === 'bp') || { key: 'bp', grade: 'MISSING' };
  const glucoseItem = indicators.find((i) => i.key === 'glucose') || { key: 'glucose', grade: 'MISSING' };
  const cholItem = indicators.find((i) => i.key === 'cholesterol') || { key: 'cholesterol', grade: 'MISSING' };

  const bpStatus = getIndicatorGradeLevel(bpItem);
  const glucoseStatus = getIndicatorGradeLevel(glucoseItem);
  const cholStatus = getIndicatorGradeLevel(cholItem);

  // 1순위: 경계 이상(level >= 1)인 항목 검사
  const candidates: Array<{
    key: 'bp' | 'glucose' | 'cholesterol';
    level: number;
    order: number; // 동률 시 우선순위: 혈압(0) > 혈당(1) > 콜레스테롤(2)
  }> = [];

  if (bpStatus.level >= 1) {
    candidates.push({ key: 'bp', level: bpStatus.level, order: 0 });
  }
  if (glucoseStatus.level >= 1) {
    candidates.push({ key: 'glucose', level: glucoseStatus.level, order: 1 });
  }
  if (cholStatus.level >= 1) {
    candidates.push({ key: 'cholesterol', level: cholStatus.level, order: 2 });
  }

  if (candidates.length > 0) {
    // 2개 이상이 경계 이상이면:
    // ① 등급이 높은 항목 (주의 level 2 > 경계 level 1)
    // ② 등급이 같으면 혈압 > 혈당 > 콜레스테롤 순 (order 오름차순)
    candidates.sort((a, b) => {
      if (b.level !== a.level) {
        return b.level - a.level;
      }
      return a.order - b.order;
    });

    const chosen = candidates[0];
    if (chosen.key === 'bp') {
      return {
        key: 'blood_pressure',
        filename: 'blood_pressure.svg',
        path: '/images/summary/blood_pressure.svg',
        alt: '혈압 건강 요약 일러스트',
        ruleMatched: '1-bp',
        rule: '1-bp',
        description: '혈압 수치가 경계 이상(우선순위 1위)',
        reason: '혈압 수치가 경계 이상(우선순위 1위)',
      };
    }
    if (chosen.key === 'glucose') {
      return {
        key: 'blood_glucose',
        filename: 'blood_glucose.svg',
        path: '/images/summary/blood_glucose.svg',
        alt: '공복혈당 건강 요약 일러스트',
        ruleMatched: '1-glucose',
        rule: '1-glucose',
        description: '공복혈당 수치가 경계 이상(우선순위 1위)',
        reason: '공복혈당 수치가 경계 이상(우선순위 1위)',
      };
    }
    return {
      key: 'cholesterol',
      filename: 'cholesterol.svg',
      path: '/images/summary/cholesterol.svg',
      alt: '총콜레스테롤 건강 요약 일러스트',
      ruleMatched: '1-cholesterol',
      rule: '1-cholesterol',
      description: '총콜레스테롤 수치가 경계 이상(우선순위 1위)',
      reason: '총콜레스테롤 수치가 경계 이상(우선순위 1위)',
    };
  }

  // -------------------------------------------------------------
  // 2순위: 혈압·혈당·콜레스테롤에 경계·주의가 없는 경우
  // 2-1 → 2-2 → 2-3 순서로 확인하고 처음 해당하는 1개만 노출
  // -------------------------------------------------------------

  // 화면에 보이는 세부 검진 항목 필터링 (값이 없는 항목 제외)
  const visibleDetails = (detailItems || []).filter((item) => isValidDetailValue(item.value));

  // 2-1. 화면에 보이는 세부 검진 항목 중 비정상이 1개 이상인 경우
  const hasAbnormalDetail = visibleDetails.some((item) => isDetailItemAbnormal(item));
  if (hasAbnormalDetail) {
    return {
      key: 'heart_result_needs_review',
      filename: 'heart_result_needs_review.svg',
      path: '/images/summary/heart_result_needs_review.svg',
      alt: '확인 필요 건강 요약 일러스트',
      ruleMatched: '2-1',
      rule: '2-1',
      description: '3대 지표 정상/안정이나 세부 검진 항목 중 비정상 있음(확인 필요)',
      reason: '3대 지표 정상/안정이나 세부 검진 항목 중 비정상 있음(확인 필요)',
    };
  }

  // 2-2. ① 화면에 보이는 세부 검진 항목이 모두 판정 불가이거나 보일 세부 항목이 없는 경우
  //      OR
  //      ② 혈압·혈당·콜레스테롤이 모두 정보 없음인 경우
  const allDetailsUnavailableOrEmpty =
    visibleDetails.length === 0 ||
    visibleDetails.every((item) => isDetailItemUnavailable(item));

  const allThreeMissing =
    bpStatus.isMissing && glucoseStatus.isMissing && cholStatus.isMissing;

  if (allDetailsUnavailableOrEmpty || allThreeMissing) {
    return {
      key: 'heart_result_unavailable',
      filename: 'heart_result_unavailable.svg',
      path: '/images/summary/heart_result_unavailable.svg',
      alt: '판정 가능한 항목 없음 일러스트',
      ruleMatched: '2-2',
      rule: '2-2',
      description: '판정 불가이거나 보일 세부 항목이 없음/3대 지표 모두 정보 없음',
      reason: '판정 불가이거나 보일 세부 항목이 없음/3대 지표 모두 정보 없음',
    };
  }

  // 2-3. 2-1, 2-2에 해당하지 않는 경우. 판정 불가 항목은 제외하고, 판정된 항목이 모두 정상
  return {
    key: 'heart_result_normal',
    filename: 'heart_result_normal.svg',
    path: '/images/summary/heart_result_normal.svg',
    alt: '모두 정상 건강 요약 일러스트',
    ruleMatched: '2-3',
    rule: '2-3',
    description: '모든 판정 지표 정상(모두 정상)',
    reason: '모든 판정 지표 정상(모두 정상)',
  };
}
