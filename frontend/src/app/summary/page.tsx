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

// Standard S-02-03 fallback evaluation values (기본 디자인 원형 및 미인증 프리뷰용)
const DEFAULT_SUMMARY_DATA: SummaryCardData = evaluateIndicators({
  bpSystolic: 138,
  bpDiastolic: 86,
  fastingGlucose: 105,
  totalChol: 180,
  checkupDate: '2026.11.16',
  orgName: 'OO의원',
  evaluation: '정상B(경계)',
});

// Standard S-03 detail examination items (기본 상세 항목)
const DEFAULT_DETAIL_ITEMS: DetailItem[] = [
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

export default function SummaryPage() {
  const router = useRouter();

  // S-02 summary state
  const [loadingSummary, setLoadingSummary] = useState(true);
  const [summaryError, setSummaryError] = useState<string | null>(null);
  const [summaryData, setSummaryData] = useState<SummaryCardData | null>(DEFAULT_SUMMARY_DATA);

  // S-03 detail section state (기본 펼침 유지)
  const [detailExpanded, setDetailExpanded] = useState(true);
  const [loadingDetail, setLoadingDetail] = useState(false);
  const [detailError, setDetailError] = useState<string | null>(null);
  const [detailItems, setDetailItems] = useState<DetailItem[] | null>(DEFAULT_DETAIL_ITEMS);

  // Load S-02 Summary data from Flask backend (/api/auth/me)
  const fetchSummary = useCallback(async () => {
    setLoadingSummary(true);
    setSummaryError(null);
    try {
      // URL 쿼리의 user_id 또는 세션 확인
      const searchParams = new URLSearchParams(window.location.search);
      const queryUserId = searchParams.get('user_id');
      const fetchUrl = queryUserId
        ? `/api/auth/me?user_id=${encodeURIComponent(queryUserId)}`
        : '/api/auth/me';

      const res = await fetch(fetchUrl, { cache: 'no-store' });
      if (!res.ok) {
        // 실제 사용자가 조회 중 오류가 발생한 경우 가상 데이터를 노출하지 않고 오류 상태를 명확히 안내
        if (queryUserId) {
          if (res.status === 401) {
            setSummaryError('인증 세션이 만료되었습니다. 다시 로그인해 주세요.');
          } else if (res.status === 404) {
            setSummaryError('회원 또는 건강검진 정보를 찾을 수 없습니다.');
          } else {
            setSummaryError('건강검진 정보를 불러오는 중 서버 오류가 발생했습니다.');
          }
          setSummaryData(null);
          setDetailItems(null);
          return;
        }
        // user_id가 없는 순수 디자인 프리뷰/개발 환경인 경우 기본 표준 화면 제공
        setSummaryData(DEFAULT_SUMMARY_DATA);
        setDetailItems(DEFAULT_DETAIL_ITEMS);
        return;
      }

      const authData: FlaskAuthMeResponse = await res.json();

      if (!authData.authenticated || !authData.user) {
        if (queryUserId) {
          setSummaryError('로그인이 필요하거나 본인인증 세션이 유효하지 않습니다.');
          setSummaryData(null);
          setDetailItems(null);
          return;
        }
        // 미로그인 상태의 디자인 프리뷰 모드
        setSummaryData(DEFAULT_SUMMARY_DATA);
        setDetailItems(DEFAULT_DETAIL_ITEMS);
        return;
      }

      const healthRecord = authData.health_record;
      if (!healthRecord || healthRecord.is_empty_result || !healthRecord.record) {
        // 검진 기록이 없거나 0건인 경우 (가상 수치 노출 방지)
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

      // 정상 검진 기록 매핑
      const mappedSummary = convertFlaskRecordToSummary(healthRecord.record);
      const mappedDetails = convertFlaskRecordToDetailItems(healthRecord.record);

      setSummaryData(mappedSummary);
      setDetailItems(mappedDetails.length > 0 ? mappedDetails : DEFAULT_DETAIL_ITEMS);
    } catch {
      // 네트워크 통신 예외 발생 시
      const searchParams = new URLSearchParams(window.location.search);
      if (searchParams.get('user_id')) {
        setSummaryError('네트워크 연결 오류가 발생했습니다. 인터넷 연결을 확인한 후 다시 시도해 주세요.');
        setSummaryData(null);
        setDetailItems(null);
      } else {
        setSummaryData(DEFAULT_SUMMARY_DATA);
        setDetailItems(DEFAULT_DETAIL_ITEMS);
      }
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

  const introUrl = process.env.NEXT_PUBLIC_INTRO_URL || 'http://localhost:5001';

  const handleLogout = async () => {
    try {
      await fetch('/api/auth/logout', { method: 'POST' });
    } catch {
      // ignore
    }
    // 온보딩 시작 페이지로 이동
    window.location.href = introUrl;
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
      onDeleteData={handleDeleteData}
      onBack={() => {
        window.location.href = introUrl;
      }}
    />
  );
}
