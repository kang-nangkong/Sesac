import test from 'node:test';
import assert from 'node:assert/strict';
import {
  selectSummaryHeroImage,
  isDetailItemAbnormal,
  isDetailItemUnavailable,
} from '../src/lib/summaryImage.ts';

test('1순위: 혈압 수치가 단독으로 경계 이상인 경우 -> blood_pressure.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
  });
  assert.equal(result.key, 'blood_pressure');
  assert.equal(result.filename, 'blood_pressure.svg');
  assert.equal(result.path, '/images/summary/blood_pressure.svg');
  assert.equal(result.ruleMatched, '1-bp');
});

test('1순위: 공복혈당 수치가 단독으로 경계 이상인 경우 -> blood_glucose.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
  });
  assert.equal(result.key, 'blood_glucose');
  assert.equal(result.filename, 'blood_glucose.svg');
  assert.equal(result.path, '/images/summary/blood_glucose.svg');
  assert.equal(result.ruleMatched, '1-glucose');
});

test('1순위: 총콜레스테롤 수치가 단독으로 경계 이상인 경우 -> cholesterol.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'DANGER', gradeLabel: '주의' },
    ],
  });
  assert.equal(result.key, 'cholesterol');
  assert.equal(result.filename, 'cholesterol.svg');
  assert.equal(result.path, '/images/summary/cholesterol.svg');
  assert.equal(result.ruleMatched, '1-cholesterol');
});

test('1순위 규칙①: 2개 이상이 경계 이상일 때 등급이 높은 항목 우선 (주의 > 경계) -> 혈당이 주의면 혈당 노출', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'CAUTION', gradeLabel: '경계' }, // 경계
      { key: 'glucose', grade: 'DANGER', gradeLabel: '주의' }, // 주의
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
  });
  assert.equal(result.key, 'blood_glucose');
  assert.equal(result.filename, 'blood_glucose.svg');
  assert.equal(result.ruleMatched, '1-glucose');
});

test('1순위 규칙①: 2개 이상이 경계 이상일 때 등급이 높은 항목 우선 (주의 > 경계) -> 콜레스테롤이 주의면 콜레스테롤 노출', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'glucose', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'cholesterol', grade: 'DANGER', gradeLabel: '주의' },
    ],
  });
  assert.equal(result.key, 'cholesterol');
  assert.equal(result.filename, 'cholesterol.svg');
  assert.equal(result.ruleMatched, '1-cholesterol');
});

test('1순위 규칙②: 등급이 같으면 혈압 > 혈당 > 콜레스테롤 순 (혈압 경계, 혈당 경계 -> 혈압 노출)', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'glucose', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
  });
  assert.equal(result.key, 'blood_pressure');
  assert.equal(result.filename, 'blood_pressure.svg');
  assert.equal(result.ruleMatched, '1-bp');
});

test('1순위 규칙②: 등급이 같으면 혈압 > 혈당 > 콜레스테롤 순 (혈당 경계, 콜레스테롤 경계 -> 혈당 노출)', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'cholesterol', grade: 'CAUTION', gradeLabel: '경계' },
    ],
  });
  assert.equal(result.key, 'blood_glucose');
  assert.equal(result.filename, 'blood_glucose.svg');
  assert.equal(result.ruleMatched, '1-glucose');
});

test('1순위 S-02-03 실제 데이터: 혈압 138/86(주의), 공복혈당 105(경계), 총콜레스테롤 180(정상) -> blood_pressure.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', systolic: 138, diastolic: 86, grade: 'CAUTION', gradeLabel: '주의' },
      { key: 'glucose', value: 105, grade: 'CAUTION', gradeLabel: '경계' },
      { key: 'cholesterol', value: 180, grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: '체질량지수', value: '23.1', evaluation: '정상' },
    ],
  });
  assert.equal(result.key, 'blood_pressure');
  assert.equal(result.filename, 'blood_pressure.svg');
  assert.equal(result.ruleMatched, '1-bp');
});

