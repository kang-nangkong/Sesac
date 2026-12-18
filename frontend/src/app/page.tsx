'use client';

import { useEffect } from 'react';

export default function HomePage() {
  useEffect(() => {
    // 단일 포트 통합 환경: 루트(/)는 Flask 인트로 및 로그인 화면이 서빙됩니다.
    // 클라이언트 라우팅으로 진입한 경우 하드 네비게이션으로 인트로 화면을 로드합니다.
    window.location.href = '/';
  }, []);

  return null;
}

