'use client';

/**
 * 하루 요약카드 GA4(GTM) 측정
 * - GTM 컨테이너: GTM-MVCGCG2V (summary/page.tsx에서 로드)
 * - 이벤트 정의: 노션 「하루 요약카드 이해도 측정 설계」 2장
 * - 검진 수치·판정·항목 이름은 보내지 않는다. 어떤 지표 카드인지(indicator)까지만 보낸다.
 */
import { useEffect } from 'react';

export type SummaryIndicator = 'blood_pressure' | 'glucose' | 'cholesterol' | 'detail_item';
export type ChatbotEntryPoint = 'card_bp' | 'card_glucose' | 'card_cholesterol' | 'card_detail' | 'fab' | 'drawer';

const TESTER_KEY = 'haru_tester_id';

declare global {
  interface Window {
    dataLayer?: Record<string, unknown>[];
  }
}

/* ---------- 화면이 보이는 동안만 시간 재기 ---------- */
let started = false;
let activeMs = 0; // 화면이 보인 누적 시간 (summary_view_start 이후)
let visibleSince: number | null = null; // 지금 보이고 있으면 보이기 시작한 시각
let segmentSince: number | null = null; // summary_engagement용: 이번 구간 시작 시각
const reachedSections = new Set<string>(); // 이미 보낸 섹션 (페이지당 1회)

const now = () => (typeof performance !== 'undefined' ? performance.now() : Date.now());

function elapsedMs(): number | undefined {
  if (!started) return undefined;
  return Math.round(activeMs + (visibleSince !== null ? now() - visibleSince : 0));
}

const TESTER_ID_REGEX = /^T\d{2,4}$/i;

export function isValidTesterId(id: string | null | undefined): boolean {
  if (!id) return false;
  return TESTER_ID_REGEX.test(id.trim());
}

function readTesterId(): string | undefined {
  try {
    const val = localStorage.getItem(TESTER_KEY);
    return isValidTesterId(val) ? val!.trim().toUpperCase() : undefined;
  } catch {
    return undefined;
  }
}

/** /summary?tester=T01 로 열면 테스터 ID를 저장한다. 챗봇(/chat/)도 같은 값을 읽는다. */
export function saveTesterIdFromUrl() {
  if (typeof window === 'undefined') return;
  try {
    const t = new URLSearchParams(window.location.search).get('tester');
    if (t && isValidTesterId(t)) {
      localStorage.setItem(TESTER_KEY, t.trim().toUpperCase());
    }
  } catch {
    /* 저장 불가 환경 */
  }
}

/** dataLayer는 이전 값을 기억하므로 쓰지 않는 매개변수는 undefined로 비워서 보낸다 */
export function track(event: string, params: Record<string, string | number | undefined> = {}) {
  if (typeof window === 'undefined') return;
  window.dataLayer = window.dataLayer || [];
  window.dataLayer.push({
    event,
    tester_id: readTesterId(),
    indicator: undefined,
    section: undefined,
    entry_point: undefined,
    input_type: undefined,
    elapsed_ms: undefined,
    engaged_ms: undefined,
    ...params,
  });
}

/** 카드 펼치기 (접을 때는 호출하지 않는다) */
export function trackCardExpand(indicator: SummaryIndicator) {
  track('summary_card_expand', { indicator, elapsed_ms: elapsedMs() });
}

/** 챗봇 열기 버튼 클릭 */
export function trackChatbotClick(entryPoint: ChatbotEntryPoint) {
  track('summary_chatbot_click', { entry_point: entryPoint, elapsed_ms: elapsedMs() });
}

/**
 * 요약카드 화면 측정: summary_view_start, summary_section_reach, summary_engagement
 * enabled: 실제 요약카드가 표시된 상태일 때만 true
 */
export function useSummaryTracking(enabled: boolean) {
  useEffect(() => {
    if (!enabled) return;

    // 페이지당 1회만 시작 (개발 모드의 React StrictMode가 effect를 두 번 실행해도 중복 전송하지 않음)
    if (!started) {
      started = true;
      saveTesterIdFromUrl(); // /summary?tester=T01

      activeMs = 0;
      visibleSince = document.visibilityState === 'visible' ? now() : null;
      segmentSince = visibleSince;
      track('summary_view_start');
    }

    const flushEngagement = () => {
      if (segmentSince === null) return;
      const engaged = Math.round(now() - segmentSince);
      segmentSince = null;
      if (engaged > 0) track('summary_engagement', { engaged_ms: engaged });
    };

    // 화면이 가려지면(챗봇 새 탭, 다른 탭, 닫기) 이번 구간의 체류시간을 보낸다
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        if (visibleSince !== null) activeMs += now() - visibleSince;
        visibleSince = null;
        flushEngagement();
      } else if (visibleSince === null) {
        visibleSince = now();
        segmentSince = visibleSince;
      }
    };
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', flushEngagement);

    // 섹션 도달: 스크롤은 창이 아니라 목업 프레임(#mockup-scroll-container) 안에서 일어난다
    const root = document.getElementById('mockup-scroll-container');
    const sections: [string, string][] = [
      ['key_health_metrics', 'key_metrics'],
      ['health_checkup_details', 'details'],
    ];
    let observer: IntersectionObserver | null = null;
    if (typeof IntersectionObserver !== 'undefined') {
      observer = new IntersectionObserver(
        (entries) => {
          entries.forEach((entry) => {
            const section = (entry.target as HTMLElement).dataset.trackSection;
            if (!entry.isIntersecting || !section || reachedSections.has(section)) return;
            reachedSections.add(section);
            track('summary_section_reach', { section, elapsed_ms: elapsedMs() });
            observer?.unobserve(entry.target);
          });
        },
        // 섹션 윗부분이 화면 위에서 70% 지점까지 올라오면 도달로 본다
        { root, threshold: 0, rootMargin: '0px 0px -30% 0px' }
      );
      sections.forEach(([id, section]) => {
        const el = document.getElementById(id);
        if (el && !reachedSections.has(section)) {
          el.dataset.trackSection = section;
          observer?.observe(el);
        }
      });
    }

    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', flushEngagement);
      observer?.disconnect();
    };
  }, [enabled]);
}
