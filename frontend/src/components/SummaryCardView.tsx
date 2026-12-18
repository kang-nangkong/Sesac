'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { createPortal } from 'react-dom';
import {
  ChevronDown,
  ChevronUp,
  AlertCircle,
  LogOut,
  X,
  MessageSquare,
  RefreshCw,
  Trash2,
  AlertTriangle,
} from 'lucide-react';
import { SummaryCardData } from '@/lib/judgement';
import { FloatingChatbotIcon } from '@/components/FloatingChatbotIcon';
import {
  useSummaryTracking,
  trackCardExpand,
  trackChatbotClick,
  SummaryIndicator,
  ChatbotEntryPoint,
} from '@/lib/analytics';
import {
  selectSummaryHeroImage,
  isValidDetailValue,
  isDetailItemAbnormal,
  isDetailItemUnavailable,
  HeroImageSelectionResult,
} from '@/lib/summaryImage';
import {
  getDetailItemGraphData,
  DetailGraphData,
  GraphSegment,
  GraphCutoff,
} from '@/lib/detailGraph';

export { getDetailItemGraphData };
export type { DetailGraphData, GraphSegment, GraphCutoff };

export interface DetailItem {
  name: string;
  value: string;
  unit: string;
  evaluation?: string;
  category?: string;
  isNormal?: boolean;
  gender?: 'M' | 'F';
  refMax?: number;
}

export const HARU_CHATBOT_URL =
  process.env.NEXT_PUBLIC_CHATBOT_URL ||
  '/chat/';

export function handleLandingChatbot() {
  if (typeof window !== 'undefined') {
    window.location.assign(HARU_CHATBOT_URL);
  }
}

export interface IndicatorCardOverride {
  name?: string;
  gradeLabel?: string;
  grade?: 'NORMAL' | 'CAUTION' | 'DANGER' | 'WITHHELD' | 'MISSING';
  value?: string;
  unit?: string;
  trendText?: string;
  description?: string;
  bulletNote?: string;
  detailedStage?: string;
  warningDisplay?: boolean;
  warningMessage?: string;

  // Scale bar & marker
  scaleValue?: string | number;
  scaleNormalMax?: string | number;
  scaleBoundaryMax?: string | number;
  scaleLabels?: [string, string, string];
  markerPositionPercent?: number;

  // Detail boxes
  detailTitle?: string;
  detailDescription?: string;
  chatbotButtonText?: string;
  ruleId?: string;
  hospitalTitle?: string;
  hospitalDescription?: string;
}

export interface HealthSummaryScreenData {
  heroTitleHighlight?: string; // e.g. "혈압"
  heroTitleRest?: string; // e.g. "확인이 필요해요"
  heroSubtitle1?: string;
  heroSubtitle2?: string;
  checkupDate?: string; // e.g. "2026.11.16"
  orgName?: string; // e.g. "OO의원"
  heroImageSrc?: string;

  bpCard?: IndicatorCardOverride;
  glucoseCard?: IndicatorCardOverride;
  cholesterolCard?: IndicatorCardOverride;

  detailItems?: DetailItem[];
  disclaimers?: string[];
  ctaButtonText?: string;
}

export interface SummaryCardViewProps {
  gender?: 'M' | 'F';
  // Direct data override (for future data modification and custom binding)
  data?: HealthSummaryScreenData;

  // Card initial expansion states override
  defaultExpandedCards?: Record<string, boolean>;

  // S-02 summary state from lib/judgement
  loadingSummary?: boolean;
  summaryError?: string | null;
  onRetrySummary?: () => void;
  summaryData?: SummaryCardData | null;

  // S-03 detail section state
  detailExpanded?: boolean;
  onToggleDetail?: () => void;
  loadingDetail?: boolean;
  detailError?: string | null;
  onRetryDetail?: () => void;
  detailItems?: DetailItem[] | null;

  // Action callbacks
  onLogout?: () => void;
  onDeleteData?: () => void;
  onDevResetUser?: () => void;
  isDevMode?: boolean;
  onBack?: () => void;
  onConfirm?: () => void;
  onHamburgerClick?: () => void;
  onActionGuideClick?: () => void;
  onChatbotClick?: () => void;
  onChatbotFloatingClick?: () => void;

  // Visual/Dev indicator
  badgeNotice?: string;
  showNavControls?: boolean;
}

/**
 * 건강요약카드 하단 베젤(홈 인디케이터) 배경색 및 그라데이션 동적 동기화
 * - 핵심 주요 지표 개별 카드(#card_blood_pressure, #card_blood_glucose, #card_total_cholesterol)와
 *   하단 베젤이 겹칠 경우: 중앙(#FFFFFF), 좌우 여백(#F2F4F6) linear-gradient 처리
 * - 카드 사이 여백, 핵심 지표 제목 및 일반 여백, 안내 영역: #F2F4F6
 * - 세부 검진 항목: #FFFFFF
 * - 상단 캐릭터 카드: #EAF5EF
 */
export function updateSummaryBottomBg() {
  if (typeof document === 'undefined') return;

  const scrollEl = document.getElementById('mockup-scroll-container');
  const targetY = scrollEl
    ? scrollEl.getBoundingClientRect().bottom - 2
    : typeof window !== 'undefined' ? window.innerHeight - 2 : 800;

  // 1. 최하단 스크롤 도달 시 #F2F4F6 고정
  if (scrollEl) {
    const atBottom = scrollEl.scrollTop + scrollEl.clientHeight >= scrollEl.scrollHeight - 5;
    if (atBottom) {
      document.body.style.setProperty('--summary-bottom-bg', '#F2F4F6');
      return;
    }
  }

  // 2. 핵심 주요 지표 개별 카드와 하단 베젤 접촉 검사
  const metricCards = Array.from(document.querySelectorAll('#key_health_metrics article'));
  let matchedCardGradient: string | null = null;

  for (const cardEl of metricCards) {
    if (cardEl) {
      const cardRect = cardEl.getBoundingClientRect();
      if (cardRect.top <= targetY && cardRect.bottom >= targetY - 1) {
        const containerRect = scrollEl
          ? scrollEl.getBoundingClientRect()
          : { left: 0, right: typeof window !== 'undefined' ? window.innerWidth : 402, width: 402 };
        const leftPx = Math.max(0, Math.round(cardRect.left - containerRect.left));
        const rightPx = Math.min(Math.round(containerRect.width), Math.round(cardRect.right - containerRect.left));
        matchedCardGradient = `linear-gradient(to right, #F2F4F6 0px, #F2F4F6 ${leftPx}px, #FFFFFF ${leftPx}px, #FFFFFF ${rightPx}px, #F2F4F6 ${rightPx}px, #F2F4F6 100%)`;
        break;
      }
    }
  }

  if (matchedCardGradient) {
    document.body.style.setProperty('--summary-bottom-bg', matchedCardGradient);
    return;
  }

  // 3. 섹션 단위 배경색 매핑 (아래쪽 섹션부터 우선 판별)
  const sections = [
    { id: 'summary_footer', bg: '#F2F4F6' },
    { id: 'summary_disclaimer', bg: '#F2F4F6' },
    { id: 'health_checkup_details', bg: '#FFFFFF' },
    { id: 'key_health_metrics', bg: '#F2F4F6' },
    { id: 'health_summary_card', bg: '#EAF5EF' },
  ];

  let matchedBg = '#F2F4F6';
  for (const section of sections) {
    const el = document.getElementById(section.id);
    if (el) {
      const rect = el.getBoundingClientRect();
      if (rect.top <= targetY && rect.bottom >= targetY - 1) {
        matchedBg = section.bg;
        break;
      }
    }
  }

  document.body.style.setProperty('--summary-bottom-bg', matchedBg);
}

interface DetailCardMeta {
  displayName: string;
  badgeLabel: string;
  badgeGrade: 'NORMAL' | 'CAUTION' | 'DANGER';
  badgeStyle: string;
  definition: string;
  detailedStage: string;
  warningMessage: string;
}

function getDetailItemCardMeta(item: DetailItem): DetailCardMeta {
  const rawName = item.name.trim();
  let displayName = rawName;
  if (rawName.includes('감마지티피') || rawName.includes('γ-GTP') || rawName.includes('yGPT')) {
    displayName = '감마지티피 GGT';
  }

  const evalStr = item.evaluation || '';
  let badgeLabel = '비정상';
  let badgeGrade: 'NORMAL' | 'CAUTION' | 'DANGER' = 'DANGER';

  if (evalStr.includes('경계')) {
    badgeLabel = '경계';
    badgeGrade = 'CAUTION';
  } else if (evalStr.includes('주의')) {
    badgeLabel = '주의';
    badgeGrade = 'DANGER';
  } else if (evalStr.includes('정상')) {
    badgeLabel = '정상';
    badgeGrade = 'NORMAL';
  }

  const badgeStyle =
    badgeGrade === 'NORMAL'
      ? 'bg-[#EAF5EF] text-[#156D56]'
      : badgeGrade === 'CAUTION'
      ? 'bg-[#FFECCD] text-[#D98A0B]'
      : 'bg-[#FCEBE8] text-[#B8402C]';

  const detailedStage = evalStr || badgeLabel;

  let definition = '검진기관에서 측정한 세부 검진 항목이에요.';
  let warningMessage = '정기적인 검진과 생활습관 관리가 필요해요.';

  if (rawName.includes('감마지티피') || rawName.includes('GGT') || rawName.includes('GTP')) {
    definition = '간과 간에서 만든 소화액이 지나가는 길의 상태를 살펴볼 때 쓰는 효소예요.';
    warningMessage = '높은 수치가 이어지면 간·담도 상태를 확인해야 해요.';
  } else if (rawName.includes('AST')) {
    definition = '간이나 근육 등의 세포 상태를 살펴보는 효소의 검사값이에요.';
    warningMessage = '높은 수치가 이어지면 원인을 확인해야 해요.';
  } else if (rawName.includes('ALT')) {
    definition = '간세포 상태를 살펴볼 때 사용하는 효소의 검사값이에요.';
    warningMessage = '높은 수치가 이어지면 원인을 확인해야 해요.';
  } else if (rawName.includes('HDL')) {
    definition = '콜레스테롤을 간으로 회수하는 과정에 관여하는 HDL의 검사값이에요.';
    warningMessage = '낮은 수치가 이어지면 심혈관질환 위험이 높아질 수 있어요.';
  } else if (rawName.includes('LDL')) {
    definition = '혈액 속 LDL 콜레스테롤의 검사값이에요.';
    warningMessage = '높은 수치가 이어지면 심혈관질환 위험이 높아질 수 있어요.';
  } else if (rawName.includes('중성지방')) {
    definition = '에너지로 쓰거나 저장하는 지방의 혈액 속 양이에요.';
    warningMessage = '높은 수치가 이어지면 심혈관질환 위험이 높아질 수 있어요.';
  } else if (rawName.includes('BMI') || rawName.includes('체질량지수')) {
    definition = '키에 비해 몸무게가 얼마나 나가는지 보는 체격 지표예요.';
    if (evalStr.includes('저체중')) {
      warningMessage = '저체중 범위에요.';
    } else if (evalStr.includes('2단계') || evalStr.includes('3단계')) {
      warningMessage = '이 범위가 이어지면 비만 관련 질환 위험이 높아질 수 있어요.';
    } else {
      warningMessage = '과체중 범위에요.';
    }
  } else if (rawName.includes('허리둘레')) {
    definition = '배 주변 지방 축적을 간접적으로 살펴보는 허리둘레 측정값이에요.';
    warningMessage = '허리둘레가 높은 상태가 이어지면 대사질환 위험이 높아질 수 있어요.';
  } else if (rawName.includes('혈색소')) {
    definition = '피 속에서 산소를 운반하는 혈색소의 농도예요.';
    warningMessage = '낮은 수치가 이어지면 빈혈 관련 증상이 나타날 수 있어요.';
  } else if (rawName.includes('크레아티닌')) {
    definition = '근육에서 생겨 주로 콩팥으로 배출되는 노폐물의 혈액 속 농도예요.';
    warningMessage = '높은 수치가 이어지면 콩팥 기능을 확인해야 해요.';
  } else if (rawName.includes('사구체여과율') || rawName.includes('eGFR') || rawName.includes('GFR')) {
    definition = '콩팥이 혈액을 거르는 기능을 추정한 검사값이에요.';
    warningMessage = evalStr.includes('주의')
      ? '낮은 수치가 이어지면 콩팥 기능 저하 여부를 확인해야 해요.'
      : '콩팥의 여과 기능이 낮아진 범위에요.';
  } else if (rawName.includes('요단백')) {
    definition = '소변에서 단백질이 검출되는지 확인한 결과예요.';
    warningMessage = evalStr.includes('주의') || evalStr.includes('양성')
      ? '반복해서 검출되면 콩팥 손상 여부를 확인해야 해요.'
      : '소변에서 단백질이 검출됐어요.';
  }

  return {
    displayName,
    badgeLabel,
    badgeGrade,
    badgeStyle,
    definition,
    detailedStage,
    warningMessage,
  };
}