test('2순위 2-1: 3대 지표에 경계·주의가 없고, 화면에 보이는 세부 검진 항목 중 비정상이 1개 이상 -> heart_result_needs_review.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: '체질량지수', value: '23.1', evaluation: '정상' },
      { name: 'AST', value: '45', evaluation: '질환의심' }, // 비정상
      { name: '요단백', value: '음성', evaluation: '정상' },
    ],
  });
  assert.equal(result.key, 'heart_result_needs_review');
  assert.equal(result.filename, 'heart_result_needs_review.svg');
  assert.equal(result.ruleMatched, '2-1');
});

test('2순위 2-1: 값이 없는 세부 검진 항목은 제외되며 비정상 판단에 영향 주지 않음', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: '체질량지수', value: '23.1', evaluation: '정상' },
      { name: 'AST', value: '', evaluation: '비정상' }, // 값 없음 -> 제외
      { name: '요단백', value: '음성', evaluation: '정상' },
    ],
  });
  // AST는 값이 없으므로 제외되어 모두 정상 -> 2-3
  assert.equal(result.key, 'heart_result_normal');
  assert.equal(result.filename, 'heart_result_normal.svg');
  assert.equal(result.ruleMatched, '2-3');
});

test('2순위 2-2 ①: 3대 지표에 경계·주의가 없고, 보일 세부 검진 항목이 없는 경우 -> heart_result_unavailable.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [], // 세부 항목 없음
  });
  assert.equal(result.key, 'heart_result_unavailable');
  assert.equal(result.filename, 'heart_result_unavailable.svg');
  assert.equal(result.ruleMatched, '2-2');
});

test('2순위 2-2 ①: 3대 지표에 경계·주의가 없고, 세부 검진 항목이 모두 판정 불가인 경우 -> heart_result_unavailable.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: '체질량지수', value: '23.1', evaluation: '판정보류' },
      { name: 'AST', value: '25', evaluation: '판정불가' },
    ],
  });
  assert.equal(result.key, 'heart_result_unavailable');
  assert.equal(result.filename, 'heart_result_unavailable.svg');
  assert.equal(result.ruleMatched, '2-2');
});

test('2순위 2-2 ②: 3대 지표(혈압·혈당·콜레스테롤)가 모두 정보 없음인 경우 -> heart_result_unavailable.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'MISSING', gradeLabel: '정보 없음' },
      { key: 'glucose', grade: 'MISSING', gradeLabel: '정보 없음' },
      { key: 'cholesterol', grade: 'MISSING', gradeLabel: '정보 없음' },
    ],
    detailItems: [
      { name: '체질량지수', value: '23.1', evaluation: '정상' },
    ],
  });
  assert.equal(result.key, 'heart_result_unavailable');
  assert.equal(result.filename, 'heart_result_unavailable.svg');
  assert.equal(result.ruleMatched, '2-2');
});

test('2순위 2-3: 2-1, 2-2에 해당하지 않고 판정된 항목이 모두 정상 -> heart_result_normal.svg', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: '체질량지수', value: '23.1', evaluation: '정상' },
      { name: 'AST', value: '28', evaluation: '정상' },
      { name: 'ALT', value: '38', evaluation: '정상' },
    ],
  });
  assert.equal(result.key, 'heart_result_normal');
  assert.equal(result.filename, 'heart_result_normal.svg');
  assert.equal(result.ruleMatched, '2-3');
});

