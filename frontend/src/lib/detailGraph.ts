/**
 * HARU 건강요약카드(S-02-03) 세부 검진 항목 상세 게이지 그래프 데이터 산출 모듈
 * - 세부 검진 항목에서 핵심 주요 지표로 재배치된 12개 항목의 게이지 바, 기준선, 라벨 및 마커 위치 산출
 * - 기존 혈당/콜레스테롤 게이지 바 디자인 및 색상 표준 준수:
 *   - 정상: bg-[#2E9E6B]
 *   - 경계: bg-[#D98A0B]
 *   - 주의: bg-[#E0533D]
 */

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

export interface GraphSegment {
  percent: number; // 너비 비율 (%)
  color: string; // Tailwind bg 클래스
  title?: string;
}

export interface GraphCutoff {
  positionPercent: number; // 바 전체 기준 % 위치
  label: string; // 기준선 수치 라벨 (e.g. '90', '130')
}

export interface DetailGraphData {
  markerPos: number; // 0 ~ 100 사이의 % 위치
  markerLabel: string; // 툴팁 표시 텍스트 (e.g. '86', '약양성')
  segments: GraphSegment[];
  cutoffs: GraphCutoff[];
  labels: string[]; // 바 하단 단계 명칭 (e.g. ['정상', '경계', '주의'])
}

/**
 * 12개 세부 검진 항목 게이지 그래프 데이터 산출 순수 함수
 * @param item 세부 검진 항목
 * @param fallbackGender 성별 정보 부재 시 사용할 기본 성별 (e.g. 'M', 'F')
 * @returns 그래프 데이터 또는 계산 불가 시 null (텍스트 행으로 안전 fallback)
 */
