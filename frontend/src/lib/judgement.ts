/**
 * HARU 건강관리 서비스 - 건강요약 핵심 지표 판정 엔진
 * 최신 데이터 사전 (데이터 사전_V0.1_261211.xlsx) 및 NHIS 임상 기준 기반
 */

import {
  DATA_DICTIONARY_VERSION,
  type IndicatorKey,
  type ResultBadge,
  type JudgementGrade,
  type DataDictionaryItem,
  type IndicatorComparison,
  type BpScaleData,
  type IndicatorSummary,
  type SummaryCardData,
  type PreviousCheckupRecord,
  type EvaluateIndicatorsInput,
  VALID_RANGES,
  INDICATOR_META,
  BP_RULES,
  GLUCOSE_RULES,
  CHOLESTEROL_RULES,
} from '../constants/dataDictionary';

// 하위 호환성을 위한 re-export
export * from '../constants/dataDictionary';

/**
 * 혈압 원시 문자열 (예: "138/86", "138 / 86") 파싱
 */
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

/**
 * 0~100 사이 값으로 클램핑
 */
function clamp(val: number, min: number = 4, max: number = 96): number {
  return Math.min(Math.max(val, min), max);
}

/**
 * 혈압 수축기/이완기 축 위치 계산 (%)
 * - 수축기: 기준 90~180 mmHg
 * - 이완기: 기준 60~110 mmHg
 */
function calculateBpPercent(systolic: number | null, diastolic: number | null): BpScaleData {
  let systolicPercent = 50;
  let diastolicPercent = 50;

  if (systolic != null) {
    // 90이 4%, 120이 38%, 140이 68%, 160이 86%, 180이 96%
    if (systolic < 120) {
      systolicPercent = clamp(4 + ((systolic - 90) / 30) * 34, 4, 38);
    } else if (systolic < 140) {
      systolicPercent = clamp(38 + ((systolic - 120) / 20) * 30, 38, 68);
    } else if (systolic < 160) {
      systolicPercent = clamp(68 + ((systolic - 140) / 20) * 18, 68, 86);
    } else {
      systolicPercent = clamp(86 + ((systolic - 160) / 20) * 10, 86, 96);
    }
  }

  if (diastolic != null) {
    // 60이 4%, 80이 38%, 90이 68%, 100이 86%, 110이 96%
    if (diastolic < 80) {
      diastolicPercent = clamp(4 + ((diastolic - 60) / 20) * 34, 4, 38);
    } else if (diastolic < 90) {
      diastolicPercent = clamp(38 + ((diastolic - 80) / 10) * 30, 38, 68);
    } else if (diastolic < 100) {
      diastolicPercent = clamp(68 + ((diastolic - 90) / 10) * 18, 68, 86);
    } else {
      diastolicPercent = clamp(86 + ((diastolic - 100) / 10) * 10, 86, 96);
    }
  }

  return { systolic, diastolic, systolicPercent, diastolicPercent };
}

/**
 * 공복혈당 5구간 위치 계산 (%)
 * 5구간 (연속 경계 적용):
 * [0~15%] 주의(낮음, <54)
 * [16~35%] 경계(낮음, 54 <= glucose < 70)
 * [36~64%] 정상(70 <= glucose < 100)
 * [65~84%] 경계(높음, 100 <= glucose < 126)
 * [85~96%] 주의(높음, >= 126)
 */
function calculateGlucosePercent(glucose: number): number {
  if (glucose < 54) {
    return clamp(4 + ((glucose - 30) / 24) * 11, 4, 15);
  } else if (glucose < 70) {
    return clamp(16 + ((glucose - 54) / 16) * 19, 16, 35);
  } else if (glucose < 100) {
    return clamp(36 + ((glucose - 70) / 30) * 28, 36, 64);
  } else if (glucose < 126) {
    return clamp(65 + ((glucose - 100) / 26) * 19, 65, 84);
  } else {
    return clamp(85 + ((Math.min(glucose, 200) - 126) / 74) * 11, 85, 96);
  }
}

/**
 * 총콜레스테롤 3구간 위치 계산 (%)
 * 3구간 (연속 경계 적용):
 * [0~42%] 정상(< 200)
 * [43~72%] 경계(200 <= chol < 240)
 * [73~96%] 주의(>= 240)
 */
