import { NextResponse } from 'next/server';
import { requestApi } from '@/lib/api';
import { rejectByContentType, rejectByOrigin } from '@/lib/csrf';
import { readTokens, setCsrfCookie, setTokenCookies, type Tokens } from '@/lib/session';

export async function POST(req: Request) {
  // 로그인 CSRF 방어: 다른 사이트의 폼은 application/json request body를 보낼 수 없다(보내려면 CORS 사전 요청이 필요).
  const rejected = rejectByContentType(req) ?? rejectByOrigin(req);
  if (rejected) return rejected;

  const body = await req.json().catch(() => null);
  if (typeof body?.username !== 'string' || typeof body?.password !== 'string') {
    return NextResponse.json({ error: 'invalid credentials' }, { status: 401 });
  }

  // Next.js 서버는 아이디와 비밀번호를 직접 확인하지 않고 API에 POST /auth/login으로 보낸다.
  const login = await requestApi<Tokens & { csrfToken?: unknown }>('/auth/login', {
    method: 'POST',
    body: { username: body.username, password: body.password },
  });
  // API가 400(입력값 검증 실패)이나 401(존재하지 않는 아이디, 잘못 입력한 비밀번호)로 응답하면 Next.js 서버는 401로 응답한다.
  if (login.status === 400 || login.status === 401) {
    return NextResponse.json({ error: 'invalid credentials' }, { status: 401 });
  }
  const tokens = login.status === 200 ? readTokens(login.body) : null;
  const csrfToken = login.body?.csrfToken;
  if (!tokens || typeof csrfToken !== 'string') {
    return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
  }

  // 로그인 화면은 응답의 role로 이동할 화면을 정한다. Next.js 서버는 role을 API의 GET /auth/me 응답에서 읽는다.
  const me = await requestApi<{ role: string }>('/auth/me', { token: tokens.token });
  const role = me.body?.role;
  if (me.status !== 200 || typeof role !== 'string') {
    return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
  }

  // Next.js 서버는 API가 발급한 access token이 포함된 쿠키(session)와 refresh token이 포함된 쿠키(refresh)를 설정한다.
  const res = NextResponse.json({ ok: true, role });
  setTokenCookies(res, tokens);
  // API가 로그인 응답에 포함한 CSRF token은 csrf 쿠키에 둔다.
  setCsrfCookie(res, csrfToken, tokens.refreshTokenExpiresIn);
  return res;
}
