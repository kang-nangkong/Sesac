export type JudgementGrade = 'NORMAL' | 'CAUTION' | 'DANGER' | 'WITHHELD' | 'MISSING';

export interface IndicatorSummary {
  key: 'bp' | 'glucose' | 'cholesterol' | 'ldl' | 'hdl' | 'triglyceride';
  name: string;
  valueDisplay: string;
  unit: string;
  grade: JudgementGrade;
  gradeLabel: string; // e.g. "정상", "주의", "경계", "판정 보류", "정보 없음"
  badgeColor: 'green' | 'amber' | 'red' | 'gray';
  subDescription: string;
  bulletNote?: string;
  isCaution: boolean;
  missing: boolean;
  withheld: boolean;
  rangeBar?: {
    min: number;
    max: number;
    current: number;
    normalMax: number;
    boundaryMax: number;
  };
}

export interface SummaryCardData {
  checkupDate: string; // YYYY.MM.DD
  checkupYear: number;
  orgName: string;
  institutionEvaluation: string; // 검진기관 원래 판정 (보존)
  indicators: IndicatorSummary[]; // Sorted: caution items first, then bp -> glucose -> cholesterol
  cautionCount: number;
  allNormal: boolean;
  hasPartialMissing: boolean;
  noJudgeableIndicators: boolean; // 판정 가능한 지표 없음
  heroTitle: string;
  heroSubtitle: string;
}

export function parseBloodPressure(rawBp: string | null | undefined): { systolic: number | null; diastolic: number | null } {
  if (!rawBp) return { systolic: null, diastolic: null };
  const cleaned = String(rawBp).replace(/\s+/g, '');
  const match = cleaned.match(/^(\d{2,3})\/(\d{2,3})$/);
  if (match) {
    return {
      systolic: parseInt(match[1], 10),
      diastolic: parseInt(match[2], 10),
    };
  }
  return { systolic: null, diastolic: null };
}

