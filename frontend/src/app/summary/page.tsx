'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
import Script from 'next/script';
import { evaluateIndicators, SummaryCardData } from '@/lib/judgement';
import { SummaryCardView, DetailItem } from '@/components/SummaryCardView';
import {
  FlaskAuthMeResponse,
  convertFlaskRecordToSummary,
  convertFlaskRecordToDetailItems,
} from '@/lib/apiAdapter';

export default function SummaryPage() {
  const router = useRouter();

  // S-02 summary state (초기값 null 및 loading true: 가상 데이터 노출 방지)
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryData, setSummaryData] = useState<SummaryCardData | null>(null);

  // S-03 detail section state (초기값 null: 가상 상세 항목 노출 방지)
  const [detailExpanded, setDetailExpanded] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailItems, setDetailItems] = useState<DetailItem[] | null>(null);
  const [isDevMode, setIsDevMode] = useState(false);
  const [introUrl, setIntroUrl] = useState(
    process.env.NEXT_PUBLIC_INTRO_URL || '/'
  );

  useEffect(() => {
    const isDev =
      process.env.NODE_ENV !== 'production' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    setIsDevMode(isDev);
    if (typeof window !== 'undefined') {
      if (process.env.NEXT_PUBLIC_INTRO_URL) {
        setIntroUrl(process.env.NEXT_PUBLIC_INTRO_URL);
      } else if (window.location.port === '3000' || !window.location.port || window.location.port === '80' || window.location.port === '443') {
        setIntroUrl('/');
      } else if (!isDev) {
        setIntroUrl('/');
      } else {
        setIntroUrl(`http://${window.location.hostname}:5001`);
      }
    }
  }, []);

  // Load S-02 Summary data from Flask backend (/api/auth/me)
  const fetchSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      const res = await fetch('/api/auth/me', {
        cache: 'no-store',
        credentials: 'include',
      });
      if (!res.ok) {
        if (res.status === 401) {
          setSummaryError('인증 세션이 만료되었습니다. 본인인증 후 다시 시도해 주세요.');
        } else if (res.status === 404) {
          setSummaryError('회원 또는 건강검진 정보를 찾을 수 없습니다.');
        } else {
          setSummaryError('건강검진 정보를 불러오는 중 서버 오류가 발생했습니다.');
        }
        setSummaryData(null);
        setDetailItems(null);
        return;
      }

      const authData: FlaskAuthMeResponse = await res.json();

      if (!authData.authenticated || !authData.user) {
        const isUnifiedPort = window.location.port === '3000' || !window.location.port || window.location.port === '80' || window.location.port === '443';
        const loginUrl = process.env.NEXT_PUBLIC_INTRO_URL ||
          (isUnifiedPort ? '/' : (['localhost', '127.0.0.1'].includes(window.location.hostname)
            ? `http://${window.location.hostname}:5001/` : '/'));
        window.location.replace(loginUrl);
        return;
      }

      const healthRecord = authData.health_record;
      if (!healthRecord || healthRecord.is_empty_result || !healthRecord.record) {
        // 검진 기록이 없거나 0건인 경우 (가상 데이터 노출 방지)
        const emptyData = evaluateIndicators({
          bpSystolic: null,
          bpDiastolic: null,
          fastingGlucose: null,
          totalChol: null,
          checkupDate: '최근 검진 기록 없음',
          orgName: '국민건강보험공단',
        });
        setSummaryData(emptyData);
        setDetailItems([]);
        return;
      }

      // 정상 검진 기록 매핑 (실제 데이터 반영)
      const mappedSummary = convertFlaskRecordToSummary(
        healthRecord.record,
        undefined,
        healthRecord.previous_record
      );
      const userGender = authData.user?.gender || authData.user?.sex;
      const mappedDetails = convertFlaskRecordToDetailItems(healthRecord.record, userGender);

      setSummaryData(mappedSummary);
      setDetailItems(mappedDetails);
    } catch {
      setSummaryError('네트워크 연결 오류가 발생했습니다. 인터넷 연결을 확인한 후 다시 시도해 주세요.');
      setSummaryData(null);
      setDetailItems(null);
    } finally {
      setLoadingSummary(false);
    }
  }, []);

  useEffect(() => {
    fetchSummary();
  }, [fetchSummary]);

  const handleToggleDetail = () => {
    setDetailExpanded(!detailExpanded);
  };

  const handleLogout = async () => {
    try {
      if (typeof window !== 'undefined') {
        sessionStorage.removeItem('haru_user_id');
        localStorage.removeItem('haru_user_id');
        sessionStorage.removeItem('haru_registration_id');
        localStorage.removeItem('haru_registration_id');
        localStorage.removeItem('haru_tester_id');
      }
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    }
    window.location.href = introUrl;
  };

  const handleDevResetUser = async () => {
    try {
      const res = await fetch('/api/dev/reset-user', {
        method: 'POST',
        credentials: 'include',
        headers: { 'Content-Type': 'application/json' },
        body: '{}',
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('haru_user_id');
          localStorage.removeItem('haru_user_id');
          sessionStorage.removeItem('haru_registration_id');
          localStorage.removeItem('haru_registration_id');
          localStorage.removeItem('haru_tester_id');
        }
        alert('회원정보가 초기화되었습니다. 처음 화면으로 이동합니다.');
        window.location.href = introUrl;
      } else {
        const msg = data?.error_message || data?.message || '회원 초기화에 실패했습니다.';
        alert(msg);
      }
    } catch {
      alert('서버 통신 오류로 초기화에 실패했습니다.');
    }
  };

  // GTM 컨테이너 ID (팀원 챗봇 및 요약카드 공통 컨테이너)
  const GTM_CONTAINER_ID = 'GTM-MVCGCG2V';

  // 실제 건강요약카드 데이터 조회가 완료되고 정상 요약카드가 표시되는 상태에서만 GTM 태그 활성화
  const isGtmEligible = Boolean(
    !loadingSummary &&
    !summaryError &&
    summaryData &&
    summaryData.checkupDate !== '최근 검진 기록 없음' &&
    typeof window !== 'undefined' &&
    window.location.pathname === '/summary' &&
    !window.location.pathname.startsWith('/dev') &&
    !window.location.search.toLowerCase().includes('user_id') &&
    !window.location.search.toLowerCase().includes('userid') &&
    !window.location.search.toLowerCase().includes('social_uid') &&
    !window.location.search.toLowerCase().includes('token')
  );

  return (
    <>
      {isGtmEligible && (
        <>
          <Script
            id="gtm-init"
            strategy="afterInteractive"
            dangerouslySetInnerHTML={{
              __html: `
window.dataLayer = window.dataLayer || [];
function gtag(){dataLayer.push(arguments);}
gtag('js', new Date());
              `.trim(),
            }}
          />
          <Script
            id="gtm-script"
            strategy="afterInteractive"
            src={`https://www.googletagmanager.com/gtm.js?id=${GTM_CONTAINER_ID}`}
          />
        </>
      )}
      <SummaryCardView
        loadingSummary={loadingSummary}
        summaryError={summaryError}
        onRetrySummary={fetchSummary}
        summaryData={summaryData}
        detailExpanded={detailExpanded}
        onToggleDetail={handleToggleDetail}
        loadingDetail={loadingDetail}
        detailError={detailError}
        onRetryDetail={fetchSummary}
        detailItems={detailItems}
        onLogout={handleLogout}
        onDevResetUser={handleDevResetUser}
        isDevMode={isDevMode}
        onBack={() => {
          window.location.href = introUrl;
        }}
      />
    </>
  );
}
