import test from 'node:test';
import assert from 'node:assert/strict';
import { isDetailItemAbnormal } from '../src/lib/summaryImage.ts';
import { getDetailItemGraphData } from '../src/lib/detailGraph.ts';
import { convertFlaskRecordToDetailItems } from '../src/lib/apiAdapter.ts';
import fs from 'node:fs';
import path from 'node:path';

test('검진결과별 항목 노출 정책 (S-02-03 재배치 조건 및 목록 순서 검증)', async (t) => {
  // Helper to determine relocation active
  function evaluateRelocation({
    bpGrade,
    isBpMissing,
    glucoseGrade,
    isGlucoseMissing,
    cholGrade,
    isCholMissing,
    detailItems,
  }) {
    const isBpNormal = bpGrade === 'NORMAL' && !isBpMissing;
    const isGlucoseNormal = glucoseGrade === 'NORMAL' && !isGlucoseMissing;
    const isCholNormal = cholGrade === 'NORMAL' && !isCholMissing;
    const isCholMissingOrEmpty = isCholMissing || cholGrade === 'MISSING';

    const abnormalDetailItems = (detailItems || []).filter(isDetailItemAbnormal);
    const hasAbnormalDetails = abnormalDetailItems.length > 0;

    const isCaseA = isBpNormal && isGlucoseNormal && isCholNormal && hasAbnormalDetails;
    const isCaseB = isBpNormal && isGlucoseNormal && isCholMissingOrEmpty && hasAbnormalDetails;
    const isRelocationActive = isCaseA || isCaseB;

    let bottomDetailItems = [];
    if (isRelocationActive) {
      const remaining = (detailItems || []).filter((item) => !isDetailItemAbnormal(item));
      bottomDetailItems = [
        { name: '혈압', isNormal: true },
        { name: '혈당', isNormal: true },
      ];
      if (isCaseA) {
        bottomDetailItems.push({ name: '총콜레스테롤', isNormal: true });
      }
      bottomDetailItems.push(...remaining);
    } else {
      bottomDetailItems = [...(detailItems || [])];
    }

    return {
      isCaseA,
      isCaseB,
      isRelocationActive,
      abnormalDetailItems,
      bottomDetailItems,
    };
  }

  await t.test('① [CASE A] 3대 지표 모두 정상 + 세부 비정상 1개 -> 재배치 활성화 및 총콜레스테롤 하단 포함', () => {
    const details = [
      { name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상', isNormal: true },
      { name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'NORMAL',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'NORMAL',
      isCholMissing: false,
      detailItems: details,
    });

    assert.equal(result.isCaseA, true);
    assert.equal(result.isCaseB, false);
    assert.equal(result.isRelocationActive, true);
    assert.equal(result.abnormalDetailItems.length, 1);
    assert.equal(result.abnormalDetailItems[0].name, 'AST');

    // 하단 세부 항목: 혈압, 혈당, 총콜레스테롤 + 정상 세부항목
    const names = result.bottomDetailItems.map((i) => i.name);
    assert.deepEqual(names, ['혈압', '혈당', '총콜레스테롤', '체질량지수(BMI)']);
  });

  await t.test('② [CASE A] 3대 지표 모두 정상 + 세부 비정상 2개 이상 -> 모든 비정상 항목 상단 이동', () => {
    const details = [
      { name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상', isNormal: true },
      { name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상', isNormal: false },
      { name: '요단백', value: '±', unit: '', evaluation: '경계·재확인', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'NORMAL',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'NORMAL',
      isCholMissing: false,
      detailItems: details,
    });

    assert.equal(result.isCaseA, true);
    assert.equal(result.isRelocationActive, true);
    assert.equal(result.abnormalDetailItems.length, 2);
    assert.deepEqual(
      result.abnormalDetailItems.map((i) => i.name),
      ['AST', '요단백']
    );

    const bottomNames = result.bottomDetailItems.map((i) => i.name);
    assert.deepEqual(bottomNames, ['혈압', '혈당', '총콜레스테롤', '체질량지수(BMI)']);
  });

  await t.test('③ [CASE B] 혈압/혈당 정상 + 총콜레스테롤 결측 + 세부 비정상 1개 -> 재배치 활성, 총콜 상/하단 완전 제외', () => {
    const details = [
      { name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상', isNormal: true },
      { name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'NORMAL',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'MISSING',
      isCholMissing: true,
      detailItems: details,
    });

    assert.equal(result.isCaseA, false);
    assert.equal(result.isCaseB, true);
    assert.equal(result.isRelocationActive, true);

    // 하단 세부 항목: 혈압, 혈당 + 정상 세부항목 (총콜레스테롤 없음)
    const bottomNames = result.bottomDetailItems.map((i) => i.name);
    assert.deepEqual(bottomNames, ['혈압', '혈당', '체질량지수(BMI)']);
    assert.equal(bottomNames.includes('총콜레스테롤'), false);
  });

  await t.test('④ [CASE B] 혈압/혈당 정상 + 총콜레스테롤 결측 + 세부 비정상 2개 -> 재배치 활성', () => {
    const details = [
      { name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상', isNormal: true },
      { name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상', isNormal: false },
      { name: 'ALT', value: '48', unit: 'U/L', evaluation: '참고범위 초과(경계)', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'NORMAL',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'MISSING',
      isCholMissing: true,
      detailItems: details,
    });

    assert.equal(result.isCaseB, true);
    assert.equal(result.isRelocationActive, true);
    assert.equal(result.abnormalDetailItems.length, 2);
    const bottomNames = result.bottomDetailItems.map((i) => i.name);
    assert.deepEqual(bottomNames, ['혈압', '혈당', '체질량지수(BMI)']);
  });

  await t.test('⑤ [Figma 검증] 감마지티피 단독 비정상 (GGT 105 mg/dL, 경계) -> 재배치 활성', () => {
    const details = [
      { name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상', isNormal: true },
      { name: '감마지티피 GGT', value: '105', unit: 'mg/dL', evaluation: '경계', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'NORMAL',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'NORMAL',
      isCholMissing: false,
      detailItems: details,
    });

    assert.equal(result.isCaseA, true);
    assert.equal(result.isRelocationActive, true);
    assert.equal(result.abnormalDetailItems[0].name, '감마지티피 GGT');
  });

  await t.test('⑥ [정책 미적용] 총콜레스테롤 결측 + 세부 모두 정상 -> 재배치 미적용 (기존 유지)', () => {
    const details = [
      { name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상', isNormal: true },
      { name: 'AST', value: '24', unit: 'U/L', evaluation: '정상', isNormal: true },
    ];

    const result = evaluateRelocation({
      bpGrade: 'NORMAL',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'MISSING',
      isCholMissing: true,
      detailItems: details,
    });

    assert.equal(result.isCaseA, false);
    assert.equal(result.isCaseB, false);
    assert.equal(result.isRelocationActive, false);
  });

  await t.test('⑦ [정책 미적용] 3대 지표 중 주의/경계 있음 + 세부 비정상 -> 재배치 미적용 (기존 유지)', () => {
    const details = [
      { name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'CAUTION',
      isBpMissing: false,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'NORMAL',
      isCholMissing: false,
      detailItems: details,
    });

    assert.equal(result.isCaseA, false);
    assert.equal(result.isCaseB, false);
    assert.equal(result.isRelocationActive, false);
  });

  await t.test('⑧ [정책 미적용] 혈압 또는 혈당 결측 + 세부 비정상 -> 재배치 미적용 (기존 유지)', () => {
    const details = [
      { name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상', isNormal: false },
    ];

    const result = evaluateRelocation({
      bpGrade: 'MISSING',
      isBpMissing: true,
      glucoseGrade: 'NORMAL',
      isGlucoseMissing: false,
      cholGrade: 'NORMAL',
      isCholMissing: false,
      detailItems: details,
    });

    assert.equal(result.isCaseA, false);
    assert.equal(result.isCaseB, false);
    assert.equal(result.isRelocationActive, false);
  });
});

test('12개 세부 검진 항목 상세 게이지 그래프 산출 및 마커 위치 정밀 검증 (S-02-03)', async (t) => {
  await t.test('① [eGFR] 86 mL/min 검증 -> 역방향 경계 구간 정확히 44.0% 위치 산출', () => {
    const item = {
      name: '신사구체여과율(eGFR)',
      value: '86',
      unit: 'mL/min',
    };
    const graph = getDetailItemGraphData(item);
    assert.ok(graph);
    assert.equal(graph.markerLabel, '86');
    assert.equal(graph.segments.length, 3);
    assert.deepEqual(graph.labels, ['정상', '경계', '주의']);
    // cutoffs: 90 at 40%, 60 at 70%
    assert.deepEqual(graph.cutoffs, [
      { positionPercent: 40, label: '90' },
      { positionPercent: 70, label: '60' },
    ]);
    // 86: 40 + ((90 - 86) / 30) * 30 = 44.0%
    assert.equal(Math.round(graph.markerPos * 10) / 10, 44.0);
  });

  await t.test('② [eGFR] 정상(105) 및 주의(45) 구간 마커 위치 및 역방향 검증', () => {
    const normalItem = { name: '신사구체여과율(eGFR)', value: '105', unit: 'mL/min' };
    const normalGraph = getDetailItemGraphData(normalItem);
    assert.ok(normalGraph);
    assert.ok(normalGraph.markerPos < 40, '정상 수치는 40% 미만(좌측)에 위치해야 함');

    const dangerItem = { name: '신사구체여과율(eGFR)', value: '45', unit: 'mL/min' };
    const dangerGraph = getDetailItemGraphData(dangerItem);
    assert.ok(dangerGraph);
    assert.ok(dangerGraph.markerPos >= 70, '주의 수치는 70% 이상(우측)에 위치해야 함');
  });

  await t.test('③ [감마지티피 GGT] 남성 105 U/L 경계 검증 및 성별 부재 시 fallback null 검증', () => {
    const maleGgt = { name: '감마지티피(γ-GTP)', value: '105', unit: 'U/L', gender: 'M' };
    const ggtGraph = getDetailItemGraphData(maleGgt);
    assert.ok(ggtGraph);
    assert.equal(ggtGraph.segments.length, 2);
    assert.deepEqual(ggtGraph.labels, ['정상', '경계']);
    assert.deepEqual(ggtGraph.cutoffs, [{ positionPercent: 50, label: '63' }]);
    assert.ok(ggtGraph.markerPos > 50, '105는 남성 기준 63 초과이므로 50% 이상(경계)에 위치해야 함');

    // 성별 부재 시 안전하게 null 반환하여 텍스트 행으로 fallback
    const noGenderGgt = { name: '감마지티피(γ-GTP)', value: '105', unit: 'U/L' };
    assert.equal(getDetailItemGraphData(noGenderGgt), null);
  });

  await t.test('④ [BMI] 4구간 양방향 (18.5, 23, 30 기준선 및 저체중/정상/전단계/비만)', () => {
    const under = getDetailItemGraphData({ name: '체질량지수(BMI)', value: '17.2', unit: 'kg/m²' });
    assert.ok(under);
    assert.equal(under.segments.length, 4);
    assert.deepEqual(under.labels, ['저체중', '정상', '전단계', '비만']);
    assert.deepEqual(under.cutoffs, [
      { positionPercent: 20, label: '18.5' },
      { positionPercent: 50, label: '23' },
      { positionPercent: 80, label: '30' },
    ]);
    assert.ok(under.markerPos < 20, '17.2는 저체중 구간(0~20%)에 위치해야 함');

    const obese = getDetailItemGraphData({ name: '체질량지수(BMI)', value: '31.5', unit: 'kg/m²' });
    assert.ok(obese);
    assert.ok(obese.markerPos >= 80, '31.5는 비만 구간(80~100%)에 위치해야 함');
  });

  await t.test('⑤ [허리둘레] 남성(90) 및 여성(85) 기준 분기 및 성별 부재 시 fallback', () => {
    const maleWaist = getDetailItemGraphData({ name: '허리둘레', value: '92', unit: 'cm', gender: 'M' });
    assert.ok(maleWaist);
    assert.deepEqual(maleWaist.cutoffs, [{ positionPercent: 50, label: '90' }]);
    assert.ok(maleWaist.markerPos > 50);

    const femaleWaist = getDetailItemGraphData({ name: '허리둘레', value: '88', unit: 'cm', gender: 'F' });
    assert.ok(femaleWaist);
    assert.deepEqual(femaleWaist.cutoffs, [{ positionPercent: 50, label: '85' }]);
    assert.ok(femaleWaist.markerPos > 50);

    const noGenderWaist = getDetailItemGraphData({ name: '허리둘레', value: '88', unit: 'cm' });
    assert.equal(noGenderWaist, null);
  });

  await t.test('⑥ [혈색소] 3구간 양방향 (남성 13.0~16.5, 여성 12.0~15.5) 및 fallback', () => {
    const maleLow = getDetailItemGraphData({ name: '혈색소', value: '11.8', unit: 'g/dL', gender: 'M' });
    assert.ok(maleLow);
    assert.deepEqual(maleLow.cutoffs, [
      { positionPercent: 25, label: '13' },
      { positionPercent: 75, label: '16.5' },
    ]);
    assert.ok(maleLow.markerPos < 25);

    const noGenderHgb = getDetailItemGraphData({ name: '혈색소', value: '11.8', unit: 'g/dL' });
    assert.equal(noGenderHgb, null);
  });

  await t.test('⑦ [HDL 콜레스테롤] 역방향 3구간 (60, 40) - 55는 경계구간 내 좌측(49.5%) 위치 검증', () => {
    const hdl55 = getDetailItemGraphData({ name: 'HDL 콜레스테롤', value: '55', unit: 'mg/dL' });
    assert.ok(hdl55);
    assert.deepEqual(hdl55.cutoffs, [
      { positionPercent: 42, label: '60' },
      { positionPercent: 72, label: '40' },
    ]);
    // 55: 42 + ((60 - 55) / 20) * 30 = 42 + 7.5 = 49.5%
    assert.equal(Math.round(hdl55.markerPos * 10) / 10, 49.5);
    assert.ok(hdl55.markerPos < 57, '55는 경계 구간(42%~72%)의 중앙 57%보다 좌측에 위치해야 함');

    const hdl35 = getDetailItemGraphData({ name: 'HDL 콜레스테롤', value: '35', unit: 'mg/dL' });
    assert.ok(hdl35);
    assert.ok(hdl35.markerPos >= 72, '35는 주의 구간(72% 이상)에 위치해야 함');
  });

  await t.test('⑧ [LDL 콜레스테롤 & 중성지방] 순방향 3구간 (정상, 경계, 주의)', () => {
    const ldl = getDetailItemGraphData({ name: 'LDL 콜레스테롤', value: '145', unit: 'mg/dL' });
    assert.ok(ldl);
    assert.deepEqual(ldl.cutoffs, [
      { positionPercent: 42, label: '130' },
      { positionPercent: 72, label: '160' },
    ]);
    assert.ok(ldl.markerPos >= 42 && ldl.markerPos < 72);

    const tg = getDetailItemGraphData({ name: '중성지방', value: '180', unit: 'mg/dL' });
    assert.ok(tg);
    assert.deepEqual(tg.cutoffs, [
      { positionPercent: 42, label: '150' },
      { positionPercent: 72, label: '200' },
    ]);
    assert.ok(tg.markerPos >= 42 && tg.markerPos < 72);
  });

  await t.test('⑨ [AST & ALT] 2구간 표준 (정상, 경계)', () => {
    const ast = getDetailItemGraphData({ name: 'AST', value: '55', unit: 'U/L' });
    assert.ok(ast);
    assert.deepEqual(ast.cutoffs, [{ positionPercent: 50, label: '40' }]);
    assert.ok(ast.markerPos > 50);

    const alt = getDetailItemGraphData({ name: 'ALT', value: '48', unit: 'U/L' });
    assert.ok(alt);
    assert.deepEqual(alt.cutoffs, [{ positionPercent: 50, label: '35' }]);
    assert.ok(alt.markerPos > 50);
  });

  await t.test('⑩ [혈청크레아티닌] 2구간 (refMax 기준)', () => {
    const cr = getDetailItemGraphData({ name: '혈청크레아티닌', value: '1.8', unit: 'mg/dL', refMax: 1.5 });
    assert.ok(cr);
    assert.deepEqual(cr.cutoffs, [{ positionPercent: 50, label: '1.5' }]);
    assert.ok(cr.markerPos > 50);
  });

  await t.test('⑪ [요단백] 정성 지표 3구간 (음성, 약양성, 양성) 및 결측/미인식값 처리 검증', () => {
    // 정상 영역 (markerPos = 17)
    const normalValues = ['음성', '-', '0', 'negative', 'Negative'];
    for (const val of normalValues) {
      const g = getDetailItemGraphData({ name: '요단백', value: val, unit: '' });
      assert.ok(g, `Expected graph data for normal value '${val}'`);
      assert.equal(g.markerPos, 17, `Expected markerPos=17 for '${val}'`);
      assert.deepEqual(g.cutoffs, []);
      assert.equal(g.markerLabel, val);
    }

    // 경계 영역 (markerPos = 50.5): 약양성, ±, +-, trace, Trace
    const borderlineValues = ['±', '+-', '약양성', 'trace', 'Trace', '약양성(±)'];
    for (const val of borderlineValues) {
      const g = getDetailItemGraphData({ name: '요단백', value: val, unit: '' });
      assert.ok(g, `Expected graph data for borderline value '${val}'`);
      assert.equal(g.markerPos, 50.5, `Expected markerPos=50.5 for '${val}'`);
      assert.equal(g.markerLabel, val);
    }

    // 양성 영역 (markerPos = 83.5): 양성, +, 1+, 2+, 3+, positive, Positive
    const positiveValues = ['양성', '+', '1+', '2+', '3+', 'positive', 'Positive', '양성(1+)'];
    for (const val of positiveValues) {
      const g = getDetailItemGraphData({ name: '요단백', value: val, unit: '' });
      assert.ok(g, `Expected graph data for positive value '${val}'`);
      assert.equal(g.markerPos, 83.5, `Expected markerPos=83.5 for '${val}'`);
      assert.equal(g.markerLabel, val);
    }

    // 인식할 수 없는 데이터 및 결측값: null 반환 검증 (임의 양성 처리 방지)
    const invalidValues = ['', '   ', 'unknown', '미상', 'N/A', '불명'];
    for (const val of invalidValues) {
      const g = getDetailItemGraphData({ name: '요단백', value: val, unit: '' });
      assert.equal(g, null, `Expected null graph data for unrecognized/missing value '${val}'`);
    }
  });

  await t.test('⑫ [요단백 연계 검증] apiAdapter 변환 결과와 detailGraph 그래프 판정 일치 검증', () => {
    // apiAdapter.ts에서 요단백 판정 후 detailGraph로 전달되는 파이프라인 검증
    const testCases = [
      { input: '±', expectedEval: '경계·재확인', expectedIsNormal: false, expectedMarker: 50.5 },
      { input: '+-', expectedEval: '경계·재확인', expectedIsNormal: false, expectedMarker: 50.5 },
      { input: '약양성(±)', expectedEval: '경계·재확인', expectedIsNormal: false, expectedMarker: 50.5 },
      { input: 'negative', expectedEval: '정상', expectedIsNormal: true, expectedMarker: 17 },
      { input: 'Negative', expectedEval: '정상', expectedIsNormal: true, expectedMarker: 17 },
      { input: '음성', expectedEval: '정상', expectedIsNormal: true, expectedMarker: 17 },
      { input: '-', expectedEval: '정상', expectedIsNormal: true, expectedMarker: 17 },
      { input: '0', expectedEval: '정상', expectedIsNormal: true, expectedMarker: 17 },
      { input: '약양성', expectedEval: '경계·재확인', expectedIsNormal: false, expectedMarker: 50.5 },
      { input: 'trace', expectedEval: '경계·재확인', expectedIsNormal: false, expectedMarker: 50.5 },
      { input: 'Trace', expectedEval: '경계·재확인', expectedIsNormal: false, expectedMarker: 50.5 },
      { input: '1+', expectedEval: '양성·원인 확인', expectedIsNormal: false, expectedMarker: 83.5 },
      { input: '2+', expectedEval: '양성·원인 확인', expectedIsNormal: false, expectedMarker: 83.5 },
      { input: '3+', expectedEval: '양성·원인 확인', expectedIsNormal: false, expectedMarker: 83.5 },
      { input: '양성', expectedEval: '양성·원인 확인', expectedIsNormal: false, expectedMarker: 83.5 },
      { input: 'positive', expectedEval: '양성·원인 확인', expectedIsNormal: false, expectedMarker: 83.5 },
    ];

    for (const tc of testCases) {
      const items = convertFlaskRecordToDetailItems({
        is_empty_result: false,
        proteinuria: tc.input,
      });
      const proteinuriaItem = items.find((i) => i.name === '요단백');
      assert.ok(proteinuriaItem, `Item for proteinuria '${tc.input}' should exist`);
      assert.equal(proteinuriaItem.evaluation, tc.expectedEval, `Evaluation mismatch for '${tc.input}'`);
      if (tc.expectedIsNormal !== undefined) {
        assert.equal(proteinuriaItem.isNormal, tc.expectedIsNormal, `isNormal mismatch for '${tc.input}'`);
      }

      const graph = getDetailItemGraphData(proteinuriaItem);
      assert.ok(graph, `Graph data for '${tc.input}' should exist`);
      assert.equal(graph.markerPos, tc.expectedMarker, `Graph marker mismatch for '${tc.input}'`);
    }
  });

  await t.test('⑬ [챗봇 랜딩 검증] SummaryCardView.tsx의 handleLandingChatbot에서 window.open 제거 및 window.location.assign 적용 검증', () => {
    const summaryCardViewPath = path.resolve('src/components/SummaryCardView.tsx');
    const content = fs.readFileSync(summaryCardViewPath, 'utf8');

    // handleLandingChatbot 함수 구현부 추출
    const fnMatch = content.match(/export function handleLandingChatbot\(\)\s*\{([\s\S]*?)\}/);
    assert.ok(fnMatch, 'handleLandingChatbot function must be exported and exist');

    const fnBody = fnMatch[1];

    // 1. window.open 새 창 열기 방식이 제거되었는지 확인
    assert.equal(fnBody.includes('window.open'), false, 'handleLandingChatbot must not call window.open');
    assert.equal(fnBody.includes('_blank'), false, 'handleLandingChatbot must not use _blank');

    // 2. 현재 탭에서 이동하도록 window.location.assign(HARU_CHATBOT_URL)이 호출되는지 확인
    assert.match(fnBody, /window\.location\.assign\(\s*HARU_CHATBOT_URL\s*\)/, 'handleLandingChatbot must call window.location.assign(HARU_CHATBOT_URL)');

    // 3. 뒤로가기 이력 보존을 위해 window.location.replace가 사용되지 않았는지 확인
    assert.equal(fnBody.includes('window.location.replace'), false, 'handleLandingChatbot must not use window.location.replace');
  });
});
