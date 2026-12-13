import test from 'node:test';
import assert from 'node:assert/strict';

import {
  evaluateIndicators,
  parseBloodPressure,
} from '../src/lib/judgement.ts';

test('1. 혈압(BP) 데이터 사전 규칙 전체 검증 (T01-01 ~ T03-02)', () => {
  // T01-01: 수축기 < 120 and 이완기 < 80 -> 정상 (정상 범위, 경고문구 숨김)
  const bpNormal = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 90,
    totalChol: 180,
    checkupDate: '2026.11.16',
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bpNormal.grade, 'NORMAL');
  assert.equal(bpNormal.gradeLabel, '정상');
  assert.equal(bpNormal.detailedStage, '정상 범위');
  assert.equal(bpNormal.warningDisplay, false);

  // T02-01: 수축기 120~129 and 이완기 < 80 -> 경계 (정상B(경계), 경고 노출)
  const bpT02_01 = evaluateIndicators({
    bpSystolic: 125,
    bpDiastolic: 78,
    fastingGlucose: 90,
    totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bpT02_01.grade, 'CAUTION');
  assert.equal(bpT02_01.gradeLabel, '경계');
  assert.equal(bpT02_01.detailedStage, '정상B(경계)');
  assert.equal(bpT02_01.warningDisplay, true);
  assert.ok(bpT02_01.warningMessage.includes('식습관 관리') || bpT02_01.warningMessage.includes('경계 범위'));

  // T02-02: 수축기 130~139 or 이완기 80~89 -> 경계 (정상B(경계), S-02-03 실제 케이스 138/86)
  const bpT02_02 = evaluateIndicators({
    bpSystolic: 138,
    bpDiastolic: 86,
    fastingGlucose: 90,
    totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bpT02_02.grade, 'CAUTION');
  assert.equal(bpT02_02.gradeLabel, '경계');
  assert.equal(bpT02_02.detailedStage, '정상B(경계)');
  assert.equal(bpT02_02.warningDisplay, true);

  // T03-01: 수축기 140~159 or 이완기 90~99 -> 주의 (1기 고혈압 범위)
  const bpT03_01 = evaluateIndicators({
    bpSystolic: 145,
    bpDiastolic: 92,
    fastingGlucose: 90,
    totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bpT03_01.grade, 'DANGER');
  assert.equal(bpT03_01.gradeLabel, '주의');
  assert.equal(bpT03_01.detailedStage, '1기 고혈압 범위');
  assert.equal(bpT03_01.warningDisplay, true);
  assert.ok(bpT03_01.warningMessage.includes('전문의') || bpT03_01.warningMessage.includes('고혈압 위험'));

  // T03-02: 수축기 >= 160 or 이완기 >= 100 -> 주의 (2기 고혈압 범위)
  const bpT03_02 = evaluateIndicators({
    bpSystolic: 165,
    bpDiastolic: 102,
    fastingGlucose: 90,
    totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bpT03_02.grade, 'DANGER');
  assert.equal(bpT03_02.gradeLabel, '주의');
  assert.equal(bpT03_02.detailedStage, '2기 고혈압 범위');
  assert.equal(bpT03_02.warningDisplay, true);

  // 수축기/이완기 불일치 시 높은 단계 우선 판정 (수축기 125: 경계, 이완기 95: 주의 1기 고혈압 -> 최종 주의)
  const bpConflict = evaluateIndicators({
    bpSystolic: 125,
    bpDiastolic: 95,
    fastingGlucose: 90,
    totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bpConflict.grade, 'DANGER');
  assert.equal(bpConflict.gradeLabel, '주의');
  assert.equal(bpConflict.detailedStage, '1기 고혈압 범위');
});

test('2. 공복혈당(Glucose) 저혈당 및 고혈당 5단계 규칙 전체 검증', () => {
  // T08-02: < 54 -> 주의 (검진 당시 혈당 매우 낮음, 저혈당 경고)
  const gVeryLow = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 50,
    totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(gVeryLow.grade, 'DANGER');
  assert.equal(gVeryLow.gradeLabel, '주의');
  assert.equal(gVeryLow.detailedStage, '검진 당시 혈당 매우 낮음');
  assert.equal(gVeryLow.warningDisplay, true);
  assert.ok(gVeryLow.warningMessage.includes('저혈당') || gVeryLow.warningMessage.includes('매우 낮'));

  // T08-01: 54~69 -> 경계 (검진 당시 혈당 낮음)
  const gLow = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 65,
    totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(gLow.grade, 'CAUTION');
  assert.equal(gLow.gradeLabel, '경계');
  assert.equal(gLow.detailedStage, '검진 당시 혈당 낮음');
  assert.equal(gLow.warningDisplay, true);

  // T05-01: 70~99 -> 정상 (정상 범위, 경고 미노출)
  const gNormal = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 85,
    totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(gNormal.grade, 'NORMAL');
  assert.equal(gNormal.gradeLabel, '정상');
  assert.equal(gNormal.detailedStage, '정상 범위');
  assert.equal(gNormal.warningDisplay, false);

  // T06-01: 100~125 -> 경계 (공복혈당장애 범위)
  const gPreDiabetic = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 105,
    totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(gPreDiabetic.grade, 'CAUTION');
  assert.equal(gPreDiabetic.gradeLabel, '경계');
  assert.equal(gPreDiabetic.detailedStage, '공복혈당장애 범위');
  assert.equal(gPreDiabetic.warningDisplay, true);

  // T07-01: >= 126 -> 주의 (당뇨병 확인 필요)
  const gDiabetic = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 140,
    totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(gDiabetic.grade, 'DANGER');
  assert.equal(gDiabetic.gradeLabel, '주의');
  assert.equal(gDiabetic.detailedStage, '당뇨병 확인 필요');
  assert.equal(gDiabetic.warningDisplay, true);
});

test('3. 총콜레스테롤(Total Cholesterol) 3단계 규칙 검증', () => {
  // T10-01: < 200 -> 정상 (적정)
  const cNormal = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 90,
    totalChol: 185,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(cNormal.grade, 'NORMAL');
  assert.equal(cNormal.gradeLabel, '정상');
  assert.equal(cNormal.detailedStage, '적정');
  assert.equal(cNormal.warningDisplay, false);

  // T10-02: 200~239 -> 경계 (경계)
  const cWarning = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 90,
    totalChol: 220,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(cWarning.grade, 'CAUTION');
  assert.equal(cWarning.gradeLabel, '경계');
  assert.equal(cWarning.detailedStage, '경계');
  assert.equal(cWarning.warningDisplay, true);
  assert.ok(cWarning.warningMessage.includes('콜레스테롤') || cWarning.warningMessage.includes('높은'));

  // T10-03: >= 240 -> 주의 (높음)
  const cCaution = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 90,
    totalChol: 255,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(cCaution.grade, 'DANGER');
  assert.equal(cCaution.gradeLabel, '주의');
  assert.equal(cCaution.detailedStage, '높음');
  assert.equal(cCaution.warningDisplay, true);
});

test('4. 결측치 및 비정상 유효범위 초과치 (WITHHELD/MISSING) 안전 처리 검증', () => {
  // 유효범위 밖의 비정상 극단치 -> 판정보류 (WITHHELD)
  const outOfRange = evaluateIndicators({
    bpSystolic: 300, // max 250
    bpDiastolic: 80,
    fastingGlucose: 15, // min 30
    totalChol: 600, // max 500
  });

  const bp = outOfRange.indicators.find(i => i.key === 'bp');
  assert.equal(bp.grade, 'WITHHELD');
  assert.equal(bp.gradeLabel, '판정 보류');
  assert.equal(bp.warningDisplay, false);

  const glucose = outOfRange.indicators.find(i => i.key === 'glucose');
  assert.equal(glucose.grade, 'WITHHELD');
  assert.equal(glucose.gradeLabel, '판정 보류');

  const chol = outOfRange.indicators.find(i => i.key === 'cholesterol');
  assert.equal(chol.grade, 'WITHHELD');
  assert.equal(chol.gradeLabel, '판정 보류');

  // 누락값 (null) -> 정보 없음 (MISSING)
  const missing = evaluateIndicators({
    bpSystolic: null,
    bpDiastolic: null,
    fastingGlucose: null,
    totalChol: null,
  });

  missing.indicators.forEach(ind => {
    assert.equal(ind.grade, 'MISSING');
    assert.equal(ind.gradeLabel, '정보 없음');
    assert.equal(ind.valueDisplay, '정보 없음');
    assert.equal(ind.warningDisplay, false);
  });
});

test('5. 이전 검진 비교 로직 및 임상적 호전 판단 검증', () => {
  // 1) 고혈압/고혈당 수치 하강 -> 임상적 호전 (isImprovement = true)
  const improved = evaluateIndicators({
    bpSystolic: 120,
    bpDiastolic: 80,
    fastingGlucose: 95,
    totalChol: 180,
    previousRecord: {
      checkupDate: '2024.11.10',
      bpSystolic: 140,
      bpDiastolic: 90,
      fastingGlucose: 125,
      totalChol: 220,
    },
  });

  const bpComp = improved.indicators.find(i => i.key === 'bp').comparison;
  assert.equal(bpComp.hasPrevious, true);
  assert.equal(bpComp.previousValueDisplay, '140/90');
  assert.equal(bpComp.diffDirection, 'down');
  assert.equal(bpComp.isImprovement, true);

  const glucoseComp = improved.indicators.find(i => i.key === 'glucose').comparison;
  assert.equal(glucoseComp.hasPrevious, true);
  assert.equal(glucoseComp.diffDirection, 'down');
  assert.equal(glucoseComp.isImprovement, true);
  assert.ok(glucoseComp.diffText.includes('30 mg/dL'));

  // 2) 저혈당 영역으로의 하강 (< 70) -> 임상적 호전이 아님 (isImprovement = false)
  const hypoCase = evaluateIndicators({
    bpSystolic: 120,
    bpDiastolic: 80,
    fastingGlucose: 50, // 저혈당
    totalChol: 180,
    previousRecord: {
      checkupDate: '2024.11.10',
      fastingGlucose: 85,
    },
  });
  const hypoComp = hypoCase.indicators.find(i => i.key === 'glucose').comparison;
  assert.equal(hypoComp.diffDirection, 'down');
  assert.equal(hypoComp.isImprovement, false, '저혈당 진입 하강은 호전이 아니어야 합니다.');

  // 3) 이전 검진 기록 없음 (1건 이하) -> hasPrevious = false 또는 comparison = undefined
  const noPrev = evaluateIndicators({
    bpSystolic: 120,
    bpDiastolic: 80,
    fastingGlucose: 90,
    totalChol: 180,
    previousRecord: null,
  });
  const bpNoPrev = noPrev.indicators.find(i => i.key === 'bp');
  assert.equal(bpNoPrev.comparison?.hasPrevious ?? false, false);
});

test('6. 수치 구간 그래프 마커 위치 (0% ~ 100%) 유효성 검증', () => {
  const result = evaluateIndicators({
    bpSystolic: 138,
    bpDiastolic: 86,
    fastingGlucose: 105,
    totalChol: 180,
  });

  const bp = result.indicators.find(i => i.key === 'bp');
  assert.ok(bp.bpScaleData.systolicPercent >= 0 && bp.bpScaleData.systolicPercent <= 100);
  assert.ok(bp.bpScaleData.diastolicPercent >= 0 && bp.bpScaleData.diastolicPercent <= 100);

  const glucose = result.indicators.find(i => i.key === 'glucose');
  assert.ok(glucose.rangeBar.markerPercent >= 0 && glucose.rangeBar.markerPercent <= 100);

  const chol = result.indicators.find(i => i.key === 'cholesterol');
  assert.ok(chol.rangeBar.markerPercent >= 0 && chol.rangeBar.markerPercent <= 100);
});

test('7. 소수점 경계값 판정 및 연속 구간 판정 검증 (Decimal Boundaries)', () => {
  // 공복혈당 소수점 경계 검증
  // 1) 69.5 -> 경계 (T08-01, 54 <= glucose < 70)
  const g69_5 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 69.5, totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(g69_5.gradeLabel, '경계', '69.5 mg/dL은 정상(70 이상)이 아닌 경계(54~69.99)여야 합니다.');
  assert.equal(g69_5.ruleId, 'T08-01');

  // 2) 99.5 -> 정상 (T05-01, 70 <= glucose < 100)
  const g99_5 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 99.5, totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(g99_5.gradeLabel, '정상', '99.5 mg/dL은 공복혈당장애(100 이상)가 아닌 정상(99.99 이하)이어야 합니다.');
  assert.equal(g99_5.ruleId, 'T05-01');

  // 3) 125.5 -> 경계 (T06-01, 100 <= glucose < 126)
  const g125_5 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 125.5, totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(g125_5.gradeLabel, '경계', '125.5 mg/dL은 당뇨주의(126 이상)가 아닌 경계(125.99 이하)여야 합니다.');
  assert.equal(g125_5.ruleId, 'T06-01');

  // 4) 53.9 -> 주의 (T08-02, < 54)
  const g53_9 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 53.9, totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(g53_9.gradeLabel, '주의');
  assert.equal(g53_9.ruleId, 'T08-02');

  // 5) 54.0 -> 경계 (T08-01, 54 <= glucose < 70)
  const g54_0 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 54.0, totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(g54_0.gradeLabel, '경계');
  assert.equal(g54_0.ruleId, 'T08-01');

  // 6) 126.0 -> 주의 (T07-01, >= 126)
  const g126_0 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 126.0, totalChol: 180,
  }).indicators.find(i => i.key === 'glucose');
  assert.equal(g126_0.gradeLabel, '주의');
  assert.equal(g126_0.ruleId, 'T07-01');

  // 혈압 소수점 경계 검증
  // 1) 139.5 / 79 -> 경계 (수축기 130 이상 140 미만 -> T02-02)
  const bp139_5 = evaluateIndicators({
    bpSystolic: 139.5, bpDiastolic: 79, fastingGlucose: 90, totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bp139_5.gradeLabel, '경계', '139.5/79 mmHg는 정상이 아닌 경계여야 합니다.');
  assert.equal(bp139_5.ruleId, 'T02-02');

  // 2) 119.5 / 79 -> 정상 (수축기 < 120, 이완기 < 80 -> T01-01)
  const bp119_5 = evaluateIndicators({
    bpSystolic: 119.5, bpDiastolic: 79, fastingGlucose: 90, totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bp119_5.gradeLabel, '정상');
  assert.equal(bp119_5.ruleId, 'T01-01');

  // 3) 120.0 / 79.0 -> 경계 (T02-01)
  const bp120_0 = evaluateIndicators({
    bpSystolic: 120.0, bpDiastolic: 79.0, fastingGlucose: 90, totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bp120_0.gradeLabel, '경계');
  assert.equal(bp120_0.ruleId, 'T02-01');

  // 4) 159.5 / 85 -> 주의 (수축기 140 이상 160 미만 -> T03-01)
  const bp159_5 = evaluateIndicators({
    bpSystolic: 159.5, bpDiastolic: 85, fastingGlucose: 90, totalChol: 180,
  }).indicators.find(i => i.key === 'bp');
  assert.equal(bp159_5.gradeLabel, '주의');
  assert.equal(bp159_5.ruleId, 'T03-01');

  // 총콜레스테롤 소수점 경계 검증
  // 1) 199.5 -> 정상 (T10-01)
  const chol199_5 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 90, totalChol: 199.5,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(chol199_5.gradeLabel, '정상');
  assert.equal(chol199_5.ruleId, 'T10-01');

  // 2) 200.0 -> 경계 (T10-02)
  const chol200_0 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 90, totalChol: 200.0,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(chol200_0.gradeLabel, '경계');
  assert.equal(chol200_0.ruleId, 'T10-02');

  // 3) 239.5 -> 경계 (T10-02)
  const chol239_5 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 90, totalChol: 239.5,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(chol239_5.gradeLabel, '경계');
  assert.equal(chol239_5.ruleId, 'T10-02');

  // 4) 240.0 -> 주의 (T10-03)
  const chol240_0 = evaluateIndicators({
    bpSystolic: 115, bpDiastolic: 75, fastingGlucose: 90, totalChol: 240.0,
  }).indicators.find(i => i.key === 'cholesterol');
  assert.equal(chol240_0.gradeLabel, '주의');
  assert.equal(chol240_0.ruleId, 'T10-03');
});

test('8. 데이터 사전 상수 분리 및 하위 호환성 검증 (Data Dictionary Separation)', async () => {
  // src/constants/dataDictionary.ts 에서 직접 import
  const dict = await import('../src/constants/dataDictionary.ts');
  assert.equal(dict.DATA_DICTIONARY_VERSION, 'V0.1_261211');
  assert.ok(dict.VALID_RANGES);
  assert.ok(dict.INDICATOR_META);
  assert.ok(dict.BP_RULES);
  assert.ok(dict.GLUCOSE_RULES);
  assert.ok(dict.CHOLESTEROL_RULES);

  // src/lib/judgement.ts re-export 하위 호환성 확인
  const judge = await import('../src/lib/judgement.ts');
  assert.equal(judge.DATA_DICTIONARY_VERSION, 'V0.1_261211');
  assert.deepEqual(judge.VALID_RANGES, dict.VALID_RANGES);
  assert.deepEqual(judge.BP_RULES, dict.BP_RULES);
  assert.deepEqual(judge.GLUCOSE_RULES, dict.GLUCOSE_RULES);
  assert.deepEqual(judge.CHOLESTEROL_RULES, dict.CHOLESTEROL_RULES);
});

test('9. 가상 데이터 누출 방지 및 빈 결과 안전 처리 검증 (Virtual Data Leakage Prevention)', () => {
  // 검진 결과가 0건이거나 모든 지표가 null일 때 가상 수치(138/86, 105, 180, OO의원 등)가 주입되지 않는지 확인
  const emptyResult = evaluateIndicators({
    bpSystolic: null,
    bpDiastolic: null,
    fastingGlucose: null,
    totalChol: null,
    checkupDate: '최근 검진 기록 없음',
    orgName: '국민건강보험공단',
  });

  assert.equal(emptyResult.noJudgeableIndicators, true);
  assert.equal(emptyResult.cautionCount, 0);
  assert.equal(emptyResult.heroTitle, '판정 가능한 핵심 지표 없음');
  assert.equal(emptyResult.checkupDate, '최근 검진 기록 없음');
  assert.equal(emptyResult.orgName, '국민건강보험공단');

  const bp = emptyResult.indicators.find(i => i.key === 'bp');
  assert.equal(bp.grade, 'MISSING');
  assert.equal(bp.valueDisplay, '정보 없음');
  assert.equal(bp.warningDisplay, false);

  const glucose = emptyResult.indicators.find(i => i.key === 'glucose');
  assert.equal(glucose.grade, 'MISSING');
  assert.equal(glucose.valueDisplay, '정보 없음');

  const chol = emptyResult.indicators.find(i => i.key === 'cholesterol');
  assert.equal(chol.grade, 'MISSING');
  assert.equal(chol.valueDisplay, '정보 없음');
});


