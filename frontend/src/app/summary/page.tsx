'use client';

import React, { useState, useEffect, useCallback } from 'react';
import { useRouter } from 'next/navigation';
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
    process.env.NEXT_PUBLIC_INTRO_URL || 'http://localhost:5001'
  );

  useEffect(() => {
    const isDev =
      process.env.NODE_ENV !== 'production' ||
      window.location.hostname === 'localhost' ||
      window.location.hostname === '127.0.0.1';
    setIsDevMode(isDev);
    if (!process.env.NEXT_PUBLIC_INTRO_URL && typeof window !== 'undefined') {
      if (!isDev) {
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
      // URL 쿼리의 user_id 또는 스토리지/쿠키 세션 확인 및 동기화
      let effectiveUserId: string | null = null;
      if (typeof window !== 'undefined') {
        const searchParams = new URLSearchParams(window.location.search);
        effectiveUserId = searchParams.get('user_id');
        if (effectiveUserId) {
          sessionStorage.setItem('haru_user_id', effectiveUserId);
          localStorage.setItem('haru_user_id', effectiveUserId);
        } else {
          effectiveUserId =
            sessionStorage.getItem('haru_user_id') ||
            localStorage.getItem('haru_user_id');
        }
      }

      const headers: Record<string, string> = {};
      if (effectiveUserId) {
        headers['X-User-ID'] = effectiveUserId;
      }

      const fetchUrl = effectiveUserId
        ? `/api/auth/me?user_id=${encodeURIComponent(effectiveUserId)}`
        : '/api/auth/me';

      const res = await fetch(fetchUrl, {
        cache: 'no-store',
        credentials: 'include',
        headers,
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
        setSummaryError('본인인증이 필요하거나 세션이 만료되었습니다.');
        setSummaryData(null);
        setDetailItems(null);
        return;
      }

      if (typeof window !== 'undefined' && authData.user.user_id) {
        sessionStorage.setItem('haru_user_id', authData.user.user_id);
        localStorage.setItem('haru_user_id', authData.user.user_id);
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
      const mappedDetails = convertFlaskRecordToDetailItems(healthRecord.record);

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
      }
      await fetch('/api/auth/logout', { method: 'POST', credentials: 'include' });
    } catch {
      // ignore
    }
    window.location.href = introUrl;
  };

  const handleDevResetUser = async () => {
    try {
      let activeUserId: string | null = null;
      if (typeof window !== 'undefined') {
        activeUserId =
          sessionStorage.getItem('haru_user_id') ||
          localStorage.getItem('haru_user_id');
      }

      const headers: Record<string, string> = {
        'Content-Type': 'application/json',
      };
      if (activeUserId) {
        headers['X-User-ID'] = activeUserId;
      }

      const res = await fetch('/api/dev/reset-user', {
        method: 'POST',
        credentials: 'include',
        headers,
        body: JSON.stringify(activeUserId ? { user_id: activeUserId } : {}),
      });

      const data = await res.json().catch(() => null);

      if (res.ok && data?.success) {
        if (typeof window !== 'undefined') {
          sessionStorage.removeItem('haru_user_id');
          localStorage.removeItem('haru_user_id');
          sessionStorage.removeItem('haru_registration_id');
          localStorage.removeItem('haru_registration_id');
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

  const handleDeleteData = async () => {
    if (confirm('검진 기록을 삭제하고 초기 화면으로 돌아가시겠습니까?')) {
      try {
        await fetch('/api/dev/reset', { method: 'POST' });
      } catch {
        // ignore
      }
      window.location.href = introUrl;
    }
  };

  return (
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
      onDeleteData={handleDeleteData}
      onBack={() => {
        window.location.href = introUrl;
      }}
    />
  );
}