export function evaluateIndicators(data: {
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
}): SummaryCardData {
  const { bpSystolic, bpDiastolic, fastingGlucose, totalChol, orgName, evaluation } = data;

  const indicators: IndicatorSummary[] = [];

  // 1. 혈압 (Blood Pressure)
  if (bpSystolic == null || bpDiastolic == null) {
    indicators.push({
      key: 'bp',
      name: '혈압',
      valueDisplay: bpSystolic != null ? `${bpSystolic}/- mmHg` : (bpDiastolic != null ? `-/${bpDiastolic} mmHg` : '정보 없음'),
      unit: 'mmHg',
      grade: 'MISSING',
      gradeLabel: '정보 없음',
      badgeColor: 'gray',
      subDescription: '심장이 피를 보낼 때 혈관이 받는 압력이에요.',
      isCaution: false,
      missing: true,
      withheld: false,
    });
  } else if (bpSystolic < 50 || bpSystolic > 260 || bpDiastolic < 30 || bpDiastolic > 180) {
    // Unrealistic / Out of bounds without clear reference
    indicators.push({
      key: 'bp',
      name: '혈압',
      valueDisplay: `${bpSystolic}/${bpDiastolic} mmHg`,
      unit: 'mmHg',
      grade: 'WITHHELD',
      gradeLabel: '판정 보류',
      badgeColor: 'gray',
      subDescription: '수치 범위 재확인이 필요하여 판정을 보류했어요.',
      isCaution: false,
      missing: false,
      withheld: true,
    });
  } else {
    // NHIS standard:
    // 정상: 수축기 < 120 AND 이완기 < 80
    // 주의 / 전고혈압: 수축기 120-139 OR 이완기 80-89
    // 고혈압 질환의심: 수축기 >= 140 OR 이완기 >= 90
    let grade: JudgementGrade = 'NORMAL';
    let gradeLabel = '정상';
    let badgeColor: 'green' | 'amber' | 'red' = 'green';
    let bulletNote = '• 혈압이 건강한 정상 범위에 있어요.';

    if (bpSystolic >= 140 || bpDiastolic >= 90) {
      grade = 'DANGER';
      gradeLabel = '주의';
      badgeColor = 'red';
      bulletNote = '• 이 구간이 이어지면 고혈압 위험이 있어요.';
    } else if (bpSystolic >= 120 || bpDiastolic >= 80) {
      grade = 'CAUTION';
      gradeLabel = '주의';
      badgeColor = 'amber';
      bulletNote = '• 정상 범위보다 다소 높아 관리가 권장돼요.';
    }

    indicators.push({
      key: 'bp',
      name: '혈압',
      valueDisplay: `${bpSystolic}/${bpDiastolic} mmHg`,
      unit: 'mmHg',
      grade,
      gradeLabel,
      badgeColor,
      subDescription: '심장이 피를 보낼 때 혈관이 받는 압력이에요.',
      bulletNote,
      isCaution: grade === 'CAUTION' || grade === 'DANGER',
      missing: false,
      withheld: false,
      rangeBar: {
        min: 90,
        max: 180,
        current: bpSystolic,
        normalMax: 120,
        boundaryMax: 140,
      },
    });
  }

  // 2. 공복혈당 (Fasting Glucose)
  if (fastingGlucose == null) {
    indicators.push({
      key: 'glucose',
      name: '공복혈당',
      valueDisplay: '정보 없음',
      unit: 'mg/dL',
      grade: 'MISSING',
      gradeLabel: '정보 없음',
      badgeColor: 'gray',
      subDescription: '공복 상태에서 잰 혈액 속 포도당 양이에요.',
      isCaution: false,
      missing: true,
      withheld: false,
    });
  } else if (fastingGlucose < 40 || fastingGlucose > 400) {
    indicators.push({
      key: 'glucose',
      name: '공복혈당',
      valueDisplay: `${fastingGlucose} mg/dL`,
      unit: 'mg/dL',
      grade: 'WITHHELD',
      gradeLabel: '판정 보류',
      badgeColor: 'gray',
      subDescription: '수치 확인이 필요하여 개별 판정을 보류했어요.',
      isCaution: false,
      missing: false,
      withheld: true,
    });
  } else {
    // NHIS standard:
    // 정상: < 100 mg/dL
    // 경계 (공복혈당장애): 100 ~ 125 mg/dL
    // 주의 / 당뇨병 의심: >= 126 mg/dL
    let grade: JudgementGrade = 'NORMAL';
    let gradeLabel = '정상';
    let badgeColor: 'green' | 'amber' | 'red' = 'green';
    let bulletNote = '• 공복혈당이 안정적인 정상 범위에 있어요.';

    if (fastingGlucose >= 126) {
      grade = 'DANGER';
      gradeLabel = '주의';
      badgeColor = 'red';
      bulletNote = '• 당뇨병 질환의심 범위로 진료 상담이 권장돼요.';
    } else if (fastingGlucose >= 100) {
      grade = 'CAUTION';
      gradeLabel = '경계';
      badgeColor = 'amber';
      bulletNote = '• 당뇨병 전단계(공복혈당장애) 범위예요.';
    }

    indicators.push({
      key: 'glucose',
      name: '공복혈당',
      valueDisplay: `${fastingGlucose} mg/dL`,
      unit: 'mg/dL',
      grade,
      gradeLabel,
      badgeColor,
      subDescription: '공복 상태에서 잰 혈액 속 포도당 양이에요.',
      bulletNote,
      isCaution: grade === 'CAUTION' || grade === 'DANGER',
      missing: false,
      withheld: false,
      rangeBar: {
        min: 60,
        max: 160,
        current: fastingGlucose,
        normalMax: 100,
        boundaryMax: 126,
      },
    });
  }

  // 3. 총콜레스테롤 (Total Cholesterol)
  if (totalChol == null) {
    indicators.push({
      key: 'cholesterol',
      name: '총콜레스테롤',
      valueDisplay: '정보 없음',
      unit: 'mg/dL',
      grade: 'MISSING',
      gradeLabel: '정보 없음',
      badgeColor: 'gray',
      subDescription: '혈액 속 콜레스테롤의 전체 양이에요. (검사 주기에 따라 비어 있을 수 있어요)',
      isCaution: false,
      missing: true,
      withheld: false,
    });
  } else if (totalChol < 50 || totalChol > 500) {
    indicators.push({
      key: 'cholesterol',
      name: '총콜레스테롤',
      valueDisplay: `${totalChol} mg/dL`,
      unit: 'mg/dL',
      grade: 'WITHHELD',
      gradeLabel: '판정 보류',
      badgeColor: 'gray',
      subDescription: '수치 확인이 필요하여 판정을 보류했어요.',
      isCaution: false,
      missing: false,
      withheld: true,
    });
  } else {
    // NHIS standard:
    // 정상: < 200 mg/dL
    // 경계: 200 ~ 239 mg/dL
    // 주의: >= 240 mg/dL
    let grade: JudgementGrade = 'NORMAL';
    let gradeLabel = '정상';
    let badgeColor: 'green' | 'amber' | 'red' = 'green';
    let bulletNote = '• 혈중 콜레스테롤이 적정 수준이에요.';

    if (totalChol >= 240) {
      grade = 'DANGER';
      gradeLabel = '주의';
      badgeColor = 'red';
      bulletNote = '• 고콜레스테롤혈증 의심 구간으로 주의가 필요해요.';
    } else if (totalChol >= 200) {
      grade = 'CAUTION';
      gradeLabel = '경계';
      badgeColor = 'amber';
      bulletNote = '• 경계 수준으로 식습관 관리가 권장돼요.';
    }

    indicators.push({
      key: 'cholesterol',
      name: '총콜레스테롤',
      valueDisplay: `${totalChol} mg/dL`,
      unit: 'mg/dL',
      grade,
      gradeLabel,
      badgeColor,
      subDescription: '혈액 속 콜레스테롤의 전체 양이에요.',
      bulletNote,
      isCaution: grade === 'CAUTION' || grade === 'DANGER',
      missing: false,
      withheld: false,
      rangeBar: {
        min: 100,
        max: 300,
        current: totalChol,
        normalMax: 200,
        boundaryMax: 240,
      },
    });
  }

  // Count cautions & check states
  const cautionItems = indicators.filter((item) => item.isCaution);
  const cautionCount = cautionItems.length;
  const hasPartialMissing = indicators.some((item) => item.missing);

  // Check if no judgeable indicators at all
  const judgeableCount = indicators.filter((item) => item.grade === 'NORMAL' || item.grade === 'CAUTION' || item.grade === 'DANGER').length;
  const noJudgeableIndicators = judgeableCount === 0;

  // Sorting: Prioritize caution items first!
  // If no caution, preserve default order: bp -> glucose -> cholesterol
  const sortedIndicators = [...indicators].sort((a, b) => {
    if (a.isCaution && !b.isCaution) return -1;
    if (!a.isCaution && b.isCaution) return 1;
    return 0;
  });

  // Format date display
  const dateFormatted = data.checkupDate.replace(/-/g, '.');
  const orgFormatted = orgName ? orgName : '검진기관';

  // Hero title and subtitle
  let heroTitle = '';
  let heroSubtitle = '';

  if (noJudgeableIndicators) {
    heroTitle = '판정 가능한 핵심 지표 없음';
    heroSubtitle = '검진 기록이 조회되었으나 판정 기준을 적용할 수 있는 핵심 지표 수치가 확인되지 않았습니다.';
  } else if (cautionCount > 0) {
    const cautionNames = cautionItems.map((i) => i.name).join(' · ');
    heroTitle = `${cautionNames} 확인이 필요해요`;
    heroSubtitle = '두 수치가 함께 높거나 주의 항목이 있으면 심장·혈관 질환 위험이 커질 수 있어요. 지금 확인하면 생활습관만으로도 관리할 수 있는 단계예요.';
  } else {
    heroTitle = '확인된 지표에 주의 항목이 없어요';
    heroSubtitle = '확인된 3대 핵심 지표가 모두 정상 범위에 머물고 있어요. 지금의 건강한 생활습관을 유지해보세요.';
  }

  return {
    checkupDate: dateFormatted,
    checkupYear: parseInt(data.checkupDate.slice(0, 4), 10) || new Date().getFullYear(),
    orgName: orgFormatted,
    institutionEvaluation: evaluation || '검진기관 판정 원문 보존',
    indicators: sortedIndicators,
    cautionCount,
    allNormal: cautionCount === 0 && !noJudgeableIndicators,
    hasPartialMissing,
    noJudgeableIndicators,
    heroTitle,
    heroSubtitle,
  };
}
