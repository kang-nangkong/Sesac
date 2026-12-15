/*
 * 테스트용 목업 유저. 화면 상단 유저 선택(⌄)과 데스크톱 데모 패널에서 고를 수 있다.
 * checkup 형식은 서버(/api/chat)가 받는 context.checkupData 와 같다.
 * U002 는 haru-mock-mcp 의 U002 데이터 그대로. 나머지는 판정 유형별로 만든 예시 데이터.
 * 실제 앱에서는 이 파일 대신 로그인한 회원의 검진 조회 결과가 들어간다.
 * 판정(status): 정상A / 정상B(경계) / 질환의심  (국가건강검진 판정 표기)
 */
window.HARU_MOCK_USERS = [
  {
    userId: 'U001', sex: '여성', age: 34,
    summary: '모든 항목 정상',
    checkup: {
      date: '2025-11-03', overallJudgement: '정상A',
      items: [
        { name: '식전혈당(공복혈당)', value: 88, unit: 'mg/dL', status: '정상A' },
        { name: '수축기 혈압', value: 112, unit: 'mmHg', status: '정상A' },
        { name: '이완기 혈압', value: 72, unit: 'mmHg', status: '정상A' },
        { name: 'LDL 콜레스테롤', value: 96, unit: 'mg/dL', status: '정상A' },
        { name: 'HDL 콜레스테롤', value: 62, unit: 'mg/dL', status: '정상A' },
        { name: '중성지방', value: 78, unit: 'mg/dL', status: '정상A' },
        { name: '감마지티피(GGT)', value: 18, unit: 'U/L', status: '정상A' },
        { name: '허리둘레', value: 72, unit: 'cm', status: '정상A' },
        { name: '체질량지수(BMI)', value: 21.3, unit: 'kg/m²', status: '정상A' }
      ]
    }
  },
  {
    userId: 'U002', sex: '남성', age: 52,
    summary: '경계 항목 여러 개',
    checkup: {
      date: '2025-10-21', overallJudgement: '정상B(경계)',
      items: [
        { name: '식전혈당(공복혈당)', value: 118, unit: 'mg/dL', status: '정상B(경계)' },
        { name: '수축기 혈압', value: 134, unit: 'mmHg', status: '정상B(경계)' },
        { name: '이완기 혈압', value: 86, unit: 'mmHg', status: '정상B(경계)' },
        { name: 'LDL 콜레스테롤', value: 142, unit: 'mg/dL', status: '정상B(경계)' },
        { name: 'HDL 콜레스테롤', value: 41, unit: 'mg/dL', status: '정상A' },
        { name: '중성지방', value: 188, unit: 'mg/dL', status: '정상B(경계)' },
        { name: '감마지티피(GGT)', value: 72, unit: 'U/L', status: '정상B(경계)' },
        { name: '허리둘레', value: 93, unit: 'cm', status: '질환의심' },
        { name: '체질량지수(BMI)', value: 26.4, unit: 'kg/m²', status: '질환의심' }
      ]
    }
  },
  {
    userId: 'U003', sex: '남성', age: 61,
    summary: '혈당·혈압 질환의심',
    checkup: {
      date: '2025-08-14', overallJudgement: '질환의심',
      items: [
        { name: '식전혈당(공복혈당)', value: 132, unit: 'mg/dL', status: '질환의심' },
        { name: '수축기 혈압', value: 148, unit: 'mmHg', status: '질환의심' },
        { name: '이완기 혈압', value: 94, unit: 'mmHg', status: '질환의심' },
        { name: 'LDL 콜레스테롤', value: 168, unit: 'mg/dL', status: '질환의심' },
        { name: 'HDL 콜레스테롤', value: 38, unit: 'mg/dL', status: '질환의심' },
        { name: '중성지방', value: 236, unit: 'mg/dL', status: '질환의심' },
        { name: '감마지티피(GGT)', value: 58, unit: 'U/L', status: '정상B(경계)' },
        { name: '허리둘레', value: 98, unit: 'cm', status: '질환의심' },
        { name: '체질량지수(BMI)', value: 28.1, unit: 'kg/m²', status: '질환의심' }
      ]
    }
  },
  {
    userId: 'U004', sex: '여성', age: 45,
    summary: '빈혈 의심, 혈압 경계',
    checkup: {
      date: '2025-06-02', overallJudgement: '질환의심',
      items: [
        { name: '식전혈당(공복혈당)', value: 96, unit: 'mg/dL', status: '정상A' },
        { name: '수축기 혈압', value: 124, unit: 'mmHg', status: '정상B(경계)' },
        { name: '이완기 혈압', value: 82, unit: 'mmHg', status: '정상B(경계)' },
        { name: '혈색소', value: 11.2, unit: 'g/dL', status: '질환의심' },
        { name: 'LDL 콜레스테롤', value: 118, unit: 'mg/dL', status: '정상A' },
        { name: 'HDL 콜레스테롤', value: 55, unit: 'mg/dL', status: '정상A' },
        { name: '중성지방', value: 112, unit: 'mg/dL', status: '정상A' },
        { name: '허리둘레', value: 79, unit: 'cm', status: '정상A' },
        { name: '체질량지수(BMI)', value: 23.8, unit: 'kg/m²', status: '정상B(경계)' }
      ]
    }
  },
  {
    userId: 'U005', sex: '남성', age: 29,
    summary: '검진정보 없음',
    checkup: null      // 검진 조회 0건 → 동의 시트 없이 일반 챗봇
  }
];