function calculateCholesterolPercent(chol: number): number {
  if (chol < 200) {
    return clamp(4 + ((chol - 100) / 100) * 38, 4, 42);
  } else if (chol < 240) {
    return clamp(43 + ((chol - 200) / 40) * 29, 43, 72);
  } else {
    return clamp(73 + ((Math.min(chol, 320) - 240) / 80) * 23, 73, 96);
  }
}

/**
 * 이전 검진 비교 로직 계산
 */
function comparePrevious(
  key: IndicatorKey,
  current: { systolic?: number | null; diastolic?: number | null; value?: number | null },
  previous?: PreviousCheckupRecord | null
): IndicatorComparison | undefined {
  if (!previous) return undefined;

  const prevDate = previous.checkupDate ? previous.checkupDate.replace(/-/g, '.') : undefined;

  if (key === 'bp') {
    const curSys = current.systolic;
    const curDia = current.diastolic;
    const prevSys = previous.bpSystolic;
    const prevDia = previous.bpDiastolic;

    if (curSys == null || curDia == null || prevSys == null || prevDia == null) {
      return undefined;
    }

    const diffSys = curSys - prevSys;
    const diffDia = curDia - prevDia;

    if (diffSys === 0 && diffDia === 0) {
      return {
        hasPrevious: true,
        previousValueDisplay: `${prevSys}/${prevDia}`,
        previousDate: prevDate,
        diffText: '수치 변동 없음',
        diffDirection: 'same',
        isImprovement: true,
        summaryText: `이전 검진(${prevSys}/${prevDia}) 대비 변동 없음`,
      };
    }

    const changes: string[] = [];
    if (diffSys !== 0) {
      changes.push(`수축기 ${diffSys > 0 ? `+${diffSys}` : diffSys}`);
    }
    if (diffDia !== 0) {
      changes.push(`이완기 ${diffDia > 0 ? `+${diffDia}` : diffDia}`);
    }

    const direction: 'up' | 'down' = (diffSys > 0 || diffDia > 0) ? 'up' : 'down';
    const directionWord = direction === 'up' ? '상승' : '감소';
    const isImprovement = (diffSys <= 0 && diffDia <= 0);

    return {
      hasPrevious: true,
      previousValueDisplay: `${prevSys}/${prevDia}`,
      previousDate: prevDate,
      diffText: `${changes.join(', ')} mmHg ${directionWord}`,
      diffDirection: direction,
      isImprovement,
      summaryText: `이전 검진(${prevSys}/${prevDia}) 대비 ${changes.join(', ')} mmHg ${directionWord}`,
    };
  }

  if (key === 'glucose') {
    const curVal = current.value;
    const prevVal = previous.fastingGlucose;

    if (curVal == null || prevVal == null) {
      return undefined;
    }

    const diff = curVal - prevVal;
    if (diff === 0) {
      return {
        hasPrevious: true,
        previousValueDisplay: `${prevVal}`,
        previousDate: prevDate,
        diffText: '수치 변동 없음',
        diffDirection: 'same',
        isImprovement: curVal >= 70 && curVal < 100,
        summaryText: `이전 검진(${prevVal}) 대비 변동 없음`,
      };
    }

    const direction: 'up' | 'down' = diff > 0 ? 'up' : 'down';
    const diffSign = diff > 0 ? `+${diff}` : `${diff}`;
    const directionWord = diff > 0 ? '상승' : '감소';

    // 저혈당 구간(<70)으로 떨어진 경우는 호전이 아님에 유의
    let isImprovement = false;
    if (curVal >= 70 && curVal < 100) {
      isImprovement = true;
    } else if (prevVal >= 126 && diff < 0 && curVal >= 70) {
      isImprovement = true;
    }

    return {
      hasPrevious: true,
      previousValueDisplay: `${prevVal}`,
      previousDate: prevDate,
      diffText: `${diffSign} mg/dL ${directionWord}`,
      diffDirection: direction,
      isImprovement,
      summaryText: `이전 검진(${prevVal}) 대비 ${diffSign} mg/dL ${directionWord}`,
    };
  }

  if (key === 'cholesterol') {
    const curVal = current.value;
    const prevVal = previous.totalChol;

    if (curVal == null || prevVal == null) {
      return undefined;
    }

    const diff = curVal - prevVal;
    if (diff === 0) {
      return {
        hasPrevious: true,
        previousValueDisplay: `${prevVal}`,
        previousDate: prevDate,
        diffText: '수치 변동 없음',
        diffDirection: 'same',
        isImprovement: curVal < 200,
        summaryText: `이전 검진(${prevVal}) 대비 변동 없음`,
      };
    }

    const direction: 'up' | 'down' = diff > 0 ? 'up' : 'down';
    const diffSign = diff > 0 ? `+${diff}` : `${diff}`;
    const directionWord = diff > 0 ? '상승' : '감소';
    const isImprovement = diff < 0 && curVal < 240;

    return {
      hasPrevious: true,
      previousValueDisplay: `${prevVal}`,
      previousDate: prevDate,
      diffText: `${diffSign} mg/dL ${directionWord}`,
      diffDirection: direction,
      isImprovement,
      summaryText: `이전 검진(${prevVal}) 대비 ${diffSign} mg/dL ${directionWord}`,
    };
  }

  return undefined;
}

