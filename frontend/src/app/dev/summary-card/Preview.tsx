'use client';

import React, { useState } from 'react';

import { evaluateIndicators, SummaryCardData } from '@/lib/judgement';
import { SummaryCardView, DetailItem, handleLandingChatbot } from '@/components/SummaryCardView';
import { selectSummaryHeroImage } from '@/lib/summaryImage';

const scenarios = {
  single: '경계 1개',
  caution: '경계 이상 2개',
  three: '경계 이상 3개',
  needs_review: '세부 항목 비정상',
  all_normal: '모두 정상',
  changed: '이전 검진 대비 변화',
  glucose_prio: '혈당 우선',
  chol_prio: '콜레스테롤 우선',
  missing: '일부 미검사',
  no_judgeable: '판정 보류',
  custom: '직접 입력',
  loading: '로딩',
  error: '조회 오류',
} as const;
type ScenarioType = keyof typeof scenarios;

export default function DevSummaryCardPage() {
  const [activeScenario, setActiveScenario] = useState<ScenarioType>('single');
  const [detailExpanded, setDetailExpanded] = useState(true);
  const [detailLoading, setDetailLoading] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);

  // Custom data state for testing future data modifications
  const [customBp, setCustomBp] = useState('138/86');
  const [customGlucose, setCustomGlucose] = useState('105');
  const [customChol, setCustomChol] = useState('180');
  const [customDate, setCustomDate] = useState('2026.11.16');
  const [customOrg, setCustomOrg] = useState('OO의원');

  // 1. S-02-03: Caution present (Exact values from S-02-03.svg)
  const mockCautionData: SummaryCardData = evaluateIndicators({
    bpSystolic: 138,
    bpDiastolic: 86,
    fastingGlucose: 105,
    totalChol: 180,
    checkupDate: '2026.11.16',
    orgName: 'OO의원',
    evaluation: '정상B(경계)',
  });

  // 2. S-02-04: All normal in confirmed indicators
  const mockAllNormalData: SummaryCardData = evaluateIndicators({
    bpSystolic: 118,
    bpDiastolic: 76,
    fastingGlucose: 92,
    totalChol: 175,
    checkupDate: '2023.11.14',
    orgName: '한국건강관리협회',
    evaluation: '정상A',
  });

  // 3. S-02-05: Partial missing (e.g. cholesterol cycle skipped -> "정보 없음")
  const mockMissingData: SummaryCardData = evaluateIndicators({
    bpSystolic: 135,
    bpDiastolic: 88,
    fastingGlucose: 98,
    totalChol: null, // missing cholesterol
    checkupDate: '2022.05.20',
    orgName: '서울메디케어의원',
    evaluation: '정상B',
  });

  // 4. No judgeable indicators
  const mockNoJudgeableData: SummaryCardData = evaluateIndicators({
    bpSystolic: 300, // unrealistic out-of-bounds -> WITHHELD
    bpDiastolic: 15,
    fastingGlucose: null,
    totalChol: null,
    checkupDate: '2021.08.10',
    orgName: '참내과의원',
    evaluation: '판정보류',
  });

  // 5. Blood glucose priority (1순위 혈당: 혈당 주의 130 > 혈압 경계 125/82)
  const mockGlucosePriorityData: SummaryCardData = evaluateIndicators({
    bpSystolic: 125,
    bpDiastolic: 82,
    fastingGlucose: 130, // 주의
    totalChol: 180,
    checkupDate: '2026.11.16',
    orgName: 'OO의원',
    evaluation: '당뇨의심',
  });

  // 6. Cholesterol priority (1순위 콜레스테롤: 콜레스테롤 주의 250)
  const mockCholPriorityData: SummaryCardData = evaluateIndicators({
    bpSystolic: 118,
    bpDiastolic: 76,
    fastingGlucose: 92,
    totalChol: 250, // 주의
    checkupDate: '2026.11.16',
    orgName: 'OO의원',
    evaluation: '고지혈증의심',
  });

  const [cardSpreadPreset, setCardSpreadPreset] = useState<'default' | 'all_collapsed' | 'all_expanded'>('default');
  const [viewKey, setViewKey] = useState(0);

  const getExpandedCardsPreset = () => {
    switch (cardSpreadPreset) {
      case 'all_collapsed':
        return { bp: false, glucose: false, cholesterol: false };
      case 'all_expanded':
        return { bp: true, glucose: true, cholesterol: true };
      case 'default':
      default:
        return { bp: false, glucose: true, cholesterol: false };
    }
  };

  // Standard S-03 detail examination items (matching S-02-03.svg)
  const mockDetailItems: DetailItem[] = [
    { category: '신체 계측', name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상' },
    { category: '신체 계측', name: '허리둘레', value: '86', unit: 'cm', evaluation: '정상' },
    { category: '혈액 검사', name: '혈색소', value: '13.1', unit: 'g/dL', evaluation: '정상' },
    { category: '간기능 검사', name: 'AST', value: '28', unit: 'U/L', evaluation: '정상' },
    { category: '간기능 검사', name: 'ALT', value: '38', unit: 'U/L', evaluation: '정상' },
    { category: '간기능 검사', name: '감마지티피(γ-GTP)', value: '41', unit: 'U/L', evaluation: '정상' },
    { category: '신장기능 검사', name: '혈청크레아티닌', value: '0.8', unit: 'mg/dL', evaluation: '정상' },
    { category: '신장기능 검사', name: '신사구체여과율(eGFR)', value: '98', unit: 'mL/min', evaluation: '정상' },
    { category: '요검사', name: '요단백', value: '음성', unit: '', evaluation: '정상' },
  ];

  // 2-1: 세부 검진 항목 중 비정상 1개 이상 (heart_result_needs_review.svg)
  const mockNeedsReviewDetailItems: DetailItem[] = [
    { category: '신체 계측', name: '체질량지수(BMI)', value: '23.1', unit: 'kg/m²', evaluation: '정상' },
    { category: '신체 계측', name: '허리둘레', value: '86', unit: 'cm', evaluation: '정상' },
    { category: '혈액 검사', name: '혈색소', value: '13.1', unit: 'g/dL', evaluation: '정상' },
    { category: '간기능 검사', name: 'AST', value: '52', unit: 'U/L', evaluation: '비정상' },
    { category: '간기능 검사', name: 'ALT', value: '38', unit: 'U/L', evaluation: '정상' },
    { category: '간기능 검사', name: '감마지티피(γ-GTP)', value: '41', unit: 'U/L', evaluation: '정상' },
    { category: '신장기능 검사', name: '혈청크레아티닌', value: '0.8', unit: 'mg/dL', evaluation: '정상' },
    { category: '신장기능 검사', name: '신사구체여과율(eGFR)', value: '98', unit: 'mL/min', evaluation: '정상' },
    { category: '요단백', name: '요단백', value: '음성', unit: '', evaluation: '정상' },
  ];

  // Pick data based on active scenario
  let currentSummaryData: SummaryCardData | null = null;
  let currentLoadingSummary = false;
  let currentSummaryError: string | null = null;
  const sample = { bpSystolic: 118, bpDiastolic: 76, fastingGlucose: 105, totalChol: 175,
    checkupDate: '2026.11.16', orgName: '가상 검진센터' };

  if (activeScenario === 'loading') {
    currentLoadingSummary = true;
  } else if (activeScenario === 'error') {
    currentSummaryError = '가상 데이터 조회 오류 테스트입니다. (DB/외부 API 미호출)';
  } else if (activeScenario === 'caution') {
    currentSummaryData = mockCautionData;
  } else if (activeScenario === 'all_normal') {
    currentSummaryData = mockAllNormalData;
  } else if (activeScenario === 'glucose_prio') {
    currentSummaryData = mockGlucosePriorityData;
  } else if (activeScenario === 'chol_prio') {
    currentSummaryData = mockCholPriorityData;
  } else if (activeScenario === 'needs_review') {
    currentSummaryData = mockAllNormalData;
  } else if (activeScenario === 'missing') {
    currentSummaryData = mockMissingData;
  } else if (activeScenario === 'no_judgeable') {
    currentSummaryData = mockNoJudgeableData;
  } else if (activeScenario === 'single') {
    currentSummaryData = evaluateIndicators(sample);
  } else if (activeScenario === 'three') {
    currentSummaryData = evaluateIndicators({ ...sample, bpSystolic: 138, bpDiastolic: 86, totalChol: 250 });
  } else if (activeScenario === 'changed') {
    currentSummaryData = evaluateIndicators({ ...sample, previousRecord: {
      ...sample, checkupDate: '2024.11.16', fastingGlucose: 92,
    }});
  } else if (activeScenario === 'custom') {
    const numeric = (v: string = '') => v.trim() && Number.isFinite(Number(v)) ? Number(v) : null;
    const [sys, dia] = customBp.split('/');
    currentSummaryData = evaluateIndicators({
      bpSystolic: numeric(sys), bpDiastolic: numeric(dia),
      fastingGlucose: numeric(customGlucose), totalChol: numeric(customChol),
      checkupDate: customDate, orgName: customOrg,
    });
  }

  // Active detail items based on scenario
  let activeDetailItems: DetailItem[] = mockDetailItems;
  if (activeScenario === 'needs_review') {
    activeDetailItems = mockNeedsReviewDetailItems;
  } else if (activeScenario === 'no_judgeable') {
    activeDetailItems = [];
  }

  // Calculate selected hero image for current scenario
  const currentIndicators = currentSummaryData?.indicators?.map((i) => ({
    key: i.key as 'bp' | 'glucose' | 'cholesterol',
    grade: i.grade,
    gradeLabel: i.gradeLabel,
    valueDisplay: i.valueDisplay,
  })) || [];

  const liveHeroResult = selectSummaryHeroImage({
    indicators: currentIndicators,
    detailItems: activeDetailItems,
  });

  const handleToggleDetail = () => {
    setDetailExpanded((prev) => !prev);
  };

  const handleRetryDetail = () => {
    setDetailLoading(true);
    setDetailError(null);
    setTimeout(() => {
      setDetailLoading(false);
    }, 400);
  };

  const handleSimulateDetailError = () => {
    setDetailExpanded(true);
    setDetailError('세부 검진 항목 불러오기 실패 (가상 에러)');
  };

  return (
    <div className="min-h-screen bg-[#E5E9E7] flex flex-col items-center pb-12">
      {!currentLoadingSummary && !currentSummaryError && <div aria-hidden="true" className="summary-nav-space" />}
      <section aria-label="개발용 검진 시나리오" className="w-full max-w-[402px] bg-slate-900 text-white p-3 shadow-lg text-xs">
        <div className="flex items-center justify-between mb-3">
          <strong className="text-emerald-300">개발용 · 가상 데이터</strong>
          <a className="rounded-lg bg-white px-3 py-2 font-bold text-slate-900" href="/summary">내 정보로 확인 ↗</a>
        </div>
        <div className="grid grid-cols-3 gap-1.5 mb-3">
          {(Object.keys(scenarios) as ScenarioType[]).map(key => (
            <button key={key} type="button" aria-pressed={activeScenario === key}
              onClick={() => {
                setActiveScenario(key);
                setDetailError(null);
                setDetailExpanded(true);
                setViewKey(k => k + 1);
              }}
              className={`min-h-10 p-1 rounded-lg font-medium ${activeScenario === key
                ? 'bg-emerald-200 text-slate-950' : 'bg-slate-800 text-slate-200 hover:bg-slate-700'}`}>
              {scenarios[key]}
            </button>
          ))}
        </div>

        {activeScenario === 'custom' && (
          <div className="bg-slate-800 p-2.5 rounded mb-2 border border-blue-500/30 grid grid-cols-2 sm:grid-cols-5 gap-2 text-[11px]">
            <div>
              <label className="text-slate-400 block mb-0.5">혈압</label>
              <input
                type="text"
                value={customBp}
                onChange={(e) => setCustomBp(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-0.5">혈당</label>
              <input
                type="text"
                value={customGlucose}
                onChange={(e) => setCustomGlucose(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-0.5">콜레스테롤</label>
              <input
                type="text"
                value={customChol}
                onChange={(e) => setCustomChol(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-0.5">검진일</label>
              <input
                type="text"
                value={customDate}
                onChange={(e) => setCustomDate(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white"
              />
            </div>
            <div>
              <label className="text-slate-400 block mb-0.5">검진기관</label>
              <input
                type="text"
                value={customOrg}
                onChange={(e) => setCustomOrg(e.target.value)}
                className="w-full bg-slate-900 border border-slate-700 px-2 py-1 rounded text-white"
              />
            </div>
          </div>
        )}

        {/* S-03 Detail Control Buttons */}
        <div className="flex items-center gap-2 pt-1 border-t border-slate-800 text-[11px] mb-2">
          <span className="text-slate-400">S-03 상세 인터랙션:</span>
          <button
            type="button"
            onClick={handleToggleDetail}
            className="px-2 py-0.5 rounded bg-slate-800 text-slate-200 hover:bg-slate-700 font-medium"
          >
            {detailExpanded ? '상세 접기' : '상세 펼치기'}
          </button>
          <button
            type="button"
            onClick={handleSimulateDetailError}
            className="px-2 py-0.5 rounded bg-amber-900/60 text-amber-200 hover:bg-amber-800/80 font-medium"
          >
            상세 오류 시뮬레이션
          </button>
        </div>

        {/* Hero Image Selection Status Info */}
        <div className="bg-slate-800/90 border border-slate-700 p-2.5 rounded mb-2 flex flex-col gap-2 text-[11px]">
          <div className="flex flex-wrap items-center gap-2">
            <span className="text-slate-400">이미지</span>
            <span className="font-mono font-bold text-emerald-400 bg-emerald-950/60 px-2 py-0.5 rounded border border-emerald-800">
              {liveHeroResult.filename}
            </span>
            <span className="px-1.5 py-0.5 bg-slate-700 text-slate-200 rounded text-[10px]">
              {liveHeroResult.rule}
            </span>
          </div>
          <div className="text-slate-400 break-words">
            {liveHeroResult.reason}
          </div>

        </div>
        <div className="flex flex-wrap items-center gap-1.5 pt-1.5 border-t border-slate-800 text-[11px] overflow-x-auto">
          <span className="text-slate-400 shrink-0">카드 표시</span>
          <button
            type="button"
            onClick={() => {
              setCardSpreadPreset('default');
              setViewKey((k) => k + 1);
            }}
            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
              cardSpreadPreset === 'default'
                ? 'bg-emerald-600 text-white font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            혈당만 펼침
          </button>
          <button
            type="button"
            onClick={() => {
              setCardSpreadPreset('all_collapsed');
              setViewKey((k) => k + 1);
            }}
            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
              cardSpreadPreset === 'all_collapsed'
                ? 'bg-emerald-600 text-white font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            모두 접기
          </button>
          <button
            type="button"
            onClick={() => {
              setCardSpreadPreset('all_expanded');
              setViewKey((k) => k + 1);
            }}
            className={`px-2 py-0.5 rounded transition-colors whitespace-nowrap ${
              cardSpreadPreset === 'all_expanded'
                ? 'bg-emerald-600 text-white font-bold'
                : 'bg-slate-800 text-slate-300 hover:bg-slate-700'
            }`}
          >
            모두 펼치기
          </button>
        </div>
      </section>

      {/* Actual S-02 Summary Card Component (Pure UI driven by props) */}
      <div className="w-full max-w-[402px] shadow-2xl my-4">
        <SummaryCardView
          key={viewKey}
          defaultExpandedCards={getExpandedCardsPreset()}
          loadingSummary={currentLoadingSummary}
          summaryError={currentSummaryError}
          onRetrySummary={() => setActiveScenario('caution')}
          summaryData={currentSummaryData}
          detailExpanded={detailExpanded}
          onToggleDetail={handleToggleDetail}
          loadingDetail={detailLoading}
          detailError={detailError}
          onRetryDetail={handleRetryDetail}
          detailItems={activeDetailItems}
          badgeNotice={`가상 데이터 · ${scenarios[activeScenario]}`}
          onConfirm={() => alert('확인 클릭 인터랙션')}
          onActionGuideClick={() => alert('맞춤 건강 행동 가이드 클릭 (MVP 이후 지원 예정)')}
          onChatbotClick={handleLandingChatbot}
          onChatbotFloatingClick={handleLandingChatbot}
        />
      </div>
    </div>
  );
}