export function getDetailItemGraphData(
  item: DetailItem,
  fallbackGender?: string | null
): DetailGraphData | null {
  const rawName = item.name.trim();
  const rawVal = item.value.trim();

  // 성별 식별 (item.gender 우선, fallbackGender 보조)
  const gStr = (item.gender || fallbackGender || '').toUpperCase();
  const gender: 'M' | 'F' | null =
    gStr.includes('M') || gStr.includes('남')
      ? 'M'
      : gStr.includes('F') || gStr.includes('여')
      ? 'F'
      : null;

  // 12. 요단백 (정성 지표: 음성, 약양성, 양성)
  if (rawName.includes('요단백') || rawName.includes('단백뇨')) {
    if (!rawVal) {
      return null;
    }

    let markerPos: number | null = null;
    const lowerVal = rawVal.toLowerCase();
    const evalStr = (item.evaluation || '').trim();

    // 1. 기존 데이터 변환(apiAdapter)에서 확정된 판정 결과 우선 재사용
    if (evalStr) {
      if (evalStr.includes('경계') || evalStr.includes('약양성')) {
        markerPos = 50.5;
      } else if (evalStr.includes('정상') && !evalStr.includes('비정상')) {
        markerPos = 17;
      } else if (evalStr.includes('양성') || evalStr.includes('주의')) {
        markerPos = 83.5;
      }
    }

    // 2. 값(value) 기반 정밀 판정 (기존 판정 결과 부재 시 또는 직접 판별 시)
    // 순서 주의:
    // - 경계 영역(약양성, +-, ±, trace)을 양성(+ 관련)보다 먼저 검사
    // - 정상 영역(음성, -, 0, negative) 검사
    // - 양성 영역(양성, positive, 1+, 2+, 3+, +) 검사
    if (markerPos === null) {
      if (
        lowerVal === '±' ||
        lowerVal === '+-' ||
        lowerVal.includes('약양성') ||
        lowerVal.includes('±') ||
        lowerVal.includes('+-') ||
        lowerVal === 'trace' ||
        lowerVal.includes('trace') ||
        lowerVal.includes('경계')
      ) {
        markerPos = 50.5;
      } else if (
        ['음성', '-', '0', 'negative'].includes(lowerVal) ||
        lowerVal.includes('음성') ||
        lowerVal.includes('negative')
      ) {
        markerPos = 17;
      } else if (
        lowerVal.includes('양성') ||
        lowerVal.includes('positive') ||
        lowerVal.includes('+')
      ) {
        markerPos = 83.5;
      }
    }

    // 인식할 수 없거나 결측값인 경우 null 반환 (임의로 양성 처리 금지)
    if (markerPos === null) {
      return null;
    }

    return {
      markerPos,
      markerLabel: rawVal,
      segments: [
        { percent: 34, color: 'bg-[#2E9E6B]', title: '정상 (음성)' },
        { percent: 33, color: 'bg-[#D98A0B]', title: '경계 (약양성/±)' },
        { percent: 33, color: 'bg-[#E0533D]', title: '주의 (양성/+)' },
      ],
      cutoffs: [],
      labels: ['음성', '약양성', '양성'],
    };
  }

  // 수치형 지표 파싱
  const numVal = parseFloat(rawVal.replace(/[^0-9.]/g, ''));
  if (isNaN(numVal)) {
    return null;
  }

  // 1. 체질량지수 (BMI): 4구간 양방향 (저체중/경계 -> 정상 -> 과체중/경계 -> 비만/주의)
  if (rawName.includes('BMI') || rawName.includes('체질량지수')) {
    let markerPos: number;
    if (numVal < 18.5) {
      markerPos = Math.max(3, Math.min(18, ((numVal - 14) / (18.5 - 14)) * 20));
    } else if (numVal < 23) {
      markerPos = 20 + ((numVal - 18.5) / (23 - 18.5)) * 30;
    } else if (numVal < 30) {
      markerPos = 50 + ((numVal - 23) / (30 - 23)) * 30;
    } else {
      markerPos = 80 + Math.min(17, Math.max(2, ((numVal - 30) / (40 - 30)) * 20));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 20, color: 'bg-[#D98A0B]', title: '저체중 (경계, <18.5)' },
        { percent: 30, color: 'bg-[#2E9E6B]', title: '정상 (18.5~22.9)' },
        { percent: 30, color: 'bg-[#D98A0B]', title: '전단계 (경계, 23.0~29.9)' },
        { percent: 20, color: 'bg-[#E0533D]', title: '비만 (주의, >=30.0)' },
      ],
      cutoffs: [
        { positionPercent: 20, label: '18.5' },
        { positionPercent: 50, label: '23' },
        { positionPercent: 80, label: '30' },
      ],
      labels: ['저체중', '정상', '전단계', '비만'],
    };
  }

  // 2. 허리둘레: 성별 기준 분기 (남성 90, 여성 85)
  if (rawName.includes('허리둘레')) {
    if (!gender) return null;
    const cutoff = gender === 'M' ? 90 : 85;
    let markerPos: number;
    if (numVal < cutoff) {
      const minVal = cutoff - 20;
      markerPos = Math.max(5, Math.min(46, ((numVal - minVal) / (cutoff - minVal)) * 50));
    } else {
      const maxVal = cutoff + 20;
      markerPos = 50 + Math.min(45, Math.max(4, ((numVal - cutoff) / (maxVal - cutoff)) * 50));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 50, color: 'bg-[#2E9E6B]', title: `정상 (<${cutoff})` },
        { percent: 50, color: 'bg-[#D98A0B]', title: `경계 (>=${cutoff})` },
      ],
      cutoffs: [{ positionPercent: 50, label: String(cutoff) }],
      labels: ['정상', '경계'],
    };
  }

  // 3. 혈색소: 3구간 양방향 (남성 13.0~16.5, 여성 12.0~15.5)
  if (rawName.includes('혈색소') || rawName.includes('헤모글로빈')) {
    if (!gender) return null;
    const minCutoff = gender === 'M' ? 13.0 : 12.0;
    const maxCutoff = gender === 'M' ? 16.5 : 15.5;
    let markerPos: number;
    if (numVal < minCutoff) {
      const minVal = minCutoff - 4;
      markerPos = Math.max(4, Math.min(22, ((numVal - minVal) / (minCutoff - minVal)) * 25));
    } else if (numVal <= maxCutoff) {
      markerPos = 25 + ((numVal - minCutoff) / (maxCutoff - minCutoff)) * 50;
    } else {
      const maxVal = maxCutoff + 4;
      markerPos = 75 + Math.min(21, Math.max(3, ((numVal - maxCutoff) / (maxVal - maxCutoff)) * 25));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 25, color: 'bg-[#D98A0B]', title: `낮음 (경계, <${minCutoff})` },
        { percent: 50, color: 'bg-[#2E9E6B]', title: `정상 (${minCutoff}~${maxCutoff})` },
        { percent: 25, color: 'bg-[#D98A0B]', title: `높음 (경계, >${maxCutoff})` },
      ],
      cutoffs: [
        { positionPercent: 25, label: String(minCutoff) },
        { positionPercent: 75, label: String(maxCutoff) },
      ],
      labels: ['낮음', '정상', '높음'],
    };
  }

  // 4. HDL 콜레스테롤: 역방향 (정상 >=60, 경계 40~59, 주의 <40)
  if (rawName.includes('HDL')) {
    let markerPos: number;
    if (numVal >= 60) {
      markerPos = 42 - Math.min(36, Math.max(3, ((numVal - 60) / (90 - 60)) * 36));
    } else if (numVal >= 40) {
      markerPos = 42 + ((60 - numVal) / (60 - 40)) * 30;
    } else {
      markerPos = 72 + Math.min(24, Math.max(3, ((40 - numVal) / (40 - 20)) * 24));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 42, color: 'bg-[#2E9E6B]', title: '정상 (>=60)' },
        { percent: 30, color: 'bg-[#D98A0B]', title: '경계 (40~59)' },
        { percent: 28, color: 'bg-[#E0533D]', title: '주의 (<40)' },
      ],
      cutoffs: [
        { positionPercent: 42, label: '60' },
        { positionPercent: 72, label: '40' },
      ],
      labels: ['정상', '경계', '주의'],
    };
  }

  // 5. LDL 콜레스테롤: 순방향 3구간 (정상 <130, 경계 130~159, 주의 >=160)
  if (rawName.includes('LDL')) {
    let markerPos: number;
    if (numVal < 130) {
      markerPos = Math.max(5, Math.min(39, ((numVal - 70) / (130 - 70)) * 42));
    } else if (numVal < 160) {
      markerPos = 42 + ((numVal - 130) / (160 - 130)) * 30;
    } else {
      markerPos = 72 + Math.min(24, Math.max(3, ((numVal - 160) / (220 - 160)) * 28));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 42, color: 'bg-[#2E9E6B]', title: '정상 (<130)' },
        { percent: 30, color: 'bg-[#D98A0B]', title: '경계 (130~159)' },
        { percent: 28, color: 'bg-[#E0533D]', title: '주의 (>=160)' },
      ],
      cutoffs: [
        { positionPercent: 42, label: '130' },
        { positionPercent: 72, label: '160' },
      ],
      labels: ['정상', '경계', '주의'],
    };
  }

  // 6. 중성지방: 순방향 3구간 (정상 <150, 경계 150~199, 주의 >=200)
  if (rawName.includes('중성지방') || rawName.includes('트리글리세라이드')) {
    let markerPos: number;
    if (numVal < 150) {
      markerPos = Math.max(5, Math.min(39, ((numVal - 50) / (150 - 50)) * 42));
    } else if (numVal < 200) {
      markerPos = 42 + ((numVal - 150) / (200 - 150)) * 30;
    } else {
      markerPos = 72 + Math.min(24, Math.max(3, ((numVal - 200) / (350 - 200)) * 28));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 42, color: 'bg-[#2E9E6B]', title: '정상 (<150)' },
        { percent: 30, color: 'bg-[#D98A0B]', title: '경계 (150~199)' },
        { percent: 28, color: 'bg-[#E0533D]', title: '주의 (>=200)' },
      ],
      cutoffs: [
        { positionPercent: 42, label: '150' },
        { positionPercent: 72, label: '200' },
      ],
      labels: ['정상', '경계', '주의'],
    };
  }

  // 7. AST: 2구간 (정상 <=40, 경계 >40)
  if (rawName.includes('AST') || rawName.includes('SGOT')) {
    let markerPos: number;
    if (numVal <= 40) {
      markerPos = Math.max(5, Math.min(46, ((numVal - 10) / (40 - 10)) * 50));
    } else {
      markerPos = 50 + Math.min(45, Math.max(4, ((numVal - 40) / (100 - 40)) * 50));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 50, color: 'bg-[#2E9E6B]', title: '정상 (<=40)' },
        { percent: 50, color: 'bg-[#D98A0B]', title: '경계 (>40)' },
      ],
      cutoffs: [{ positionPercent: 50, label: '40' }],
      labels: ['정상', '경계'],
    };
  }

  // 8. ALT: 2구간 (정상 <=35, 경계 >35)
  if (rawName.includes('ALT') || rawName.includes('SGPT')) {
    let markerPos: number;
    if (numVal <= 35) {
      markerPos = Math.max(5, Math.min(46, ((numVal - 10) / (35 - 10)) * 50));
    } else {
      markerPos = 50 + Math.min(45, Math.max(4, ((numVal - 35) / (100 - 35)) * 50));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 50, color: 'bg-[#2E9E6B]', title: '정상 (<=35)' },
        { percent: 50, color: 'bg-[#D98A0B]', title: '경계 (>35)' },
      ],
      cutoffs: [{ positionPercent: 50, label: '35' }],
      labels: ['정상', '경계'],
    };
  }

  // 9. 감마지티피 (GGT): 성별 기준 분기 (남성 <=63, 여성 <=35)
  if (rawName.includes('감마지티피') || rawName.includes('GGT') || rawName.includes('GTP')) {
    if (!gender) return null;
    const cutoff = gender === 'M' ? 63 : 35;
    let markerPos: number;
    if (numVal <= cutoff) {
      markerPos = Math.max(5, Math.min(46, ((numVal - 10) / (cutoff - 10)) * 50));
    } else {
      markerPos = 50 + Math.min(45, Math.max(4, ((numVal - cutoff) / (cutoff * 2.5)) * 50));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 50, color: 'bg-[#2E9E6B]', title: `정상 (<=${cutoff})` },
        { percent: 50, color: 'bg-[#D98A0B]', title: `경계 (>${cutoff})` },
      ],
      cutoffs: [{ positionPercent: 50, label: String(cutoff) }],
      labels: ['정상', '경계'],
    };
  }

  // 10. 혈청크레아티닌: 2구간 (정상 <=cutoff, 경계 >cutoff)
  if (rawName.includes('크레아티닌')) {
    const cutoff = item.refMax || 1.5;
    let markerPos: number;
    if (numVal <= cutoff) {
      const minVal = cutoff * 0.4;
      markerPos = Math.max(5, Math.min(46, ((numVal - minVal) / (cutoff - minVal)) * 50));
    } else {
      const maxVal = cutoff * 2.0;
      markerPos = 50 + Math.min(45, Math.max(4, ((numVal - cutoff) / (maxVal - cutoff)) * 50));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 50, color: 'bg-[#2E9E6B]', title: `정상 (<=${cutoff})` },
        { percent: 50, color: 'bg-[#D98A0B]', title: `경계 (>${cutoff})` },
      ],
      cutoffs: [{ positionPercent: 50, label: String(cutoff) }],
      labels: ['정상', '경계'],
    };
  }

  // 11. 신사구체여과율 (eGFR): 역방향 3구간 (정상 >=90, 경계 60~89, 주의 <60)
  if (rawName.includes('사구체여과율') || rawName.includes('eGFR') || rawName.includes('GFR')) {
    let markerPos: number;
    if (numVal >= 90) {
      markerPos = 40 - Math.min(32, Math.max(3, ((numVal - 90) / (120 - 90)) * 32));
    } else if (numVal >= 60) {
      // 89 -> 40%, 60 -> 70%. eGFR 86: 40 + (4 / 30) * 30 = 44.0%
      markerPos = 40 + ((90 - numVal) / (90 - 60)) * 30;
    } else {
      markerPos = 70 + Math.min(25, Math.max(3, ((60 - numVal) / (60 - 15)) * 25));
    }

    return {
      markerPos,
      markerLabel: String(numVal),
      segments: [
        { percent: 40, color: 'bg-[#2E9E6B]', title: '정상 (>=90)' },
        { percent: 30, color: 'bg-[#D98A0B]', title: '경계 (60~89)' },
        { percent: 30, color: 'bg-[#E0533D]', title: '주의 (<60)' },
      ],
      cutoffs: [
        { positionPercent: 40, label: '90' },
        { positionPercent: 70, label: '60' },
      ],
      labels: ['정상', '경계', '주의'],
    };
  }

  return null;
}
