import { NextRequest, NextResponse } from 'next/server';

const backend = (process.env.BACKEND_INTERNAL_URL || 'http://127.0.0.1:5001').replace(/\/$/, '');
const chatbot = (process.env.CHATBOT_INTERNAL_URL || 'http://127.0.0.1:8080').replace(/\/$/, '');

export async function POST(request: NextRequest) {
  try {
    const body = await request.json();
    if (typeof body.message !== 'string' || !body.message.trim() || body.message.length > 2000) {
      return NextResponse.json({ error: '질문을 확인해 주세요.' }, { status: 400 });
    }

    const authResponse = await fetch(`${backend}/api/auth/me`, {
      headers: { cookie: request.headers.get('cookie') || '' },
      cache: 'no-store',
    });
    if (!authResponse.ok) throw new Error('auth unavailable');
    const auth = await authResponse.json();
    if (!auth.authenticated || !auth.user) {
      return NextResponse.json({ error: '로그인이 필요합니다.' }, { status: 401 });
    }

    const record = auth.health_record?.is_empty_result ? null : auth.health_record?.record;
    const useCheckup = Boolean(body.context?.useCheckup && auth.user.ai_personalization_agreed && record);
    const fields = [
      ['수축기 혈압', 'systolic', 'mmHg'],
      ['이완기 혈압', 'diastolic', 'mmHg'],
      ['공복혈당', 'fasting_blood_glucose', 'mg/dL'],
      ['총콜레스테롤', 'total_cholesterol', 'mg/dL'],
      ['HDL 콜레스테롤', 'hdl_cholesterol', 'mg/dL'],
      ['LDL 콜레스테롤', 'ldl_cholesterol', 'mg/dL'],
      ['중성지방', 'triglyceride', 'mg/dL'],
      ['체질량지수', 'bmi', 'kg/m²'],
    ] as const;
    const checkupData = useCheckup ? {
      date: record.checkup_date,
      overallJudgement: record.evaluations?.overall || '종합 판정 정보 없음',
      items: fields.filter(([, key]) => record[key] != null).map(([name, key, unit]) => ({
        name, value: record[key], unit,
      })),
    } : undefined;

    // 브라우저가 보낸 userId/checkupData는 전달하지 않는다.
    const reply = await fetch(`${chatbot}/api/chat`, {
      method: 'POST',
      headers: { 'Content-Type': 'application/json' },
      body: JSON.stringify({
        sessionId: typeof body.sessionId === 'string' ? body.sessionId.slice(0, 100) : '',
        message: body.message,
        history: Array.isArray(body.history) ? body.history.slice(-20) : [],
        context: { useCheckup, ...(checkupData ? { checkupData } : {}) },
      }),
      signal: AbortSignal.timeout(110000),
    });
    const data = await reply.json();
    return NextResponse.json(data, { status: reply.status });
  } catch {
    return NextResponse.json({ error: '답변을 불러오지 못했습니다.' }, { status: 502 });
  }
}