test('세부 검진 항목 판정값 분류 검증: 낮음(주의), 높음(주의), 감소(주의), 복부비만 주의, 비만, 과체중 등', () => {
  // 1. 비정상 판정값 검증
  assert.equal(isDetailItemAbnormal({ evaluation: '낮음(주의)' }), true, 'HDL 낮음(주의)는 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '높음(주의)' }), true, 'LDL/중성지방 높음(주의)는 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '감소(주의)' }), true, 'eGFR 감소(주의)는 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '복부비만 주의' }), true, '허리둘레 복부비만 주의는 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '비만' }), true, 'BMI 비만은 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '주의' }), true, '간기능/신장기능 주의는 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '비정상' }), true, '요단백 비정상은 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '양성' }), true, '양성은 비정상');
  assert.equal(isDetailItemAbnormal({ evaluation: '약양성±' }), true, '약양성±은 비정상');

  // 2. 정상 판정값 검증
  assert.equal(isDetailItemAbnormal({ evaluation: '정상' }), false, '정상은 비정상이 아님');
  assert.equal(isDetailItemAbnormal({ evaluation: '과체중' }), false, '과체중(비만전단계)은 정상 범주');
  assert.equal(isDetailItemAbnormal({ evaluation: '음성' }), false, '음성은 비정상이 아님');

  // 3. 판정불가 판정값 검증
  assert.equal(isDetailItemAbnormal({ evaluation: '판정불가' }), false, '판정불가는 비정상이 아님');
  assert.equal(isDetailItemUnavailable({ evaluation: '판정불가' }), true, '판정불가 처리');
  assert.equal(isDetailItemUnavailable({ evaluation: '판정보류' }), true, '판정보류 처리');
  assert.equal(isDetailItemUnavailable({ evaluation: '확인불가' }), true, '확인불가 처리');
  assert.equal(isDetailItemUnavailable({ evaluation: '미측정' }), true, '미측정 처리');
  assert.equal(isDetailItemUnavailable({ evaluation: '정보 없음' }), true, '정보 없음 처리');

  // 4. 단순 include("정상") 방지 검증 (비정상 문자열이 정상으로 판정되지 않아야 함)
  assert.equal(isDetailItemAbnormal({ evaluation: '비정상' }), true);
  assert.equal(isDetailItemUnavailable({ evaluation: '비정상' }), false);
});

test('회귀 검증: HDL 콜레스테롤 35(낮음(주의)) 적용 시 캐릭터가 heart_result_needs_review.svg로 선정됨 (규칙 2-1)', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: 'HDL 콜레스테롤', value: '35', evaluation: '낮음(주의)' },
      { name: '체질량지수', value: '22.0', evaluation: '정상' },
    ],
  });
  assert.equal(result.key, 'heart_result_needs_review');
  assert.equal(result.filename, 'heart_result_needs_review.svg');
  assert.equal(result.ruleMatched, '2-1');
});

test('회귀 검증: LDL 콜레스테롤 140 및 중성지방 180(높음(주의)) 적용 시 캐릭터가 heart_result_needs_review.svg로 선정됨 (규칙 2-1)', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: 'LDL 콜레스테롤', value: '140', evaluation: '높음(주의)' },
      { name: '중성지방', value: '180', evaluation: '높음(주의)' },
    ],
  });
  assert.equal(result.key, 'heart_result_needs_review');
  assert.equal(result.filename, 'heart_result_needs_review.svg');
  assert.equal(result.ruleMatched, '2-1');
});

test('회귀 검증: BMI 과체중(24.0) 단독 시 비정상으로 오판되지 않고 모두 정상(heart_result_normal.svg)으로 처리됨 (규칙 2-3)', () => {
  const result = selectSummaryHeroImage({
    indicators: [
      { key: 'bp', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'glucose', grade: 'NORMAL', gradeLabel: '정상' },
      { key: 'cholesterol', grade: 'NORMAL', gradeLabel: '정상' },
    ],
    detailItems: [
      { name: '체질량지수', value: '24.0', evaluation: '과체중' },
      { name: '혈색소', value: '13.5', evaluation: '정상' },
    ],
  });
  assert.equal(result.key, 'heart_result_normal');
  assert.equal(result.filename, 'heart_result_normal.svg');
  assert.equal(result.ruleMatched, '2-3');
});
