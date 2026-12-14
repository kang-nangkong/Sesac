import test from 'node:test';
import assert from 'node:assert/strict';
import fs from 'node:fs';
import path from 'node:path';

const summaryViewPath = path.resolve('src/components/SummaryCardView.tsx');
const layoutPath = path.resolve('src/app/layout.tsx');

test('상단 메뉴바 고정 및 레이아웃 요구사항 검증', async (t) => {
  const summaryViewContent = fs.readFileSync(summaryViewPath, 'utf8');
  const layoutContent = fs.readFileSync(layoutPath, 'utf8');

  await t.test('1. top_navigation_bar: 왼쪽 햄버거 버튼과 가운데 건강요약 제목 한 줄 묶음 및 fixed 고정', () => {
    // top_navigation_bar id 및 class 확인
    assert.match(summaryViewContent, /id="top_navigation_bar"/);
    assert.match(summaryViewContent, /className=\{`top_navigation_bar fixed top-0 inset-x-0 mx-auto z-30/);

    // 왼쪽 햄버거 버튼 존재 확인
    assert.match(summaryViewContent, /aria-label="메뉴 열기"/);
    assert.match(summaryViewContent, /setIsDrawerOpen\(true\)/);

    // 가운데 건강요약 제목 확인
    assert.match(summaryViewContent, /<h1 className="text-\[17px\] font-bold text-\[#1A1A1A\] tracking-tight">건강요약<\/h1>/);
  });

  await t.test('2. 세로 스크롤 영역: health_summary_card -> key_health_metrics -> health_checkup_details 순서 배치', () => {
    // health_summary_card 영역
    assert.match(summaryViewContent, /id="health_summary_card"/);
    assert.match(summaryViewContent, /className="health_summary_card/);
    assert.match(summaryViewContent, /스크롤하여 확인/);

    // key_health_metrics 영역
    assert.match(summaryViewContent, /id="key_health_metrics"/);
    assert.match(summaryViewContent, /className="key_health_metrics/);
    assert.match(summaryViewContent, /핵심 주요 지표/);

    // health_checkup_details 영역
    assert.match(summaryViewContent, /id="health_checkup_details"/);
    assert.match(summaryViewContent, /className="health_checkup_details/);
    assert.match(summaryViewContent, /세부 검진 항목/);

    // 순서 검증 (위에서 아래로 순차 배치)
    const topNavIndex = summaryViewContent.indexOf('id="top_navigation_bar"');
    const heroCardIndex = summaryViewContent.indexOf('id="health_summary_card"');
    const metricsIndex = summaryViewContent.indexOf('id="key_health_metrics"');
    const detailsIndex = summaryViewContent.indexOf('id="health_checkup_details"');

    assert.ok(topNavIndex < heroCardIndex, 'top_navigation_bar must precede health_summary_card');
    assert.ok(heroCardIndex < metricsIndex, 'health_summary_card must precede key_health_metrics');
    assert.ok(metricsIndex < detailsIndex, 'key_health_metrics must precede health_checkup_details');
  });

  await t.test('3. 스크롤 중 배경색 적용: isScrolled 상태에 따라 아래 콘텐츠와 글자가 겹쳐 보이지 않게 처리', () => {
    // scroll 이벤트 리스너 등록 확인
    assert.match(summaryViewContent, /window\.addEventListener\('scroll', handleScroll/);
    assert.match(summaryViewContent, /setIsScrolled\(window\.scrollY > 10\)/);

    // 스크롤 시 불투명 배경색 적용 (bg-white) 및 비스크롤 시 hero 카드와 일치 (bg-[#EAF5EF])
    assert.match(summaryViewContent, /isScrolled\s*\?\s*'bg-white shadow-\[0_2px_8px_rgba\(0,0,0,0\.06\)\]'/);
    assert.match(summaryViewContent, /:\s*'bg-\[#EAF5EF\]'/);
  });

  await t.test('4. 모바일 상단 안전 영역 및 첫 화면 메뉴바-카드 겹침 방지, 햄버거 메뉴 동작', () => {
    // 모바일 상단 안전 영역(safe-area-inset-top) 반영 확인
    const css = fs.readFileSync('src/app/globals.css', 'utf8');
    assert.match(summaryViewContent, /paddingTop: 'var\(--summary-inset\)'/);
    assert.match(summaryViewContent, /summary-nav-space shrink-0/);
    assert.match(css, /--summary-inset:\s*max\(env\(safe-area-inset-top, 0px\), 12px\)/);
    assert.match(layoutContent, /viewportFit:\s*'cover'/);

    // 최상위 컨테이너 overflow-x-clip으로 fixed 스크롤 정상 동작 보장
    assert.match(summaryViewContent, /overflow-x-clip/);

    // 햄버거 메뉴 열기 및 드로어에서 세부 검진 항목 이동 연동
    assert.match(summaryViewContent, /document\.getElementById\('health_checkup_details'\)/);
  });
});

test('개발 시나리오와 실제 로그인한 사용자 화면을 분리한다', () => {
  const gate = fs.readFileSync('src/app/dev/summary-card/page.tsx', 'utf8');
  const preview = fs.readFileSync('src/app/dev/summary-card/Preview.tsx', 'utf8');
  const live = fs.readFileSync('src/app/summary/page.tsx', 'utf8');
  assert.match(gate, /NODE_ENV !== 'development'\) notFound\(\)/);
  assert.match(preview, /href="\/summary"/);
  assert.doesNotMatch(preview, /fetch\(|localStorage|sessionStorage/);
  assert.match(live, /fetch\('\/api\/auth\/me'/);
  assert.doesNotMatch(live, /user_id|X-User-ID|\/api\/dev\/reset/);
});
