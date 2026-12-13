import test from 'node:test';
import assert from 'node:assert/strict';
import { selectSummaryHeroImage } from '../src/lib/summaryImage.ts';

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
