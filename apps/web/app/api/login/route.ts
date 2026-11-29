import { NextResponse } from 'next/server';
import { requestApi } from '@/lib/api';
import { SESSION_COOKIE } from '@/lib/session';

// Origin 헤더가 있으면 Origin의 host가 요청의 Host 헤더와 같은지 비교한다. 브라우저는 교차 출처 POST 요청에 Origin 헤더를 붙인다.
function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false; // "null" 등 해석할 수 없는 Origin은 거부
  }
}

export async function POST(req: Request) {
  // 로그인 CSRF 방어: 다른 사이트의 폼은 application/json request body를 보낼 수 없다(보내려면 CORS 사전 요청이 필요).
  const type = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return NextResponse.json({ error: 'unsupported media type' }, { status: 415 });
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });

  const body = await req.json().catch(() => null);
  if (typeof body?.username !== 'string' || typeof body?.password !== 'string') {
    return NextResponse.json({ error: 'invalid credentials' }, { status: 401 });
  }

  // Next.js 서버는 아이디와 비밀번호를 직접 확인하지 않고 API에 POST /auth/login으로 보낸다.
  const login = await requestApi<{ token: string }>('/auth/login', {
    method: 'POST',
    body: { username: body.username, password: body.password },
  });
  // API가 400(입력값 검증 실패)이나 401(존재하지 않는 아이디, 잘못 입력한 비밀번호)로 응답하면 Next.js 서버는 401로 응답한다.
  if (login.status === 400 || login.status === 401) {
    return NextResponse.json({ error: 'invalid credentials' }, { status: 401 });
  }
  const token = login.body?.token;
  if (login.status !== 200 || typeof token !== 'string') {
    return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
  }

  // 로그인 화면은 응답의 role로 이동할 화면을 정한다. Next.js 서버는 role을 API의 GET /auth/me 응답에서 읽는다.
  const me = await requestApi<{ role: string }>('/auth/me', { token });
  const role = me.body?.role;
  if (me.status !== 200 || typeof role !== 'string') {
    return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
  }

  // Next.js 서버는 API가 발급한 토큰이 포함된 쿠키(session)를 설정한다.
  const res = NextResponse.json({ ok: true, role, token });
  res.cookies.set(SESSION_COOKIE, token, {
    httpOnly: true,
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 60 * 60,
  });
  return res;
}