export function SummaryCardView({
  gender,
  data,
  loadingSummary = false,
  summaryError = null,
  onRetrySummary,
  summaryData = null,
  detailExpanded = true,
  onToggleDetail,
  loadingDetail = false,
  detailError = null,
  onRetryDetail,
  detailItems: propDetailItems = null,
  onLogout,
  onDeleteData,
  onDevResetUser,
  isDevMode = process.env.NODE_ENV !== 'production',
  onBack,
  onConfirm,
  onHamburgerClick,
  onActionGuideClick,
  onChatbotClick,
  onChatbotFloatingClick,
  badgeNotice,
  showNavControls = false,
  defaultExpandedCards,
}: SummaryCardViewProps) {
  // Drawer state for hamburger menu
  const [isDrawerOpen, setIsDrawerOpen] = useState(false);
  const [isResetModalOpen, setIsResetModalOpen] = useState(false);
  const [isScrolled, setIsScrolled] = useState(false);
  const [portalTarget, setPortalTarget] = useState<HTMLElement | null>(null);

  const showDevReset =
    isDevMode ||
    (typeof window !== 'undefined' &&
      (window.location.hostname === 'localhost' || window.location.hostname === '127.0.0.1'));

  useEffect(() => {
    const scrollContainer = document.getElementById('mockup-scroll-container');
    if (scrollContainer?.parentElement) {
      setPortalTarget(scrollContainer.parentElement);
    }

    const handleScroll = () => {
      const scrollEl = document.getElementById('mockup-scroll-container');
      if (scrollEl && scrollEl.scrollTop > 10) {
        setIsScrolled(true);
      } else {
        setIsScrolled(window.scrollY > 10);
      }
      updateSummaryBottomBg();
    };

    window.addEventListener('scroll', handleScroll, { passive: true });
    window.addEventListener('resize', updateSummaryBottomBg, { passive: true });
    if (scrollContainer) {
      scrollContainer.addEventListener('scroll', handleScroll, { passive: true });
    }
    handleScroll();

    return () => {
      window.removeEventListener('scroll', handleScroll);
      window.removeEventListener('resize', updateSummaryBottomBg);
      if (scrollContainer) {
        scrollContainer.removeEventListener('scroll', handleScroll);
      }
      document.body.style.removeProperty('--summary-bottom-bg');
    };
  }, [loadingSummary, summaryError]);

  // Accordion card states:
  // 기본 노출 화면은 3대 지표 카드 모두 스프레드 화살표가 펴지지 않은 접힘 상태
  const [expandedCards, setExpandedCards] = useState<Record<string, boolean>>(() => ({
    bp: false,
    glucose: false,
    cholesterol: false,
    ...defaultExpandedCards,
  }));

  const toggleCard = (key: string) => {
    // GA4: 펼칠 때만 기록 (접을 때는 기록하지 않음). 세부 항목 카드는 항목 이름 대신 detail_item으로만 보냄
    if (!expandedCards[key]) {
      const indicator: SummaryIndicator =
        key === 'bp' ? 'blood_pressure'
        : key === 'glucose' ? 'glucose'
        : key === 'cholesterol' ? 'cholesterol'
        : 'detail_item';
      trackCardExpand(indicator);
    }
    setExpandedCards((prev) => ({ ...prev, [key]: !prev[key] }));
  };

  // GA4: 챗봇 열기 버튼 클릭을 기록한 뒤 원래 동작 실행
  const openChatbotFrom = (entry: ChatbotEntryPoint, handler?: () => void) => () => {
    trackChatbotClick(entry);
    (handler || handleLandingChatbot)();
  };

  // GA4: 실제 요약카드가 표시된 상태에서만 화면 시작·섹션 도달·체류시간 측정
  useSummaryTracking(
    !loadingSummary &&
      !summaryError &&
      !!summaryData &&
      summaryData.checkupDate !== '최근 검진 기록 없음'
  );

  // Detail Items (S-03): 가상 데이터가 주입되지 않도록 props/data 기반으로만 결정
  const finalDetailItems = data?.detailItems ?? propDetailItems ?? [];

  // 세부 검진 항목: 값이 없는 항목은 화면에 노출하지 않으며, 이미지 판단에서도 제외
  const visibleDetailItems = (finalDetailItems || []).filter((item) => isValidDetailValue(item.value));

  // 아코디언 카드 펼침/접힘 및 세부항목 펼침, 데이터 상태 전환 시 하단 배경색 즉시 동기화
  useEffect(() => {
    // 로딩 중이거나 오류 상태, 데이터 부재 시 기본 배경색 유지 후 실행 제한
    if (loadingSummary || summaryError || (!summaryData && !data)) {
      if (typeof document !== 'undefined') {
        document.body.style.setProperty('--summary-bottom-bg', '#F2F4F6');
      }
      return;
    }

    updateSummaryBottomBg();
    const t1 = setTimeout(updateSummaryBottomBg, 50);
    const t2 = setTimeout(updateSummaryBottomBg, 150);
    const t3 = setTimeout(updateSummaryBottomBg, 300);
    return () => {
      clearTimeout(t1);
      clearTimeout(t2);
      clearTimeout(t3);
    };
  }, [loadingSummary, summaryError, summaryData, data, expandedCards, detailExpanded, visibleDetailItems?.length]);

  // 1. S-02-01: Loading State
  if (loadingSummary) {
    return (
      <div className="w-[402px] min-h-[700px] bg-[#F2F4F6] flex flex-col items-center justify-center p-6 text-center mx-auto font-sans">
        <div className="w-12 h-12 rounded-full border-4 border-[#156D56] border-t-transparent animate-spin mb-4" />
        <h2 className="text-base font-bold text-[#1A1A1A] mb-1">검진 결과 요약 불러오는 중</h2>
        <p className="text-xs text-[#5F6B66]">핵심 건강 지표와 판정을 분석하고 있어요.</p>
      </div>
    );
  }

  // 2. S-02-02: Summary Query Error State
  // 2. S-02-02: Summary Query Error State
  if (summaryError) {
    return (
      <div className="w-[402px] min-h-[700px] bg-[#F2F4F6] flex flex-col justify-center px-6 py-12 mx-auto font-sans">
        <div className="w-14 h-14 rounded-2xl bg-[#FCEBE8] text-[#B8402C] flex items-center justify-center mx-auto mb-5">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-bold text-center text-[#1A1A1A] mb-2">
          검진 결과 요약을 불러올 수 없어요
        </h2>
        <p className="text-xs text-[#5F6B66] text-center mb-6 leading-relaxed">
          {summaryError}
        </p>
        <div className="space-y-2">
          {onRetrySummary && (
            <button
              type="button"
              onClick={onRetrySummary}
              className="w-full h-12 rounded-xl bg-[#156D56] text-white font-bold text-sm shadow hover:bg-[#173B35] transition-colors"
            >
              다시 시도하기
            </button>
          )}
          {onBack && (
            <button
              type="button"
              onClick={onBack}
              className="w-full h-12 rounded-xl bg-white border border-[#D5DCD8] text-[#1A1A1A] font-bold text-sm shadow-sm hover:bg-[#F2F4F6] transition-colors"
            >
              처음으로 돌아가기
            </button>
          )}
        </div>
      </div>
    );
  }

  // S-02 Empty / Unauthenticated state when both summaryData and data are absent
  if (!summaryData && !data) {
    return (
      <div className="w-[402px] min-h-[700px] bg-[#F2F4F6] flex flex-col justify-center px-6 py-12 mx-auto font-sans">
        <div className="w-14 h-14 rounded-2xl bg-[#E8F0FE] text-[#156D56] flex items-center justify-center mx-auto mb-5">
          <AlertCircle className="w-8 h-8" />
        </div>
        <h2 className="text-lg font-bold text-center text-[#1A1A1A] mb-2">
          검진 결과 정보가 없습니다
        </h2>
        <p className="text-xs text-[#5F6B66] text-center mb-6 leading-relaxed">
          본인인증 후 건강검진 결과를 조회해 주세요.
        </p>
        <button
          type="button"
          onClick={onBack || (() => {
            const isUnified = typeof window !== 'undefined' && (window.location.port === '3000' || !window.location.port || window.location.port === '80' || window.location.port === '443');
            window.location.href = process.env.NEXT_PUBLIC_INTRO_URL || (isUnified ? '/' : 'http://localhost:5001');
          })}
          className="w-full h-12 rounded-xl bg-[#156D56] text-white font-bold text-sm shadow hover:bg-[#173B35] transition-colors"
        >
          본인인증 시작하기
        </button>
      </div>
    );
  }

  // Dynamic Data Extraction (가상 데이터 노출 방지: 중립적 기본값)
  const checkupDate = data?.checkupDate || summaryData?.checkupDate || '검진일 정보 없음';
  const orgName = data?.orgName || summaryData?.orgName || '검진기관';

  // Indicators from summaryData
  const indicators = summaryData?.indicators || [];
  const rawBp = indicators.find((i) => i.key === 'bp');
  const rawGlucose = indicators.find((i) => i.key === 'glucose');
  const rawChol = indicators.find((i) => i.key === 'cholesterol');

  // Hero titles & subtitles
  let defaultHeroHighlight = '건강검진';
  let defaultHeroRest = '결과를 확인하세요';
  let defaultSub1 = '정기적인 검진 관리를 통해 건강을 유지할 수 있어요.';
  let defaultSub2 = '핵심 건강 지표를 꼼꼼히 확인해보세요.';

  if (summaryData) {
    if (summaryData.noJudgeableIndicators) {
      defaultHeroHighlight = '판정 가능한';
      defaultHeroRest = '핵심 지표 없음';
      defaultSub1 = '검진 기록이 조회되었으나 판정할 핵심 지표가 없습니다.';
      defaultSub2 = '의료기관을 통해 재검진 또는 추가 결과를 확인해주세요.';
    } else if (summaryData.cautionCount === 0) {
      defaultHeroHighlight = '확인된 지표에';
      defaultHeroRest = '주의 항목이 없어요';
      defaultSub1 = '확인된 3대 핵심 지표가 모두 정상 범위에 머물고 있어요.';
      defaultSub2 = '지금의 건강한 생활습관을 계속 유지해보세요.';
    } else {
      const cautionNames = indicators.filter((i) => i.isCaution).map((i) => (i.key === 'glucose' ? '혈당' : i.name));
      if (cautionNames.length > 0) {
        defaultHeroHighlight = cautionNames.join(' · ');
        defaultHeroRest = '확인이 필요해요';
      }
    }
  }

  const heroTitleHighlight = data?.heroTitleHighlight || defaultHeroHighlight;
  const heroTitleRest = data?.heroTitleRest || defaultHeroRest;
  const heroSubtitle1 = data?.heroSubtitle1 || defaultSub1;
  const heroSubtitle2 = data?.heroSubtitle2 || defaultSub2;

  // Card 1: 혈압
  const bpName = data?.bpCard?.name || rawBp?.name || '혈압';
  const bpGradeLabel = data?.bpCard?.gradeLabel || rawBp?.gradeLabel || '정보 없음';
  const bpGrade = data?.bpCard?.grade || rawBp?.grade || 'MISSING';
  const bpRawValue = data?.bpCard?.value || (rawBp ? rawBp.valueDisplay.replace(/\s*mmHg$/, '') : '-');
  const bpRawUnit = data?.bpCard?.unit || rawBp?.unit || 'mmHg';
  const isBpMissing =
    bpGrade === 'MISSING' ||
    bpGradeLabel === '정보 없음' ||
    bpRawValue === '-' ||
    bpRawValue === '—' ||
    bpRawValue === '정보 없음' ||
    !bpRawValue;
  const bpValue = isBpMissing ? '—' : bpRawValue;
  const bpUnit = isBpMissing ? '' : bpRawUnit;
  const bpTrend = !isBpMissing && (data?.bpCard?.trendText || (rawBp?.comparison?.diffText ? `이전 대비 ${rawBp.comparison.diffText}` : ''));
  const bpDesc = data?.bpCard?.description || rawBp?.definition || '심장이 피를 보낼 때와 쉴 때 혈관이 받는 압력이에요.';
  const bpWarningDisplay = !isBpMissing && (data?.bpCard?.warningDisplay ?? rawBp?.warningDisplay ?? false);
  const bpWarningMessage = data?.bpCard?.warningMessage || data?.bpCard?.bulletNote || rawBp?.warningMessage || rawBp?.bulletNote || '';
  const bpDetailedStage = isBpMissing ? '정보 없음' : (data?.bpCard?.detailedStage || rawBp?.detailedStage || '정보 없음');
  const bpComparison = isBpMissing ? undefined : rawBp?.comparison;
  const bpScaleData = rawBp?.bpScaleData || {
    systolic: null,
    diastolic: null,
    systolicPercent: 50,
    diastolicPercent: 50,
  };
  const bpChatbotText = data?.bpCard?.chatbotButtonText || 'AI 루루와 상담하기';
  const isBpHospitalEligible = !isBpMissing && (
    rawBp?.ruleId === 'T03-01' ||
    rawBp?.ruleId === 'T03-02' ||
    data?.bpCard?.ruleId === 'T03-01' ||
    data?.bpCard?.ruleId === 'T03-02' ||
    (() => {
      const s = bpScaleData.systolic;
      const d = bpScaleData.diastolic;
      return (s != null && s >= 140) || (d != null && d >= 90);
    })()
  );
  const bpHospitalTitle = !isBpMissing ? (data?.bpCard?.hospitalTitle || (isBpHospitalEligible ? '병원 상담을 권장해요' : undefined)) : undefined;
  const bpHospitalDesc = !isBpMissing ? (data?.bpCard?.hospitalDescription || (isBpHospitalEligible ? '정확한 판단은 의료진과 함께 확인하세요. 검진 후 첫 진료비는 면제될 수 있어요.' : undefined)) : undefined;

  // Card 2: 혈당
  const glucoseName = data?.glucoseCard?.name || rawGlucose?.name || '혈당';
  const glucoseGradeLabel = data?.glucoseCard?.gradeLabel || rawGlucose?.gradeLabel || '정보 없음';
  const glucoseGrade = data?.glucoseCard?.grade || rawGlucose?.grade || 'MISSING';
  const glucoseRawValue = data?.glucoseCard?.value || (rawGlucose ? rawGlucose.valueDisplay.replace(/\s*mg\/dL$/, '') : '-');
  const glucoseRawUnit = data?.glucoseCard?.unit || rawGlucose?.unit || 'mg/dL';
  const isGlucoseMissing =
    glucoseGrade === 'MISSING' ||
    glucoseGradeLabel === '정보 없음' ||
    glucoseRawValue === '-' ||
    glucoseRawValue === '—' ||
    glucoseRawValue === '정보 없음' ||
    !glucoseRawValue;
  const glucoseValue = isGlucoseMissing ? '—' : glucoseRawValue;
  const glucoseUnit = isGlucoseMissing ? '' : glucoseRawUnit;
  const glucoseTrend = !isGlucoseMissing && (data?.glucoseCard?.trendText || (rawGlucose?.comparison?.diffText ? `이전 대비 ${rawGlucose.comparison.diffText}` : ''));
  const glucoseDesc = data?.glucoseCard?.description || rawGlucose?.definition || '공복 상태에서 측정한 혈액 속 포도당의 양이에요.';
  const glucoseWarningDisplay = !isGlucoseMissing && (data?.glucoseCard?.warningDisplay ?? rawGlucose?.warningDisplay ?? false);
  const glucoseWarningMessage = data?.glucoseCard?.warningMessage || data?.glucoseCard?.bulletNote || rawGlucose?.warningMessage || rawGlucose?.bulletNote || '';
  const glucoseDetailedStage = isGlucoseMissing ? '정보 없음' : (data?.glucoseCard?.detailedStage || rawGlucose?.detailedStage || '정보 없음');
  const glucoseComparison = isGlucoseMissing ? undefined : rawGlucose?.comparison;
  const glucoseMarkerPos = data?.glucoseCard?.markerPositionPercent != null
    ? `${data.glucoseCard.markerPositionPercent}%`
    : `${rawGlucose?.rangeBar?.markerPercent ?? 50}%`;
  const glucoseChatbotText = data?.glucoseCard?.chatbotButtonText || 'AI 루루와 상담하기';
  const isGlucoseHospitalEligible = !isGlucoseMissing && (
    rawGlucose?.ruleId === 'T07-01' ||
    data?.glucoseCard?.ruleId === 'T07-01' ||
    (() => {
      const val = parseFloat(glucoseRawValue);
      return !isNaN(val) && val >= 126;
    })()
  );
  const glucoseHospitalTitle = !isGlucoseMissing ? (data?.glucoseCard?.hospitalTitle || (isGlucoseHospitalEligible ? '병원 상담을 권장해요' : undefined)) : undefined;
  const glucoseHospitalDesc = !isGlucoseMissing ? (data?.glucoseCard?.hospitalDescription || (isGlucoseHospitalEligible ? '정확한 판단은 의료진과 함께 확인하세요. 검진 후 첫 진료비는 면제될 수 있어요.' : undefined)) : undefined;

  // Card 3: 총콜레스테롤
  const cholName = data?.cholesterolCard?.name || rawChol?.name || '총콜레스테롤';
  const cholGradeLabel = data?.cholesterolCard?.gradeLabel || rawChol?.gradeLabel || '정보 없음';
  const cholGrade = data?.cholesterolCard?.grade || rawChol?.grade || 'MISSING';
  const cholRawValue = data?.cholesterolCard?.value || (rawChol ? rawChol.valueDisplay.replace(/\s*mg\/dL$/, '') : '-');
  const cholRawUnit = data?.cholesterolCard?.unit || rawChol?.unit || 'mg/dL';
  const isCholMissing =
    cholGrade === 'MISSING' ||
    cholGradeLabel === '정보 없음' ||
    cholRawValue === '-' ||
    cholRawValue === '—' ||
    cholRawValue === '정보 없음' ||
    !cholRawValue;
  const cholValue = isCholMissing ? '—' : cholRawValue;
  const cholUnit = isCholMissing ? '' : cholRawUnit;
  const cholTrend = !isCholMissing && (data?.cholesterolCard?.trendText || (rawChol?.comparison?.diffText ? `이전 대비 ${rawChol.comparison.diffText}` : ''));
  const cholDesc = data?.cholesterolCard?.description || rawChol?.definition || '혈액 속 여러 종류의 콜레스테롤을 합친 검사값이에요.';
  const cholWarningDisplay = !isCholMissing && (data?.cholesterolCard?.warningDisplay ?? rawChol?.warningDisplay ?? false);
  const cholWarningMessage = data?.cholesterolCard?.warningMessage || data?.cholesterolCard?.bulletNote || rawChol?.warningMessage || rawChol?.bulletNote || '';
  const cholDetailedStage = isCholMissing ? '정보 없음' : (data?.cholesterolCard?.detailedStage || rawChol?.detailedStage || '정보 없음');
  const cholComparison = isCholMissing ? undefined : rawChol?.comparison;
  const cholMarkerPos = data?.cholesterolCard?.markerPositionPercent != null
    ? `${data.cholesterolCard.markerPositionPercent}%`
    : `${rawChol?.rangeBar?.markerPercent ?? 50}%`;
  const cholChatbotText = data?.cholesterolCard?.chatbotButtonText || 'AI 루루와 상담하기';
  const cholHospitalTitle = !isCholMissing ? (data?.cholesterolCard?.hospitalTitle || (cholGrade === 'DANGER' ? '병원 상담을 권장해요' : undefined)) : undefined;
  const cholHospitalDesc = !isCholMissing ? (data?.cholesterolCard?.hospitalDescription || (cholGrade === 'DANGER' ? '높은 수치가 이어지면 심혈관질환 위험이 높아질 수 있어요. 생활습관 교정과 의료진 상담을 권장합니다.' : undefined)) : undefined;

  // 상단 건강요약 카드 이미지 선택 로직 (표 기준 규칙)
  const selectedHero: HeroImageSelectionResult = selectSummaryHeroImage({
    indicators: [
      {
        key: 'bp',
        grade: bpGrade,
        gradeLabel: bpGradeLabel,
        valueDisplay: bpValue,
      },
      {
        key: 'glucose',
        grade: glucoseGrade,
        gradeLabel: glucoseGradeLabel,
        valueDisplay: glucoseValue,
      },
      {
        key: 'cholesterol',
        grade: cholGrade,
        gradeLabel: cholGradeLabel,
        valueDisplay: cholValue,
      },
    ],
    detailItems: visibleDetailItems,
  });

  const heroImageSrc = data?.heroImageSrc || selectedHero.path;
  const heroImageAlt = selectedHero.alt;

  // 2-1: 세부 검진 항목 비정상 시 상단 타이틀 연동
  const displayHeroTitleHighlight =
    selectedHero.ruleMatched === '2-1'
      ? '세부 검진 항목에'
      : heroTitleHighlight;

  const displayHeroTitleRest =
    selectedHero.ruleMatched === '2-1'
      ? '확인이 필요해요'
      : heroTitleRest;

  // =========================================================================
  // 검진결과별 항목 노출 정책 (CASE A / CASE B 판정 및 항목 재배치)
  // [CASE A] 혈압 정상 AND 혈당 정상 AND 총콜레스테롤 정상 AND 세부 비정상 >= 1
  // [CASE B] 혈압 정상 AND 혈당 정상 AND 총콜레스테롤 결측 AND 세부 비정상 >= 1
  // =========================================================================
  const isBpNormal = bpGrade === 'NORMAL' && !isBpMissing;
  const isGlucoseNormal = glucoseGrade === 'NORMAL' && !isGlucoseMissing;
  const isCholNormal = cholGrade === 'NORMAL' && !isCholMissing;
  const isCholMissingOrEmpty = isCholMissing || (cholGrade as string) === 'MISSING' || cholGradeLabel === '정보 없음';

  const abnormalDetailItems = visibleDetailItems.filter(isDetailItemAbnormal);
  const hasAbnormalDetails = abnormalDetailItems.length > 0;

  const isCaseA = isBpNormal && isGlucoseNormal && isCholNormal && hasAbnormalDetails;
  const isCaseB = isBpNormal && isGlucoseNormal && isCholMissingOrEmpty && hasAbnormalDetails;
  const isRelocationActive = isCaseA || isCaseB;

  // S-03 Detailed Examination display list (재배치 적용 시 상단 이동 항목 제외 및 정상 핵심지표 추가)
  const displayDetailItems: DetailItem[] = (() => {
    if (!isRelocationActive) {
      return visibleDetailItems;
    }

    const remainingItems = visibleDetailItems.filter((item) => !isDetailItemAbnormal(item));
    const prependedItems: DetailItem[] = [
      {
        category: '혈압',
        name: '혈압',
        value: bpValue,
        unit: 'mmHg',
        evaluation: '정상',
        isNormal: true,
      },
      {
        category: '혈당',
        name: '혈당',
        value: glucoseValue,
        unit: 'mg/dL',
        evaluation: '정상',
        isNormal: true,
      },
    ];

    if (isCaseA) {
      prependedItems.push({
        category: '지질',
        name: '총콜레스테롤',
        value: cholValue,
        unit: 'mg/dL',
        evaluation: '정상',
        isNormal: true,
      });
    }

    return [...prependedItems, ...remainingItems];
  })();

  // Helper for badge colors
  const getBadgeStyle = (grade: string) => {
    switch (grade) {
      case 'DANGER':
        return 'bg-[#FCEBE8] text-[#B8402C]';
      case 'CAUTION':
        return 'bg-[#FFECCD] text-[#D98A0B]';
      case 'NORMAL':
        return 'bg-[#EAF5EF] text-[#156D56]';
      case 'MISSING':
      case 'WITHHELD':
      default:
        return 'bg-gray-100 text-[#8C9691]';
    }
  };

  return (
    <div id="summary_card_view" className="w-full max-w-[402px] min-h-screen bg-white text-[#1A1A1A] mx-auto flex flex-col relative shadow-xl overflow-x-clip font-sans select-none">
      {/* Dev Mode Banner if provided */}
      {badgeNotice && (
        <div className="bg-[#173B35] text-white text-[11px] font-medium py-1 px-3 text-center z-50">
          {badgeNotice}
        </div>
      )}

      {/* Keep the safe area inside the opaque header and reserve its full height. */}
      <div aria-hidden="true" className="shrink-0 bg-[#EAF5EF]" style={{ height: 'calc(48px + max(env(safe-area-inset-top, 0px), 12px))' }} />
      {(() => {
        const topNavJsx = (
          <header
            id="top_navigation_bar"
            className={`top_navigation_bar fixed top-0 inset-x-0 mx-auto z-30 w-full max-w-[402px] transition-colors duration-200 ${
              isScrolled
                ? 'bg-white shadow-[0_2px_8px_rgba(0,0,0,0.06)]'
                : 'bg-[#EAF5EF]'
            }`}
            style={{
              paddingTop: 'max(env(safe-area-inset-top, 0px), 12px)',
              ...(portalTarget
                ? {
                    position: 'absolute',
                    top: 0,
                    left: 0,
                    right: 0,
                    width: '100%',
                    maxWidth: '100%',
                    paddingTop: '44px',
                  }
                : {}),
            }}
          >
            <div className="relative h-[48px] flex items-center justify-between px-4 pb-1">
              {/* S-02-03 Circular Hamburger Button */}
              <button
                type="button"
                onClick={() => {
                  if (onHamburgerClick) {
                    onHamburgerClick();
                  }
                  setIsDrawerOpen(true);
                }}
                aria-label="메뉴 열기"
                className="w-[44px] h-[44px] rounded-full bg-white shadow-[0_8px_40px_rgba(0,0,0,0.12)] flex items-center justify-center transition-all hover:bg-white active:scale-95 focus:outline-none z-10 cursor-pointer"
              >
                <svg width="44" height="44" viewBox="0 0 44 44" fill="none" xmlns="http://www.w3.org/2000/svg">
                  <path d="M15 17H28" stroke="#1A1A1A" strokeWidth="2" strokeLinecap="round" />
                  <path d="M15 22H28" stroke="#1A1A1A" strokeWidth="2" strokeLinecap="round" />
                  <path d="M15 27H28" stroke="#1A1A1A" strokeWidth="2" strokeLinecap="round" />
                </svg>
              </button>

              {/* S-02-03 Centered Title: 건강요약 */}
              <div className="absolute inset-0 flex items-center justify-center pointer-events-none">
                <h1 className="text-[17px] font-bold text-[#1A1A1A] tracking-tight">건강요약</h1>
              </div>

              {/* Invisible Spacer to keep center alignment balanced */}
              <div className="w-[44px] h-[44px] pointer-events-none" aria-hidden="true" />
            </div>
          </header>
        );
        return portalTarget ? createPortal(topNavJsx, portalTarget) : topNavJsx;
      })()}

      {/* 2. Hero Health Summary Card (health_summary_card) */}
      <section
        id="health_summary_card"
        className="health_summary_card relative w-full max-w-[402px] min-h-[580px] bg-[#EAF5EF] overflow-hidden flex flex-col pb-6"
      >
        {/* Soft Linear Gradient overlay (from S-02-03.svg: opacity 0.7 at bottom) */}
        <div
          className="absolute inset-x-0 bottom-0 top-[82px] pointer-events-none"
          style={{
            background: 'linear-gradient(180deg, rgba(255, 255, 255, 0) 0%, rgba(46, 158, 107, 0.7) 100%)',
          }}
        />

        {/* Hero Graphic (Character Image) - 상단메뉴바와 텍스트영역의 중간 지점에 위치 */}
        <div className="relative z-10 flex-1 flex items-center justify-center min-h-[221px] py-2">
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={heroImageSrc}
            width={240}
            height={221}
            alt={heroImageAlt}
            className="max-h-[235px] max-w-[280px] w-auto h-auto object-contain select-none pointer-events-none drop-shadow-sm"
          />
        </div>

        {/* Hero Titles, Subtitles, Date & Scroll Guide */}
        <div className="relative z-10 text-center px-6">
          {/* Main Title: CASE A/B 재배치 활성 시 한 줄 '확인이 필요한 항목이 있어요' (#173B35 단일 색상), 그 외 기존 2줄 유지 */}
          {isRelocationActive ? (
            <h2 className="text-[24px] font-bold leading-[1.3] tracking-tight text-[#173B35]">
              확인이 필요한 항목이 있어요
            </h2>
          ) : (
            <h2 className="text-[24px] font-bold leading-[1.3] tracking-tight">
              <span className="text-[#2E9E6B] block">{displayHeroTitleHighlight}</span>
              <span className="text-[#173B35] block">{displayHeroTitleRest}</span>
            </h2>
          )}

          {/* Date & Clinic */}
          <p className="text-[13px] text-[#8C9691] mt-2.5 font-normal tracking-wide">
            {checkupDate} 검진 · {orgName}
          </p>

          {/* Scroll Down Hint ("스크롤하세요" with white ChevronDown) */}
          <div className="mt-5 flex flex-col items-center justify-center text-white text-[12px] font-semibold animate-pulse">
            <span className="mb-1 tracking-tight">스크롤하세요</span>
            <span className="sr-only">스크롤하여 확인</span>
            <svg width="18" height="11" viewBox="0 0 18 11" fill="none">
              <path d="M1 1L9 9L17 1" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
            </svg>
          </div>
        </div>
      </section>

      {/* 3. Main Content Area: Key Health Metrics (key_health_metrics) */}
      <section id="key_health_metrics" className="key_health_metrics bg-[#F2F4F6] pb-10 scroll-mt-16">
        {/* Section Heading: "핵심 주요 지표" (SVG 기준 중앙 정렬, Pretendard Bold 24px, #173B35) */}
        <div className="text-center pt-16 pb-6 px-7">
          <h3 className="text-[24px] font-bold text-[#173B35] tracking-tight">핵심 주요 지표</h3>
        </div>

        {isRelocationActive ? (
          /* CASE A / CASE B: 비정상 세부 검진 항목들을 상단 핵심 주요 지표 카드로 노출 */
          abnormalDetailItems.map((item, idx) => {
            const cardKey = `detail_${idx}_${item.name}`;
            const isExpanded = !!expandedCards[cardKey];
            const meta = getDetailItemCardMeta(item);
            const graphData = getDetailItemGraphData(item, gender);

            return (
              <article
                key={cardKey}
                id={`card_relocated_detail_${idx}`}
                className="w-full max-w-[346px] mx-auto mb-2 bg-white rounded-[15px] border-[0.5px] border-[#D7D7D7] px-[25.5px] py-5 shadow-[1px_3px_10px_rgba(200,199,199,0.25)] transition-all"
              >
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2 min-w-0 flex-1 mr-2">
                    <span className="text-[18px] font-bold text-[#173B35] break-words">{meta.displayName}</span>
                    <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold shrink-0 whitespace-nowrap ${meta.badgeStyle}`}>
                      {meta.badgeLabel}
                    </span>
                  </div>

                  <div className="flex items-center gap-2 shrink-0">
                    <div className="flex items-baseline gap-1">
                      <span className="text-[18px] font-bold text-[#173B35] tabular-nums tracking-tight">
                        {item.value}
                      </span>
                      {item.unit && <span className="text-[13px] text-[#8C9691] font-normal">{item.unit}</span>}
                    </div>
                    <button
                      type="button"
                      onClick={() => toggleCard(cardKey)}
                      className="text-[#8C9691] p-0.5 hover:text-[#173B35] transition-colors cursor-pointer"
                      aria-label={`${meta.displayName} 카드 ${isExpanded ? '접기' : '펼치기'}`}
                    >
                      {isExpanded ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
                    </button>
                  </div>
                </div>

                {/* Definition Description (G열) */}
                <p className="mt-1 text-[13px] text-[#5F6B66] leading-relaxed">
                  {meta.definition}
                </p>

                {/* Warning Badge & Message */}
                {meta.warningMessage && (
                  <div className={`mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1 rounded-full ${
                    meta.badgeGrade === 'CAUTION'
                      ? 'bg-[#FCF1DF] text-[#D98A0B]'
                      : 'bg-[#FCEBE8] text-[#B8402C]'
                  }`}>
                    <span className={`w-3.5 h-3.5 rounded-full text-white flex items-center justify-center text-[10px] font-bold leading-none ${
                      meta.badgeGrade === 'CAUTION'
                        ? 'bg-[#D98A0B]'
                        : 'bg-[#B8402C]'
                    }`}>
                      !
                    </span>
                    <span>{meta.warningMessage}</span>
                  </div>
                )}

                {/* Expanded State (스프레드 클릭 시 상세 표시) */}
                {isExpanded && (
                  <div className="mt-5 pt-2 border-t border-gray-100">
                    {graphData ? (
                      /* 12개 세부 검진 항목 상세 게이지 그래프 */
                      <div>
                        <div className="relative pt-6 pb-2">
                          {/* Tooltip bubble & pointer */}
                          <div
                            className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
                            style={{ left: `${Math.min(Math.max(graphData.markerPos, 12), 88)}%` }}
                          >
                            <div className="bg-[#173B35] text-white text-[11px] font-bold px-[6px] py-[2px] rounded-full shadow-xs whitespace-nowrap text-center">
                              지금 {graphData.markerLabel}
                            </div>
                            <svg width="6" height="3" viewBox="0 0 6 3" fill="none" className="-mt-px">
                              <path d="M0 0L3 3L6 0" fill="#173B35" />
                            </svg>
                          </div>

                          {/* 8px Bar Track with 14px centered Circle Marker */}
                          <div className="relative h-2 w-full flex items-center">
                            <div className="w-full h-2 rounded-full flex gap-1.5 overflow-hidden">
                              {graphData.segments.map((seg, sIdx) => (
                                <div
                                  key={sIdx}
                                  className={`h-2 rounded-full ${seg.color}`}
                                  style={{ width: `${seg.percent}%` }}
                                  title={seg.title}
                                />
                              ))}
                            </div>

                            <div
                              className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none z-10"
                              style={{ left: `${graphData.markerPos}%` }}
                            >
                              <div className="w-[14px] h-[14px] rounded-full bg-white border-[2.5px] border-[#173B35] shadow-xs" />
                            </div>
                          </div>
                        </div>

                        {/* Cutoff numbers at bar boundaries */}
                        {graphData.cutoffs && graphData.cutoffs.length > 0 && (
                          <div className="relative w-full h-4 mt-1 text-[11px] font-medium text-[#8C9691] tabular-nums">
                            {graphData.cutoffs.map((cutoff, cIdx) => (
                              <span
                                key={cIdx}
                                className="absolute -translate-x-1/2"
                                style={{ left: `${cutoff.positionPercent}%` }}
                              >
                                {cutoff.label}
                              </span>
                            ))}
                          </div>
                        )}

                        {/* Labels below bar */}
                        <div className="flex justify-between text-[11px] font-medium text-[#5F6B66] mt-0.5 px-3">
                          {graphData.labels.map((lbl, lIdx) => (
                            <span key={lIdx}>{lbl}</span>
                          ))}
                        </div>
                      </div>
                    ) : (
                      /* 예외/Fallback: 그래프 계산 불가 시 기존 텍스트 행 표시 */
                      <div className="flex items-center justify-between py-2 mb-2">
                        <span className="text-[12px] font-medium text-[#5F6B66]">상세 판정 단계</span>
                        <span className={`text-[12px] font-bold px-2.5 py-0.5 rounded-full ${meta.badgeStyle}`}>
                          {meta.detailedStage}
                        </span>
                      </div>
                    )}

                    {/* AI 루루와 상담하기 Button */}
                    <button
                      type="button"
                      onClick={openChatbotFrom('card_detail', onChatbotClick)}
                      className="w-full max-w-[294px] h-[54px] rounded-[15px] mt-4 mx-auto text-white font-bold text-[15px] flex items-center justify-between px-5 shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
                      style={{
                        background: 'linear-gradient(90deg, #9D7EF1 0%, #33C097 100%)',
                      }}
                    >
                      <span>AI 루루와 상담하기</span>
                      <svg width="8" height="14" viewBox="0 0 8 14" fill="none">
                        <path d="M1 1L7 7L1 13" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                      </svg>
                    </button>
                  </div>
                )}
              </article>
            );
          })
        ) : (
          <>
        {/* Card 1: 혈압 */}
        <article id="card_blood_pressure" className="w-full max-w-[346px] mx-auto mb-2 bg-white rounded-[15px] border-[0.5px] border-[#D7D7D7] px-[25.5px] py-5 shadow-[1px_3px_10px_rgba(200,199,199,0.25)] transition-all">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[18px] font-bold text-[#173B35]">{bpName}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getBadgeStyle(bpGrade)}`}>
                {bpGradeLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-baseline gap-1">
                <span className="text-[18px] font-bold text-[#173B35] tabular-nums tracking-tight">
                  {bpValue}
                </span>
                {bpUnit && <span className="text-[13px] text-[#8C9691] font-normal">{bpUnit}</span>}
              </div>
              <button
                type="button"
                onClick={() => toggleCard('bp')}
                className="text-[#8C9691] p-0.5 hover:text-[#173B35] transition-colors cursor-pointer"
                aria-label={`혈압 카드 ${expandedCards['bp'] ? '접기' : '펼치기'}`}
              >
                {expandedCards['bp'] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Trend line (if comparison or trend exists and not missing) */}
          {!isBpMissing && bpTrend && (
            <div className={`mt-1 flex items-center gap-1 text-[13px] font-medium ${bpGrade === 'NORMAL' ? 'text-[#2E9E6B]' : bpGrade === 'CAUTION' && bpGradeLabel === '경계' ? 'text-[#D98A0B]' : 'text-[#B8402C]'}`}>
              <span>{bpComparison?.diffDirection === 'down' ? '▼' : '▲'}</span>
              <span>{bpTrend}</span>
            </div>
          )}

          {/* Definition Description (G열) */}
          <p className="mt-1 text-[13px] text-[#5F6B66] leading-relaxed">
            {bpDesc}
          </p>

          {/* Warning Badge & Message (J열 노출함 시 K열 문구 표시, only when not missing) */}
          {!isBpMissing && bpWarningDisplay && bpWarningMessage && (
            <div className={`mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1 rounded-full ${
              bpGrade === 'NORMAL'
                ? 'bg-[#EAF7EE] text-[#2E9E6B]'
                : bpGradeLabel === '경계'
                ? 'bg-[#FCF1DF] text-[#D98A0B]'
                : 'bg-[#FCEBE8] text-[#B8402C]'
            }`}>
              <span className={`w-3.5 h-3.5 rounded-full text-white flex items-center justify-center text-[10px] font-bold leading-none ${
                bpGrade === 'NORMAL'
                  ? 'bg-[#2E9E6B]'
                  : bpGradeLabel === '경계'
                  ? 'bg-[#D98A0B]'
                  : 'bg-[#B8402C]'
              }`}>
                {bpGrade === 'NORMAL' ? '✓' : '!'}
              </span>
              <span>{bpWarningMessage}</span>
            </div>
          )}

          {/* Expanded State (스프레드 클릭 시 상세 표시) */}
          {expandedCards['bp'] && (
            <div className="mt-5 pt-2 border-t border-gray-100">
              {/* Detailed Stage (I열, only when not missing) */}
              {!isBpMissing && (
                <div className="flex items-center justify-between py-2 mb-2">
                  <span className="text-[12px] font-medium text-[#5F6B66]">상세 판정 단계</span>
                  <span className={`text-[12px] font-bold px-2.5 py-0.5 rounded-full ${getBadgeStyle(bpGrade)}`}>
                    {bpDetailedStage}
                  </span>
                </div>
              )}

              {/* BP Dual Sub-indicator Scale (수축기 & 이완기 분리 축, only when not missing) */}
              {!isBpMissing && (
                <div className="space-y-4 pt-2 pb-2">
                  {/* Systolic (수축기) */}
                  <div>
                    <div className="flex justify-between items-center text-[12px] mb-4">
                      <span className="font-bold text-[#173B35]">수축기 혈압</span>
                      <span className="text-[11px] font-medium text-[#8C9691]">기준: 120 / 140 mmHg</span>
                    </div>

                    <div className="relative pt-6 pb-2">
                      <div
                        className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
                        style={{ left: `${Math.min(Math.max(bpScaleData.systolicPercent, 12), 88)}%` }}
                      >
                        <div className="bg-[#173B35] text-white text-[11px] font-bold px-[6px] py-[2px] rounded-full shadow-xs whitespace-nowrap text-center">
                          수축기 {bpScaleData.systolic ?? '-'}
                        </div>
                        <svg width="6" height="3" viewBox="0 0 6 3" fill="none" className="-mt-px">
                          <path d="M0 0L3 3L6 0" fill="#173B35" />
                        </svg>
                      </div>

                      <div className="relative h-2 w-full flex items-center">
                        <div className="w-full h-2 rounded-full flex gap-1.5 overflow-hidden">
                          <div className="w-[38%] h-2 rounded-full bg-[#2E9E6B]" title="정상 (<120)" />
                          <div className="w-[30%] h-2 rounded-full bg-[#D98A0B]" title="경계 (120~139)" />
                          <div className="w-[32%] h-2 rounded-full bg-[#E0533D]" title="주의 (>=140)" />
                        </div>
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none z-10"
                          style={{ left: `${bpScaleData.systolicPercent}%` }}
                        >
                          <div className="w-[14px] h-[14px] rounded-full bg-white border-[2.5px] border-[#173B35] shadow-xs" />
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-between text-[11px] font-medium text-[#8C9691] mt-1 px-12 tabular-nums">
                      <span>120</span>
                      <span>140</span>
                    </div>
                    <div className="flex justify-between text-[11px] font-medium text-[#5F6B66] mt-0.5 px-3">
                      <span>정상</span>
                      <span>경계</span>
                      <span>주의</span>
                    </div>
                  </div>

                  {/* Diastolic (이완기) */}
                  <div className="pt-2">
                    <div className="flex justify-between items-center text-[12px] mb-4">
                      <span className="font-bold text-[#173B35]">이완기 혈압</span>
                      <span className="text-[11px] font-medium text-[#8C9691]">기준: 80 / 90 mmHg</span>
                    </div>

                    <div className="relative pt-6 pb-2">
                      <div
                        className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
                        style={{ left: `${Math.min(Math.max(bpScaleData.diastolicPercent, 12), 88)}%` }}
                      >
                        <div className="bg-[#173B35] text-white text-[11px] font-bold px-[6px] py-[2px] rounded-full shadow-xs whitespace-nowrap text-center">
                          이완기 {bpScaleData.diastolic ?? '-'}
                        </div>
                        <svg width="6" height="3" viewBox="0 0 6 3" fill="none" className="-mt-px">
                          <path d="M0 0L3 3L6 0" fill="#173B35" />
                        </svg>
                      </div>

                      <div className="relative h-2 w-full flex items-center">
                        <div className="w-full h-2 rounded-full flex gap-1.5 overflow-hidden">
                          <div className="w-[38%] h-2 rounded-full bg-[#2E9E6B]" title="정상 (<80)" />
                          <div className="w-[30%] h-2 rounded-full bg-[#D98A0B]" title="경계 (80~89)" />
                          <div className="w-[32%] h-2 rounded-full bg-[#E0533D]" title="주의 (>=90)" />
                        </div>
                        <div
                          className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none z-10"
                          style={{ left: `${bpScaleData.diastolicPercent}%` }}
                        >
                          <div className="w-[14px] h-[14px] rounded-full bg-white border-[2.5px] border-[#173B35] shadow-xs" />
                        </div>
                      </div>
                    </div>

                    <div className="flex justify-between text-[11px] font-medium text-[#8C9691] mt-1 px-12 tabular-nums">
                      <span>80</span>
                      <span>90</span>
                    </div>
                    <div className="flex justify-between text-[11px] font-medium text-[#5F6B66] mt-0.5 px-3">
                      <span>정상</span>
                      <span>경계</span>
                      <span>주의</span>
                    </div>
                  </div>
                </div>
              )}

              {/* Legend: only when not missing and hasPrevious with previousDate */}
              {!isBpMissing && bpComparison?.hasPrevious && bpComparison.previousDate && (
                <div className="flex items-center justify-center gap-4 text-[12px] text-[#8C9691] mt-3 pb-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#173B35]" />
                    <span className="font-bold text-[#173B35]">지금</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-white border border-[#8C9691]" />
                    <span>이전 검진 ({bpComparison.previousDate})</span>
                  </span>
                </div>
              )}

              {/* Previous Checkup Comparison Box */}
              {!isBpMissing && bpComparison?.hasPrevious && bpComparison.previousDate && (
                <div className="mt-3.5 bg-[#F8FAF9] rounded-[12px] p-3 border border-[#E5EAE7] flex items-center justify-between text-[12px]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#173B35]">이전 검진 비교</span>
                    <span className="text-[#8C9691] text-[11px]">({bpComparison.previousDate})</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className={`font-bold ${bpComparison.isImprovement ? 'text-[#2E9E6B]' : bpComparison.diffDirection === 'same' ? 'text-[#5F6B66]' : 'text-[#D98A0B]'}`}>
                      {bpComparison.diffText}
                    </span>
                    {bpComparison.diffDirection === 'up' && <span className="text-[#D98A0B]">▲</span>}
                    {bpComparison.diffDirection === 'down' && <span className={bpComparison.isImprovement ? 'text-[#2E9E6B]' : 'text-[#D98A0B]'}>▼</span>}
                  </div>
                </div>
              )}

              {/* AI 루루와 상담하기 Button */}
              <button
                type="button"
                onClick={openChatbotFrom('card_bp', onChatbotClick)}
                className="w-full max-w-[294px] h-[54px] rounded-[15px] mt-4 mx-auto text-white font-bold text-[15px] flex items-center justify-between px-5 shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
                style={{
                  background: 'linear-gradient(90deg, #9D7EF1 0%, #33C097 100%)',
                }}
              >
                <span>{bpChatbotText}</span>
                <svg width="8" height="14" viewBox="0 0 8 14" fill="none">
                  <path d="M1 1L7 7L1 13" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>

              {/* Hospital Guidance Box - Frame 23.svg (고혈압 의심 T03-01, T03-02: 수축기 >= 140 또는 이완기 >= 90) */}
              {isBpHospitalEligible ? (
                <div className="w-full max-w-[294px] mx-auto mt-3">
                  <img
                    src="/images/summary/hospital-consultation.svg"
                    alt="병원 상담을 권장해요. 정확한 판단은 의료진과 함께 확인하세요. 검진 후 첫 진료비는 면제될 수 있어요. 실제 면제 여부는 병원 확인이 필요해요."
                    width={294}
                    height={131}
                    className="w-full h-auto rounded-[15px] block select-none"
                  />
                </div>
              ) : (
                !isBpMissing && bpHospitalTitle && bpHospitalDesc && (
                  <div className="w-full max-w-[294px] mx-auto mt-3 bg-[#FCEBE8] rounded-[15px] p-4 border border-[#E0533D]/10">
                    <h4 className="text-[14px] font-bold text-[#E0533D] mb-1.5">{bpHospitalTitle}</h4>
                    <p className="text-[13px] text-[#5F6B66] leading-relaxed">
                      {bpHospitalDesc}
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </article>

        {/* Card 2: 혈당 */}
        <article id="card_blood_glucose" className="w-full max-w-[346px] mx-auto mb-2 bg-white rounded-[15px] border-[0.5px] border-[#D7D7D7] px-[25.5px] py-5 shadow-[1px_3px_10px_rgba(200,199,199,0.25)] transition-all">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[18px] font-bold text-[#173B35]">{glucoseName}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getBadgeStyle(glucoseGrade)}`}>
                {glucoseGradeLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-baseline gap-1">
                <span className="text-[18px] font-bold text-[#173B35] tabular-nums tracking-tight">
                  {glucoseValue}
                </span>
                {glucoseUnit && <span className="text-[13px] text-[#8C9691] font-normal">{glucoseUnit}</span>}
              </div>
              <button
                type="button"
                onClick={() => toggleCard('glucose')}
                className="text-[#8C9691] p-0.5 hover:text-[#173B35] transition-colors cursor-pointer"
                aria-label={`혈당 카드 ${expandedCards['glucose'] ? '접기' : '펼치기'}`}
              >
                {expandedCards['glucose'] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Trend line (only when not missing) */}
          {!isGlucoseMissing && glucoseTrend && (
            <div className={`mt-1 flex items-center gap-1 text-[13px] font-medium ${glucoseGrade === 'NORMAL' ? 'text-[#2E9E6B]' : glucoseGrade === 'CAUTION' && glucoseGradeLabel === '경계' ? 'text-[#D98A0B]' : 'text-[#B8402C]'}`}>
              <span>{glucoseComparison?.diffDirection === 'down' ? '▼' : '▲'}</span>
              <span>{glucoseTrend}</span>
            </div>
          )}

          {/* Definition Description (G열) */}
          <p className="mt-1 text-[13px] text-[#5F6B66] leading-relaxed">
            {glucoseDesc}
          </p>

          {/* Warning Badge & Message (J열 노출함 시 K열 문구 표시, only when not missing) */}
          {!isGlucoseMissing && glucoseWarningDisplay && glucoseWarningMessage && (
            <div className={`mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1 rounded-full ${
              glucoseGrade === 'NORMAL'
                ? 'bg-[#EAF7EE] text-[#2E9E6B]'
                : glucoseGradeLabel === '경계'
                ? 'bg-[#FCF1DF] text-[#D98A0B]'
                : 'bg-[#FCEBE8] text-[#B8402C]'
            }`}>
              <span className={`w-3.5 h-3.5 rounded-full text-white flex items-center justify-center text-[10px] font-bold leading-none ${
                glucoseGrade === 'NORMAL'
                  ? 'bg-[#2E9E6B]'
                  : glucoseGradeLabel === '경계'
                  ? 'bg-[#D98A0B]'
                  : 'bg-[#B8402C]'
              }`}>
                {glucoseGrade === 'NORMAL' ? '✓' : '!'}
              </span>
              <span>{glucoseWarningMessage}</span>
            </div>
          )}

          {/* Expanded State */}
          {expandedCards['glucose'] && (
            <div className="mt-5 pt-2 border-t border-gray-100">
              {/* Detailed Stage (I열, only when not missing) */}
              {!isGlucoseMissing && (
                <div className="flex items-center justify-between py-2 mb-2">
                  <span className="text-[12px] font-medium text-[#5F6B66]">상세 판정 단계</span>
                  <span className={`text-[12px] font-bold px-2.5 py-0.5 rounded-full ${getBadgeStyle(glucoseGrade)}`}>
                    {glucoseDetailedStage}
                  </span>
                </div>
              )}

              {/* 5-segment Fasting Glucose Scale Bar (only when not missing) */}
              {!isGlucoseMissing && (
                <div>
                  <div className="relative pt-6 pb-2">
                    {/* Tooltip bubble & pointer */}
                    <div
                      className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
                      style={{ left: `${Math.min(Math.max(parseFloat(glucoseMarkerPos) || 50, 12), 88)}%` }}
                    >
                      <div className="bg-[#173B35] text-white text-[11px] font-bold px-[6px] py-[2px] rounded-full shadow-xs whitespace-nowrap text-center">
                        지금 {glucoseValue}
                      </div>
                      <svg width="6" height="3" viewBox="0 0 6 3" fill="none" className="-mt-px">
                        <path d="M0 0L3 3L6 0" fill="#173B35" />
                      </svg>
                    </div>

                    {/* 8px Bar Track with 14px centered Circle Marker */}
                    <div className="relative h-2 w-full flex items-center">
                      <div className="w-full h-2 rounded-full flex gap-1 overflow-hidden">
                        <div className="w-[14%] h-2 rounded-full bg-[#E0533D]" title="저혈당(주의, <54)" />
                        <div className="w-[18%] h-2 rounded-full bg-[#D98A0B]" title="저혈당(경계, 54~69)" />
                        <div className="flex-1 h-2 rounded-full bg-[#2E9E6B]" title="정상 (70~99)" />
                        <div className="w-[18%] h-2 rounded-full bg-[#D98A0B]" title="공복혈당장애(경계, 100~125)" />
                        <div className="w-[16%] h-2 rounded-full bg-[#E0533D]" title="당뇨의심(주의, >=126)" />
                      </div>

                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none z-10"
                        style={{ left: glucoseMarkerPos }}
                      >
                        <div className="w-[14px] h-[14px] rounded-full bg-white border-[2.5px] border-[#173B35] shadow-xs" />
                      </div>
                    </div>
                  </div>

                  {/* Numbers (54, 70, 100, 126) at bar boundaries */}
                  <div className="flex justify-between text-[10px] font-medium text-[#8C9691] mt-1 px-3 tabular-nums">
                    <span>54</span>
                    <span>70</span>
                    <span>100</span>
                    <span>126</span>
                  </div>

                  {/* Labels below bar: 낮음, 정상, 전단계, 주의 */}
                  <div className="flex justify-between text-[11px] font-medium text-[#5F6B66] mt-0.5 px-2">
                    <span className="w-12 text-left">낮음</span>
                    <span className="text-center">정상</span>
                    <span className="text-center">전단계</span>
                    <span className="w-12 text-right">주의</span>
                  </div>
                </div>
              )}

              {/* Legend: only when not missing and hasPrevious with previousDate */}
              {!isGlucoseMissing && glucoseComparison?.hasPrevious && glucoseComparison.previousDate && (
                <div className="flex items-center justify-center gap-4 text-[12px] text-[#8C9691] mt-3 pb-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#173B35]" />
                    <span className="font-bold text-[#173B35]">지금</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-white border border-[#8C9691]" />
                    <span>이전 검진 ({glucoseComparison.previousDate})</span>
                  </span>
                </div>
              )}

              {/* Previous Checkup Comparison Box */}
              {!isGlucoseMissing && glucoseComparison?.hasPrevious && glucoseComparison.previousDate && (
                <div className="mt-3.5 bg-[#F8FAF9] rounded-[12px] p-3 border border-[#E5EAE7] flex items-center justify-between text-[12px]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#173B35]">이전 검진 비교</span>
                    <span className="text-[#8C9691] text-[11px]">({glucoseComparison.previousDate})</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className={`font-bold ${glucoseComparison.isImprovement ? 'text-[#2E9E6B]' : glucoseComparison.diffDirection === 'same' ? 'text-[#5F6B66]' : 'text-[#D98A0B]'}`}>
                      {glucoseComparison.diffText}
                    </span>
                    {glucoseComparison.diffDirection === 'up' && <span className="text-[#D98A0B]">▲</span>}
                    {glucoseComparison.diffDirection === 'down' && <span className={glucoseComparison.isImprovement ? 'text-[#2E9E6B]' : 'text-[#D98A0B]'}>▼</span>}
                  </div>
                </div>
              )}

              {/* AI 루루와 상담하기 Button */}
              <button
                type="button"
                onClick={openChatbotFrom('card_glucose', onChatbotClick)}
                className="w-full max-w-[294px] h-[54px] rounded-[15px] mt-4 mx-auto text-white font-bold text-[15px] flex items-center justify-between px-5 shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
                style={{
                  background: 'linear-gradient(90deg, #9D7EF1 0%, #33C097 100%)',
                }}
              >
                <span>{glucoseChatbotText}</span>
                <svg width="8" height="14" viewBox="0 0 8 14" fill="none">
                  <path d="M1 1L7 7L1 13" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>

              {/* Hospital Guidance Box - Frame 23.svg (당뇨병 의심 T07-01: 공복혈당 >= 126) */}
              {isGlucoseHospitalEligible ? (
                <div className="w-full max-w-[294px] mx-auto mt-3">
                  <img
                    src="/images/summary/hospital-consultation.svg"
                    alt="병원 상담을 권장해요. 정확한 판단은 의료진과 함께 확인하세요. 검진 후 첫 진료비는 면제될 수 있어요. 실제 면제 여부는 병원 확인이 필요해요."
                    width={294}
                    height={131}
                    className="w-full h-auto rounded-[15px] block select-none"
                  />
                </div>
              ) : (
                !isGlucoseMissing && glucoseHospitalTitle && glucoseHospitalDesc && (
                  <div className="w-full max-w-[294px] mx-auto mt-3 bg-[#FCEBE8] rounded-[15px] p-4 border border-[#E0533D]/10">
                    <h4 className="text-[14px] font-bold text-[#E0533D] mb-1.5">{glucoseHospitalTitle}</h4>
                    <p className="text-[13px] text-[#5F6B66] leading-relaxed">
                      {glucoseHospitalDesc}
                    </p>
                  </div>
                )
              )}
            </div>
          )}
        </article>

        {/* Card 3: 총콜레스테롤 */}
        <article id="card_total_cholesterol" className="w-full max-w-[346px] mx-auto mb-2 bg-white rounded-[15px] border-[0.5px] border-[#D7D7D7] px-[25.5px] py-5 shadow-[1px_3px_10px_rgba(200,199,199,0.25)] transition-all">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-2">
              <span className="text-[18px] font-bold text-[#173B35]">{cholName}</span>
              <span className={`px-2.5 py-0.5 rounded-full text-[11px] font-bold ${getBadgeStyle(cholGrade)}`}>
                {cholGradeLabel}
              </span>
            </div>

            <div className="flex items-center gap-2">
              <div className="flex items-baseline gap-1">
                <span className="text-[18px] font-bold text-[#173B35] tabular-nums tracking-tight">
                  {cholValue}
                </span>
                {cholUnit && <span className="text-[13px] text-[#8C9691] font-normal">{cholUnit}</span>}
              </div>
              <button
                type="button"
                onClick={() => toggleCard('cholesterol')}
                className="text-[#8C9691] p-0.5 hover:text-[#173B35] transition-colors cursor-pointer"
                aria-label={`총콜레스테롤 카드 ${expandedCards['cholesterol'] ? '접기' : '펼치기'}`}
              >
                {expandedCards['cholesterol'] ? <ChevronUp className="w-4 h-4" /> : <ChevronDown className="w-4 h-4" />}
              </button>
            </div>
          </div>

          {/* Trend line (only when not missing) */}
          {!isCholMissing && cholTrend && (
            <div className={`mt-1 flex items-center gap-1 text-[13px] font-medium ${cholGrade === 'NORMAL' ? 'text-[#2E9E6B]' : cholGrade === 'CAUTION' && cholGradeLabel === '경계' ? 'text-[#D98A0B]' : 'text-[#B8402C]'}`}>
              <span>{cholComparison?.diffDirection === 'down' ? '▼' : '▲'}</span>
              <span>{cholTrend}</span>
            </div>
          )}

          {/* Definition Description (G열) */}
          <p className="mt-1 text-[13px] text-[#5F6B66] leading-relaxed">
            {cholDesc}
          </p>

          {/* Warning Badge & Message (J열 노출함 시 K열 문구 표시, only when not missing) */}
          {!isCholMissing && cholWarningDisplay && cholWarningMessage && (
            <div className={`mt-2.5 inline-flex items-center gap-1.5 text-[12px] font-medium px-3 py-1 rounded-full ${
              cholGrade === 'NORMAL'
                ? 'bg-[#EAF7EE] text-[#2E9E6B]'
                : cholGradeLabel === '경계'
                ? 'bg-[#FCF1DF] text-[#D98A0B]'
                : 'bg-[#FCEBE8] text-[#B8402C]'
            }`}>
              <span className={`w-3.5 h-3.5 rounded-full text-white flex items-center justify-center text-[10px] font-bold leading-none ${
                cholGrade === 'NORMAL'
                  ? 'bg-[#2E9E6B]'
                  : cholGradeLabel === '경계'
                  ? 'bg-[#D98A0B]'
                  : 'bg-[#B8402C]'
              }`}>
                {cholGrade === 'NORMAL' ? '✓' : '!'}
              </span>
              <span>{cholWarningMessage}</span>
            </div>
          )}

          {/* Substitute Note if current is missing and previous used */}
          {!isCholMissing && cholComparison?.isSubstituteNotice && cholComparison.substituteNote && (
            <div className="mt-2 text-[11px] text-[#8C9691] px-1 bg-[#F9FAFB] rounded-[8px] p-2 border border-gray-100">
              {cholComparison.substituteNote}
            </div>
          )}

          {/* Expanded State */}
          {expandedCards['cholesterol'] && (
            <div className="mt-5 pt-2 border-t border-gray-100">
              {/* Detailed Stage (I열, only when not missing) */}
              {!isCholMissing && (
                <div className="flex items-center justify-between py-2 mb-2">
                  <span className="text-[12px] font-medium text-[#5F6B66]">상세 판정 단계</span>
                  <span className={`text-[12px] font-bold px-2.5 py-0.5 rounded-full ${getBadgeStyle(cholGrade)}`}>
                    {cholDetailedStage}
                  </span>
                </div>
              )}

              {/* 3-segment Cholesterol Scale Bar (only when not missing) */}
              {!isCholMissing && (
                <div>
                  <div className="relative pt-6 pb-2">
                    {/* Tooltip bubble & pointer */}
                    <div
                      className="absolute top-0 -translate-x-1/2 flex flex-col items-center pointer-events-none z-20"
                      style={{ left: `${Math.min(Math.max(parseFloat(cholMarkerPos) || 50, 12), 88)}%` }}
                    >
                      <div className="bg-[#173B35] text-white text-[11px] font-bold px-[6px] py-[2px] rounded-full shadow-xs whitespace-nowrap text-center">
                        지금 {cholValue}
                      </div>
                      <svg width="6" height="3" viewBox="0 0 6 3" fill="none" className="-mt-px">
                        <path d="M0 0L3 3L6 0" fill="#173B35" />
                      </svg>
                    </div>

                    {/* 8px Bar Track with 14px centered Circle Marker */}
                    <div className="relative h-2 w-full flex items-center">
                      <div className="w-full h-2 rounded-full flex gap-1.5 overflow-hidden">
                        <div className="w-[42%] h-2 rounded-full bg-[#2E9E6B]" title="정상 구간 (<200)" />
                        <div className="w-[30%] h-2 rounded-full bg-[#D98A0B]" title="경계 구간 (200~239)" />
                        <div className="w-[28%] h-2 rounded-full bg-[#E0533D]" title="주의 구간 (>=240)" />
                      </div>

                      <div
                        className="absolute top-1/2 -translate-y-1/2 -translate-x-1/2 pointer-events-none z-10"
                        style={{ left: cholMarkerPos }}
                      >
                        <div className="w-[14px] h-[14px] rounded-full bg-white border-[2.5px] border-[#173B35] shadow-xs" />
                      </div>
                    </div>
                  </div>

                  {/* Numbers (200, 240) at bar boundaries */}
                  <div className="flex justify-between text-[11px] font-medium text-[#8C9691] mt-1 px-14 tabular-nums">
                    <span>200</span>
                    <span>240</span>
                  </div>

                  {/* Labels below bar: 정상, 경계, 주의 */}
                  <div className="flex justify-between text-[12px] font-medium text-[#5F6B66] mt-0.5 px-4">
                    <span>정상</span>
                    <span>경계</span>
                    <span>주의</span>
                  </div>
                </div>
              )}

              {/* Legend: only when not missing and hasPrevious with previousDate */}
              {!isCholMissing && cholComparison?.hasPrevious && cholComparison.previousDate && (
                <div className="flex items-center justify-center gap-4 text-[12px] text-[#8C9691] mt-3 pb-1">
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#173B35]" />
                    <span className="font-bold text-[#173B35]">지금</span>
                  </span>
                  <span className="flex items-center gap-1.5">
                    <span className="w-2.5 h-2.5 rounded-full bg-white border border-[#8C9691]" />
                    <span>이전 검진 ({cholComparison.previousDate})</span>
                  </span>
                </div>
              )}

              {/* Previous Checkup Comparison Box */}
              {!isCholMissing && cholComparison?.hasPrevious && cholComparison.previousDate && (
                <div className="mt-3.5 bg-[#F8FAF9] rounded-[12px] p-3 border border-[#E5EAE7] flex items-center justify-between text-[12px]">
                  <div className="flex items-center gap-1.5">
                    <span className="font-semibold text-[#173B35]">이전 검진 비교</span>
                    <span className="text-[#8C9691] text-[11px]">({cholComparison.previousDate})</span>
                  </div>
                  <div className="flex items-center gap-1">
                    <span className={`font-bold ${cholComparison.isImprovement ? 'text-[#2E9E6B]' : cholComparison.diffDirection === 'same' ? 'text-[#5F6B66]' : 'text-[#D98A0B]'}`}>
                      {cholComparison.diffText}
                    </span>
                    {cholComparison.diffDirection === 'up' && <span className="text-[#D98A0B]">▲</span>}
                    {cholComparison.diffDirection === 'down' && <span className={cholComparison.isImprovement ? 'text-[#2E9E6B]' : 'text-[#D98A0B]'}>▼</span>}
                  </div>
                </div>
              )}

              {/* AI 루루와 상담하기 Button */}
              <button
                type="button"
                onClick={openChatbotFrom('card_cholesterol', onChatbotClick)}
                className="w-full max-w-[294px] h-[54px] rounded-[15px] mt-4 mx-auto text-white font-bold text-[15px] flex items-center justify-between px-5 shadow-xs hover:opacity-95 transition-opacity cursor-pointer"
                style={{
                  background: 'linear-gradient(90deg, #9D7EF1 0%, #33C097 100%)',
                }}
              >
                <span>{cholChatbotText}</span>
                <svg width="8" height="14" viewBox="0 0 8 14" fill="none">
                  <path d="M1 1L7 7L1 13" stroke="white" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round"/>
                </svg>
              </button>

              {/* Hospital Guidance Box */}
              {!isCholMissing && cholHospitalTitle && cholHospitalDesc && (
                <div className="w-full max-w-[294px] mx-auto mt-3 bg-[#FCEBE8] rounded-[15px] p-4 border border-[#E0533D]/10">
                  <h4 className="text-[14px] font-bold text-[#E0533D] mb-1.5">{cholHospitalTitle}</h4>
                  <p className="text-[13px] text-[#5F6B66] leading-relaxed">
                    {cholHospitalDesc}
                  </p>
                </div>
              )}
            </div>
          )}
        </article>
          </>
        )}
      </section>

      {/* 4. S-03 Detailed Examination Section (health_checkup_details) */}
      <section
        id="health_checkup_details"
        data-testid="health_checkup_details"
        className="health_checkup_details bg-white px-7 pt-16 pb-12 scroll-mt-16"
      >
        <div id="s03-detail-section" className="sr-only" aria-hidden="true" />
        {/* Centered Heading & Subtitle (SVG 기준 중앙 정렬, Pretendard Bold 24px, #173B35) */}
        <div className="text-center mb-6">
          <div className="flex items-center justify-center relative">
            <h3 className="text-[24px] font-bold text-[#173B35] tracking-tight">세부 검진 항목</h3>
          </div>
          <p className="text-[13px] text-[#8C9691] mt-1.5 text-center">
            상태 표시는 검진기관 판정을 기준으로 해요.
          </p>
        </div>

        {/* Detailed Items Table (9 standard items from S-02-03.svg) */}
        {detailExpanded && (
          <div>
            {/* Loading */}
            {loadingDetail && (
              <div className="py-6 text-center text-[#5F6B66]">
                <div className="w-6 h-6 border-2 border-[#156D56] border-t-transparent rounded-full animate-spin mx-auto mb-2" />
                <p className="text-xs">세부 검진 항목 불러오는 중...</p>
              </div>
            )}

            {/* Error */}
            {detailError && (
              <div className="p-3 rounded-xl bg-[#FCEBE8] text-xs text-[#B8402C] flex items-center justify-between mb-3">
                <span>{detailError}</span>
                {onRetryDetail && (
                  <button
                    type="button"
                    onClick={onRetryDetail}
                    className="px-2 py-0.5 rounded bg-white font-bold text-[#B8402C]"
                  >
                    재시도
                  </button>
                )}
              </div>
            )}

            {/* List */}
            {!loadingDetail && !detailError && displayDetailItems && (
              displayDetailItems.length > 0 ? (
                <div>
                  {displayDetailItems.map((item, idx) => {
                    const isAbnormal = isDetailItemAbnormal(item);
                    // 정책:
                    // A (판정 가능): 정상/비정상 칩 노출
                    // B (성별/검사실 기준 누락으로 판정 불가): 수치만 노출, 칩 생략 (임의 판정 및 '판정불가'/'정보없음' 칩 표시 금지)
                    const hasJudgeableStatus = item.isNormal !== undefined;
                    const badgeLabel = isAbnormal ? '비정상' : '정상';
                    const badgeClass = isAbnormal
                      ? 'min-w-[40px] px-2 h-5 rounded-[10px] text-[11px] font-bold bg-[#FCEBE8] text-[#B8402C] flex items-center justify-center whitespace-nowrap text-center'
                      : 'w-[40px] h-5 rounded-[10px] text-[11px] font-bold bg-[#EAF5EF] text-[#156D56] flex items-center justify-center whitespace-nowrap text-center';

                    return (
                      <div key={idx} className="h-[53px] flex items-center justify-between text-[14px] border-b border-[#E9EEEB]">
                        <span className="text-[#173B35] font-medium text-[14px]">{item.name}</span>
                        <div className="flex items-center gap-3">
                          <span className="text-[#173B35] font-bold text-[15px] tabular-nums tracking-tight">
                            {item.value}{item.unit ? ` ${item.unit}` : ''}
                          </span>
                          {hasJudgeableStatus && (
                            <span className={badgeClass}>
                              {badgeLabel}
                            </span>
                          )}
                        </div>
                      </div>
                    );
                  })}
                </div>
              ) : (
                <div className="py-8 text-center text-[13px] text-[#8C9691]">
                  조회된 세부 검진 항목이 없습니다.
                </div>
              )
            )}
          </div>
        )}
      </section>

      {/* Gray Band: Medical Disclaimer (Exact match to S-02-03.svg: y=2425, height 89px, bg #F2F4F6) */}
      <div id="summary_disclaimer" className="bg-[#F2F4F6] py-5 px-7 text-[12px] text-[#5F6B66] leading-relaxed space-y-1">
        <p>• 하루의 판정은 진단이 아니에요. 정확한 판단은 의료진에게 확인해주세요.</p>
        <p>• 판정 기준: 국민건강보험공단 국가건강검진</p>
      </div>

      {/* Footer Area: Bottom scroll clearance for floating button - seamless gray background */}
      <footer id="summary_footer" className="bg-[#F2F4F6] h-16 pb-[env(safe-area-inset-bottom,0px)]" />

      {/* AI Chatbot Floating Action Button (FAB) - Exact match to S-02-03 mvp 범위 디자인.svg: x=304, y=2212, w=64, h=64, right=34, bottom=44 */}
      {(() => {
        const chatbotFabJsx = (
          <div
            className="fixed bottom-[44px] left-1/2 -translate-x-1/2 max-w-[402px] w-full pointer-events-none flex justify-end pr-[34px] z-40"
            style={{
              bottom: 'calc(24px + max(env(safe-area-inset-bottom, 0px), 20px))',
              paddingRight: '34px',
              ...(portalTarget
                ? {
                    position: 'absolute',
                    left: 0,
                    right: 0,
                    width: '100%',
                    maxWidth: '100%',
                    transform: 'none',
                    pointerEvents: 'none',
                  }
                : {}),
            }}
          >
            <button
              type="button"
              onClick={openChatbotFrom('fab', onChatbotFloatingClick || onChatbotClick)}
              className="pointer-events-auto w-[64px] h-[64px] rounded-full shadow-[1px_4px_16px_rgba(0,0,0,0.12)] hover:shadow-[1px_6px_22px_rgba(0,0,0,0.18)] hover:scale-105 active:scale-95 transition-all duration-200 focus:outline-none focus:ring-2 focus:ring-[#2E9E6B] focus:ring-offset-2 cursor-pointer"
              aria-label="AI 챗봇 상담하기"
              title="AI 챗봇 상담하기"
            >
              <FloatingChatbotIcon size={64} />
            </button>
          </div>
        );
        return portalTarget ? createPortal(chatbotFabJsx, portalTarget) : chatbotFabJsx;
      })()}

      {/* Slide-over Menu Drawer (Opened via Hamburger button) */}
      {isDrawerOpen &&
        (() => {
          const drawerJsx = (
            <div
              id="summary_menu_drawer"
              className="fixed inset-0 z-50 flex"
              style={portalTarget ? { position: 'absolute', inset: 0, zIndex: 50 } : undefined}
              role="dialog"
              aria-modal="true"
              aria-label="전체 메뉴"
            >
              {/* Backdrop */}
              <div
                className="fixed inset-0 bg-black/40 backdrop-blur-sm transition-opacity"
                style={portalTarget ? { position: 'absolute', inset: 0 } : undefined}
                onClick={() => setIsDrawerOpen(false)}
                aria-hidden="true"
              />

              {/* Drawer Panel */}
              <div className="relative w-full max-w-[320px] bg-white h-full shadow-2xl flex flex-col z-10 animate-in slide-in-from-left duration-200">
                {/* Drawer Header */}
                <div className="flex items-center justify-between p-5 border-b border-gray-100 bg-[#EAF5EF]/40">
                  <div className="flex items-center gap-2">
                    <span className="w-2.5 h-2.5 rounded-full bg-[#2E9E6B]" />
                    <h2 className="text-[16px] font-bold text-[#173B35]">하루 (HARU)</h2>
                  </div>
                  <button
                    type="button"
                    onClick={() => setIsDrawerOpen(false)}
                    className="p-1.5 text-gray-400 hover:text-gray-700 rounded-full hover:bg-gray-100 transition-colors"
                    aria-label="닫기"
                  >
                    <X className="w-5 h-5" />
                  </button>
                </div>

                {/* User Checkup Info Summary */}
                <div className="p-5 border-b border-gray-100 bg-[#F8FAFA]">
                  <span className="text-[11px] font-semibold text-[#2E9E6B] bg-[#EAF5EF] px-2 py-0.5 rounded-full">
                    건강검진 기록
                  </span>
                  <p className="text-[15px] font-bold text-[#1A1A1A] mt-2">{orgName}</p>
                  <p className="text-[12px] text-[#5F6B66]">{checkupDate} 검진 완료</p>
                </div>

                {/* Navigation & Menu Items */}
                <nav className="flex-1 overflow-y-auto p-4 space-y-1.5 text-[14px]">
                  <button
                    type="button"
                    onClick={() => {
                      setIsDrawerOpen(false);
                      trackChatbotClick('drawer');
                      handleLandingChatbot();
                    }}
                    className="w-full flex items-center justify-between px-3.5 py-3 rounded-xl text-[#173B35] bg-[#EAF5EF]/60 hover:bg-[#EAF5EF] font-bold transition-colors text-left"
                  >
                    <div className="flex items-center gap-3">
                      <MessageSquare className="w-4 h-4 text-[#2E9E6B]" />
                      <span>AI 루루와 1:1 상담</span>
                    </div>
                    <span className="text-[11px] bg-[#2E9E6B] text-white px-1.5 py-0.5 rounded font-normal">
                      상담하기
                    </span>
                  </button>

                  <button
                    type="button"
                    onClick={() => {
                      setIsDrawerOpen(false);
                      const detailElem =
                        document.getElementById('health_checkup_details') ||
                        document.getElementById('s03-detail-section');
                      if (detailElem) {
                        detailElem.scrollIntoView({ behavior: 'smooth' });
                      }
                    }}
                    className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-[#1A1A1A] hover:bg-gray-100 font-medium transition-colors text-left"
                  >
                    <ChevronDown className="w-4 h-4 text-gray-500" />
                    <span>세부 검진 항목 바로가기</span>
                  </button>

                  {onRetrySummary && (
                    <button
                      type="button"
                      onClick={() => {
                        setIsDrawerOpen(false);
                        onRetrySummary();
                      }}
                      className="w-full flex items-center gap-3 px-3.5 py-3 rounded-xl text-[#1A1A1A] hover:bg-gray-100 font-medium transition-colors text-left"
                    >
                      <RefreshCw className="w-4 h-4 text-gray-500" />
                      <span>검진 데이터 새로고침</span>
                    </button>
                  )}

                  {onLogout && (
                    <div className="pt-4 mt-4 border-t border-gray-100">
                      <button
                        type="button"
                        onClick={() => {
                          setIsDrawerOpen(false);
                          onLogout();
                        }}
                        className="w-full flex items-center gap-3 px-3.5 py-2.5 rounded-xl text-[#5F6B66] hover:bg-gray-100 hover:text-black font-medium transition-colors text-left"
                      >
                        <LogOut className="w-4 h-4 text-gray-400" />
                        <span>로그아웃</span>
                      </button>
                    </div>
                  )}

                  {/* 개발 전용 회원 초기화 버튼 (NODE_ENV !== 'production' 또는 isDevMode 활성 시에만 노출) */}
                  {showDevReset && onDevResetUser && (
                    <div className="pt-3 mt-3 border-t border-dashed border-red-200">
                      <button
                        type="button"
                        onClick={() => {
                          setIsDrawerOpen(false);
                          setIsResetModalOpen(true);
                        }}
                        className="w-full flex items-center gap-2.5 px-3.5 py-2.5 rounded-xl text-red-600 bg-red-50 hover:bg-red-100 font-medium transition-colors text-left text-xs"
                        data-testid="btn-dev-reset-user"
                      >
                        <Trash2 className="w-4 h-4 text-red-500" />
                        <span>[개발용] 내 회원정보 초기화</span>
                      </button>
                    </div>
                  )}
                </nav>

                {/* Drawer Footer */}
                <div className="p-4 border-t border-gray-100 text-center text-[11px] text-[#8C9691] bg-gray-50">
                  <p>하루 (HARU) Health Summary v0.1.0</p>
                  <p className="mt-0.5 text-gray-400">© 2026 HARU Team. All rights reserved.</p>
                </div>
              </div>
            </div>
          );
          return portalTarget ? createPortal(drawerJsx, portalTarget) : drawerJsx;
        })()}

      {/* 개발 전용 회원정보 초기화 확인 모달 */}
      {isResetModalOpen &&
        (() => {
          const resetModalJsx = (
            <div
              className="fixed inset-0 z-[60] flex items-center justify-center p-4"
              style={portalTarget ? { position: 'absolute', inset: 0, zIndex: 60 } : undefined}
              role="dialog"
              aria-modal="true"
              aria-labelledby="reset-modal-title"
            >
              {/* Backdrop */}
              <div
                className="fixed inset-0 bg-black/50 backdrop-blur-sm"
                style={portalTarget ? { position: 'absolute', inset: 0 } : undefined}
                onClick={() => setIsResetModalOpen(false)}
                aria-hidden="true"
              />

              {/* Modal Content */}
              <div className="relative w-full max-w-[340px] bg-white rounded-2xl p-6 shadow-2xl z-10 animate-in fade-in zoom-in-95 duration-150">
                <div className="w-12 h-12 rounded-full bg-red-100 text-red-600 flex items-center justify-center mx-auto mb-4">
                  <AlertTriangle className="w-6 h-6" />
                </div>
                <h3
                  id="reset-modal-title"
                  className="text-[17px] font-bold text-center text-[#1A1A1A] mb-2"
                >
                  회원정보를 초기화할까요?
                </h3>
                <p className="text-[13px] text-[#5F6B66] text-center mb-6 leading-relaxed">
                  현재 계정의 가입 정보 및 건강검진 데이터가 영구적으로 삭제됩니다. 계속하시겠습니까?
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={() => setIsResetModalOpen(false)}
                    className="flex-1 py-3 rounded-xl border border-gray-300 text-gray-700 font-semibold text-sm hover:bg-gray-50 transition-colors"
                  >
                    취소
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setIsResetModalOpen(false);
                      if (onDevResetUser) {
                        onDevResetUser();
                      }
                    }}
                    className="flex-1 py-3 rounded-xl bg-red-600 text-white font-semibold text-sm hover:bg-red-700 transition-colors shadow-sm"
                  >
                    초기화하기
                  </button>
                </div>
              </div>
            </div>
          );
          return portalTarget ? createPortal(resetModalJsx, portalTarget) : resetModalJsx;
        })()}
    </div>
  );
}