/**
 * 3대 핵심 지표 판정 메인 함수
 */
export function evaluateIndicators(data: EvaluateIndicatorsInput): SummaryCardData {
  const {
    bpSystolic,
    bpDiastolic,
    fastingGlucose,
    totalChol,
    orgName,
    evaluation,
    previousRecord,
  } = data;

  const indicators: IndicatorSummary[] = [];

  // =========================================================================
  // 1. 혈압 (Blood Pressure) 판정 - 연속 경계 기준 적용
  // =========================================================================
  const bpMeta = INDICATOR_META.bp;

  if (bpSystolic == null || bpDiastolic == null) {
    // 결측 (정보 없음)
    const valText = bpSystolic != null
      ? `${bpSystolic}/- mmHg`
      : bpDiastolic != null
      ? `-/${bpDiastolic} mmHg`
      : '정보 없음';

    indicators.push({
      key: 'bp',
      name: bpMeta.name,
      valueDisplay: valText,
      unit: bpMeta.unit,
      grade: 'MISSING',
      gradeLabel: '정보 없음',
      badgeColor: 'gray',
      definition: bpMeta.definition,
      detailedStage: '정보 없음',
      warningDisplay: false,
      warningMessage: '',
      subDescription: bpMeta.definition,
      bulletNote: '',
      isCaution: false,
      missing: true,
      withheld: false,
    });
  } else if (
    bpSystolic < VALID_RANGES.bpSystolic.min ||
    bpSystolic > VALID_RANGES.bpSystolic.max ||
    bpDiastolic < VALID_RANGES.bpDiastolic.min ||
    bpDiastolic > VALID_RANGES.bpDiastolic.max
  ) {
    // 유효 범위 초과 (판정 보류)
    indicators.push({
      key: 'bp',
      name: bpMeta.name,
      valueDisplay: `${bpSystolic}/${bpDiastolic} mmHg`,
      unit: bpMeta.unit,
      grade: 'WITHHELD',
      gradeLabel: '판정 보류',
      badgeColor: 'gray',
      definition: bpMeta.definition,
      detailedStage: '판정 보류',
      warningDisplay: false,
      warningMessage: '',
      subDescription: '수치 범위 재확인이 필요하여 판정을 보류했어요.',
      bulletNote: '',
      isCaution: false,
      missing: false,
      withheld: true,
      bpScaleData: calculateBpPercent(bpSystolic, bpDiastolic),
    });
  } else {
    // 정상/경계/주의 판정 규칙 (연속 경계 적용: 소수점 수치 포함)
    // T03-02: 수축기 >= 160 OR 이완기 >= 100 -> 2기 고혈압
    // T03-01: 수축기 >= 140 OR 이완기 >= 90 -> 1기 고혈압
    // T02-02: 수축기 >= 130 OR 이완기 >= 80 -> 정상B(경계)
    // T02-01: 수축기 >= 120 AND 이완기 < 80 -> 정상B(경계)
    // T01-01: 그 외 (수축기 < 120 AND 이완기 < 80) -> 정상 범위
    let matchedRule = BP_RULES.NORMAL;
    let badgeColor: 'green' | 'amber' | 'red' = 'green';

    if (bpSystolic >= 160 || bpDiastolic >= 100) {
      matchedRule = BP_RULES.STAGE_2_HYPERTENSION;
      badgeColor = 'red';
    } else if (bpSystolic >= 140 || bpDiastolic >= 90) {
      matchedRule = BP_RULES.STAGE_1_HYPERTENSION;
      badgeColor = 'red';
    } else if (bpSystolic >= 130 || bpDiastolic >= 80) {
      matchedRule = BP_RULES.BORDERLINE_B;
      badgeColor = 'amber';
    } else if (bpSystolic >= 120 && bpDiastolic < 80) {
      matchedRule = BP_RULES.BORDERLINE_A;
      badgeColor = 'amber';
    } else {
      matchedRule = BP_RULES.NORMAL;
      badgeColor = 'green';
    }

    const bpComp = comparePrevious('bp', { systolic: bpSystolic, diastolic: bpDiastolic }, previousRecord);
    const bpScale = calculateBpPercent(bpSystolic, bpDiastolic);

    indicators.push({
      key: 'bp',
      name: bpMeta.name,
      valueDisplay: `${bpSystolic}/${bpDiastolic} mmHg`,
      unit: bpMeta.unit,
      grade: matchedRule.grade,
      gradeLabel: matchedRule.resultBadge,
      badgeColor,
      definition: matchedRule.definition,
      detailedStage: matchedRule.detailedStage,
      warningDisplay: matchedRule.warningDisplay,
      warningMessage: matchedRule.warningMessage,
      ruleId: matchedRule.id,
      subDescription: matchedRule.definition,
      bulletNote: matchedRule.warningMessage,
      isCaution: matchedRule.grade === 'CAUTION' || matchedRule.grade === 'DANGER',
      missing: false,
      withheld: false,
      comparison: bpComp,
      bpScaleData: bpScale,
      rangeBar: {
        min: 90,
        max: 180,
        current: bpSystolic,
        normalMax: 120,
        boundaryMax: 140,
        markerPercent: bpScale.systolicPercent,
      },
    });
  }

  // =========================================================================
  // 2. 공복혈당 (Fasting Glucose) 판정 - 연속 경계 기준 적용
  // =========================================================================
  const glucoseMeta = INDICATOR_META.glucose;

  if (fastingGlucose == null) {
    indicators.push({
      key: 'glucose',
      name: glucoseMeta.name,
      valueDisplay: '정보 없음',
      unit: glucoseMeta.unit,
      grade: 'MISSING',
      gradeLabel: '정보 없음',
      badgeColor: 'gray',
      definition: glucoseMeta.definition,
      detailedStage: '정보 없음',
      warningDisplay: false,
      warningMessage: '',
      subDescription: glucoseMeta.definition,
      bulletNote: '',
      isCaution: false,
      missing: true,
      withheld: false,
    });
  } else if (
    fastingGlucose < VALID_RANGES.fastingGlucose.min ||
    fastingGlucose > VALID_RANGES.fastingGlucose.max
  ) {
    indicators.push({
      key: 'glucose',
      name: glucoseMeta.name,
      valueDisplay: `${fastingGlucose} mg/dL`,
      unit: glucoseMeta.unit,
      grade: 'WITHHELD',
      gradeLabel: '판정 보류',
      badgeColor: 'gray',
      definition: glucoseMeta.definition,
      detailedStage: '판정 보류',
      warningDisplay: false,
      warningMessage: '',
      subDescription: '수치 확인이 필요하여 개별 판정을 보류했어요.',
      bulletNote: '',
      isCaution: false,
      missing: false,
      withheld: true,
    });
  } else {
    // T08-02: < 54 -> 주의 (검진 당시 혈당 매우 낮음)
    // T08-01: 54 <= glucose < 70 -> 경계 (검진 당시 혈당 낮음)
    // T05-01: 70 <= glucose < 100 -> 정상 (정상 범위)
    // T06-01: 100 <= glucose < 126 -> 경계 (공복혈당장애 범위)
    // T07-01: >= 126 -> 주의 (당뇨병 확인 필요)
    let matchedRule = GLUCOSE_RULES.NORMAL;
    let badgeColor: 'green' | 'amber' | 'red' = 'green';

    if (fastingGlucose < 54) {
      matchedRule = GLUCOSE_RULES.HYPOGLYCEMIA_SEVERE;
      badgeColor = 'red';
    } else if (fastingGlucose < 70) {
      matchedRule = GLUCOSE_RULES.HYPOGLYCEMIA_MILD;
      badgeColor = 'amber';
    } else if (fastingGlucose < 100) {
      matchedRule = GLUCOSE_RULES.NORMAL;
      badgeColor = 'green';
    } else if (fastingGlucose < 126) {
      matchedRule = GLUCOSE_RULES.IMPAIRED_FASTING_GLUCOSE;
      badgeColor = 'amber';
    } else {
      matchedRule = GLUCOSE_RULES.DIABETES_SUSPECTED;
      badgeColor = 'red';
    }

    const glucoseComp = comparePrevious('glucose', { value: fastingGlucose }, previousRecord);
    const markerPercent = calculateGlucosePercent(fastingGlucose);

    indicators.push({
      key: 'glucose',
      name: glucoseMeta.name,
      valueDisplay: `${fastingGlucose} mg/dL`,
      unit: glucoseMeta.unit,
      grade: matchedRule.grade,
      gradeLabel: matchedRule.resultBadge,
      badgeColor,
      definition: matchedRule.definition,
      detailedStage: matchedRule.detailedStage,
      warningDisplay: matchedRule.warningDisplay,
      warningMessage: matchedRule.warningMessage,
      ruleId: matchedRule.id,
      subDescription: matchedRule.definition,
      bulletNote: matchedRule.warningMessage,
      isCaution: matchedRule.grade === 'CAUTION' || matchedRule.grade === 'DANGER',
      missing: false,
      withheld: false,
      comparison: glucoseComp,
      rangeBar: {
        min: 30,
        max: 200,
        current: fastingGlucose,
        normalMax: 100,
        boundaryMax: 126,
        markerPercent,
      },
    });
  }

  // =========================================================================
  // 3. 총콜레스테롤 (Total Cholesterol) 판정 - 연속 경계 기준 적용
  // =========================================================================
  const cholMeta = INDICATOR_META.cholesterol;

  if (totalChol == null) {
    // 이번 검진 결측 시: 이전 검진 기록이 있으면 이전 검진 수치를 표시하되 명확히 표시
    if (previousRecord?.totalChol != null) {
      const prevChol = previousRecord.totalChol;
      const prevDate = previousRecord.checkupDate ? previousRecord.checkupDate.replace(/-/g, '.') : '이전 검진';

      let matchedRule = CHOLESTEROL_RULES.NORMAL;
      let badgeColor: 'green' | 'amber' | 'red' = 'green';

      if (prevChol >= 240) {
        matchedRule = CHOLESTEROL_RULES.HIGH;
        badgeColor = 'red';
      } else if (prevChol >= 200) {
        matchedRule = CHOLESTEROL_RULES.BORDERLINE;
        badgeColor = 'amber';
      } else {
        matchedRule = CHOLESTEROL_RULES.NORMAL;
        badgeColor = 'green';
      }

      const markerPercent = calculateCholesterolPercent(prevChol);

      indicators.push({
        key: 'cholesterol',
        name: cholMeta.name,
        valueDisplay: `${prevChol} mg/dL`,
        unit: cholMeta.unit,
        grade: matchedRule.grade,
        gradeLabel: matchedRule.resultBadge,
        badgeColor,
        definition: cholMeta.definition,
        detailedStage: `지난 검진 (${prevDate})`,
        warningDisplay: matchedRule.warningDisplay,
        warningMessage: matchedRule.warningMessage,
        ruleId: matchedRule.id,
        subDescription: cholMeta.definition,
        bulletNote: matchedRule.warningMessage,
        isCaution: matchedRule.grade === 'CAUTION' || matchedRule.grade === 'DANGER',
        missing: false,
        withheld: false,
        comparison: {
          hasPrevious: false,
          isSubstituteNotice: true,
          substituteNote: `* 이번 검진에 측정되지 않아 지난 검진(${prevDate}) 수치를 표시합니다.`,
        },
        rangeBar: {
          min: 100,
          max: 300,
          current: prevChol,
          normalMax: 200,
          boundaryMax: 240,
          markerPercent,
        },
      });
    } else {
      indicators.push({
        key: 'cholesterol',
        name: cholMeta.name,
        valueDisplay: '정보 없음',
        unit: cholMeta.unit,
        grade: 'MISSING',
        gradeLabel: '정보 없음',
        badgeColor: 'gray',
        definition: cholMeta.definition,
        detailedStage: '정보 없음',
        warningDisplay: false,
        warningMessage: '',
        subDescription: cholMeta.definition,
        bulletNote: '',
        isCaution: false,
        missing: true,
        withheld: false,
      });
    }
  } else if (
    totalChol < VALID_RANGES.totalCholesterol.min ||
    totalChol > VALID_RANGES.totalCholesterol.max
  ) {
    indicators.push({
      key: 'cholesterol',
      name: cholMeta.name,
      valueDisplay: `${totalChol} mg/dL`,
      unit: cholMeta.unit,
      grade: 'WITHHELD',
      gradeLabel: '판정 보류',
      badgeColor: 'gray',
      definition: cholMeta.definition,
      detailedStage: '판정 보류',
      warningDisplay: false,
      warningMessage: '',
      subDescription: '수치 확인이 필요하여 판정을 보류했어요.',
      bulletNote: '',
      isCaution: false,
      missing: false,
      withheld: true,
    });
  } else {
    // T10-01: < 200 -> 정상 (적정)
    // T10-02: 200 <= totalChol < 240 -> 경계 (경계)
    // T10-03: >= 240 -> 주의 (높음)
    let matchedRule = CHOLESTEROL_RULES.NORMAL;
    let badgeColor: 'green' | 'amber' | 'red' = 'green';

    if (totalChol >= 240) {
      matchedRule = CHOLESTEROL_RULES.HIGH;
      badgeColor = 'red';
    } else if (totalChol >= 200) {
      matchedRule = CHOLESTEROL_RULES.BORDERLINE;
      badgeColor = 'amber';
    } else {
      matchedRule = CHOLESTEROL_RULES.NORMAL;
      badgeColor = 'green';
    }

    const cholComp = comparePrevious('cholesterol', { value: totalChol }, previousRecord);
    const markerPercent = calculateCholesterolPercent(totalChol);

    indicators.push({
      key: 'cholesterol',
      name: cholMeta.name,
      valueDisplay: `${totalChol} mg/dL`,
      unit: cholMeta.unit,
      grade: matchedRule.grade,
      gradeLabel: matchedRule.resultBadge,
      badgeColor,
      definition: matchedRule.definition,
      detailedStage: matchedRule.detailedStage,
      warningDisplay: matchedRule.warningDisplay,
      warningMessage: matchedRule.warningMessage,
      ruleId: matchedRule.id,
      subDescription: matchedRule.definition,
      bulletNote: matchedRule.warningMessage,
      isCaution: matchedRule.grade === 'CAUTION' || matchedRule.grade === 'DANGER',
      missing: false,
      withheld: false,
      comparison: cholComp,
      rangeBar: {
        min: 100,
        max: 300,
        current: totalChol,
        normalMax: 200,
        boundaryMax: 240,
        markerPercent,
      },
    });
  }

  // Count cautions & check states
  const cautionItems = indicators.filter((item) => item.isCaution);
  const cautionCount = cautionItems.length;
  const hasPartialMissing = indicators.some((item) => item.missing);

  // Check if no judgeable indicators at all
  const judgeableCount = indicators.filter(
    (item) => item.grade === 'NORMAL' || item.grade === 'CAUTION' || item.grade === 'DANGER'
  ).length;
  const noJudgeableIndicators = judgeableCount === 0;

  // Sorting: 주의/경계 항목 우선! 그 외는 기본 순서(혈압 -> 혈당 -> 총콜레스테롤) 유지
  const sortedIndicators = [...indicators].sort((a, b) => {
    if (a.isCaution && !b.isCaution) return -1;
    if (!a.isCaution && b.isCaution) return 1;
    return 0;
  });

  // 날짜 형식 정리
  const dateFormatted = data.checkupDate ? data.checkupDate.replace(/-/g, '.') : '검진일 정보 없음';
  const orgFormatted = orgName ? orgName : '검진기관';

  // Hero title and subtitle
  let heroTitle = '';
  let heroSubtitle = '';

  if (noJudgeableIndicators) {
    heroTitle = '판정 가능한 핵심 지표 없음';
    heroSubtitle = '검진 기록이 조회되었으나 판정 기준을 적용할 수 있는 핵심 지표 수치가 확인되지 않았습니다.';
  } else if (cautionCount > 0) {
    const cautionNames = cautionItems.map((i) => (i.key === 'glucose' ? '혈당' : i.name)).join(' · ');
    heroTitle = `${cautionNames} 확인이 필요해요`;
    heroSubtitle = '두 수치가 함께 높거나 주의 항목이 있으면 심장·혈관 질환 위험이 커질 수 있어요. 지금 확인하면 생활습관만으로도 관리할 수 있는 단계예요.';
  } else {
    heroTitle = '확인된 지표에 주의 항목이 없어요';
    heroSubtitle = '확인된 3대 핵심 지표가 모두 정상 범위에 머물고 있어요. 지금의 건강한 생활습관을 유지해보세요.';
  }

  return {
    checkupDate: dateFormatted,
    checkupYear: parseInt(data.checkupDate?.slice(0, 4) || '', 10) || new Date().getFullYear(),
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
