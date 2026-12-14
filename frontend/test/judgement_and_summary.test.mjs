import test from 'node:test';
import assert from 'node:assert/strict';

// Import judgement functions
import { evaluateIndicators, parseBloodPressure } from '../src/lib/judgement.ts';

test('혈압 문자열 파싱 (수축기/이완기 분리 및 단위)', () => {
  const parsed1 = parseBloodPressure('138/86');
  assert.equal(parsed1.systolic, 138);
  assert.equal(parsed1.diastolic, 86);

  const parsedWithSpaces = parseBloodPressure(' 120 / 80 ');
  assert.equal(parsedWithSpaces.systolic, 120);
  assert.equal(parsedWithSpaces.diastolic, 80);

  const invalid = parseBloodPressure('invalid');
  assert.equal(invalid.systolic, null);
  assert.equal(invalid.diastolic, null);
});

test('S-02-03: 주의 항목 있음 - 주의 항목 우선 노출 및 라벨 부착', () => {
  const result = evaluateIndicators({
    bpSystolic: 138,
    bpDiastolic: 86,
    fastingGlucose: 105,
    totalChol: 180,
    checkupDate: '2026-11-16',
    orgName: 'OO의원',
    evaluation: '정상B(경계)',
  });

  assert.equal(result.cautionCount, 2); // BP and Glucose
  assert.equal(result.allNormal, false);
  assert.equal(result.hasPartialMissing, false);

  // Indicators: BP (주의) & Glucose (경계) prioritized before Cholesterol (정상)
  assert.equal(result.indicators[0].isCaution, true);
  assert.equal(result.indicators[1].isCaution, true);
  assert.equal(result.indicators[2].key, 'cholesterol');
  assert.equal(result.indicators[2].isCaution, false);

  // Check attached labels
  const bp = result.indicators.find((i) => i.key === 'bp');
  assert.equal(bp.gradeLabel, '경계'); // T02-02: 130~139 or 80~89 -> 정상B(경계)
  assert.equal(bp.detailedStage, '정상B(경계)');
  assert.equal(bp.unit, 'mmHg');

  const glucose = result.indicators.find((i) => i.key === 'glucose');
  assert.equal(glucose.gradeLabel, '경계'); // T06-01: 100~125 -> 공복혈당장애 범위
  assert.equal(glucose.detailedStage, '공복혈당장애 범위');
  assert.equal(glucose.unit, 'mg/dL');

  const chol = result.indicators.find((i) => i.key === 'cholesterol');
  assert.equal(chol.gradeLabel, '정상');
  assert.equal(chol.unit, 'mg/dL');

  // Hero text contains caution items
  assert.ok(result.heroTitle.includes('확인이 필요해요'));
  assert.equal(result.institutionEvaluation, '정상B(경계)');
});

test('S-02-04: 확인된 항목에 주의 없음 (3대 지표 기본 순서 유지)', () => {
  const result = evaluateIndicators({
    bpSystolic: 115,
    bpDiastolic: 75,
    fastingGlucose: 90,
    totalChol: 170,
    checkupDate: '2026-10-01',
    orgName: '한국건강검진센터',
  });

  assert.equal(result.cautionCount, 0);
  assert.equal(result.allNormal, true);

  // Default order: bp -> glucose -> cholesterol
  assert.equal(result.indicators[0].key, 'bp');
  assert.equal(result.indicators[1].key, 'glucose');
  assert.equal(result.indicators[2].key, 'cholesterol');

  assert.ok(result.heroTitle.includes('주의 항목이 없어요'));
});

test('S-02-05: 일부 수치 누락 (0, 정상으로 왜곡하지 않고 "정보 없음" 처리)', () => {
  const result = evaluateIndicators({
    bpSystolic: 120,
    bpDiastolic: 80,
    fastingGlucose: 95,
    totalChol: null, // 지질 검사 누락 또는 검사 주기 아님
    checkupDate: '2026-09-15',
  });

  assert.equal(result.hasPartialMissing, true);

  const chol = result.indicators.find((i) => i.key === 'cholesterol');
  assert.ok(chol);
  assert.equal(chol.missing, true);
  assert.equal(chol.grade, 'MISSING');
  assert.equal(chol.gradeLabel, '정보 없음');
  assert.equal(chol.valueDisplay, '정보 없음');
  assert.notEqual(chol.gradeLabel, '정상', '누락값을 정상으로 치환하면 안 됩니다.');
});

test('판정 근거 부재 / 비정상 수치 - 판정 보류 (WITHHELD)', () => {
  const result = evaluateIndicators({
    bpSystolic: 40, // 비현실적인 극단치
    bpDiastolic: 20,
    fastingGlucose: 90,
    totalChol: 180,
    checkupDate: '2026-08-10',
  });

  const bp = result.indicators.find((i) => i.key === 'bp');
  assert.equal(bp.withheld, true);
  assert.equal(bp.grade, 'WITHHELD');
  assert.equal(bp.gradeLabel, '판정 보류');
});

test('조회 결과는 있으나 판정 가능한 지표가 하나도 없는 경우 (판정 가능한 지표 없음)', () => {
  const result = evaluateIndicators({
    bpSystolic: null,
    bpDiastolic: null,
    fastingGlucose: null,
    totalChol: null,
    checkupDate: '2026-07-01',
  });

  assert.equal(result.noJudgeableIndicators, true);
  assert.equal(result.allNormal, false, '판정 불가 상태는 "주의 없음"으로 취급하지 않습니다.');
  assert.ok(result.heroTitle.includes('판정 가능한 핵심 지표 없음'));
});
