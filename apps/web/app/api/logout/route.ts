import { NextResponse } from 'next/server';
import { cookies } from 'next/headers';
import { requestApi } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { rejectByContentType, rejectByCsrfToken, rejectByOrigin } from '@/lib/csrf';
import { CSRF_COOKIE, REFRESH_COOKIE, SESSION_COOKIE } from '@/lib/session';

// 로그아웃. 다른 사이트에서 시작된 요청이 사용자를 로그아웃시키지 못하도록 로그인 경로와 같은 CSRF 방어를 같은 순서(415, 403)로 확인한다.
// 이 경로는 미들웨어의 matcher에 없다. session 쿠키가 없어도 refresh 쿠키를 지울 수 있어야 하기 때문이다.
export async function POST(req: Request) {
  const rejected = rejectByContentType(req) ?? rejectByOrigin(req);
  if (rejected) return rejected;

  // session 쿠키의 access token이 유효하면 CSRF token도 확인한다(신청, 신청 취소와 같은 rejectByCsrfToken).
  // session 쿠키가 없거나 만료됐으면 CSRF token을 확인할 수 없으므로, Content-Type과 Origin 헤더만 확인하고 로그아웃한다.
  // 화면을 연 채로 session 쿠키의 Max-Age가 지나도 학생이 로그아웃할 수 있게 하기 위해서다.
  const session = await getSession();
  if (session) {
    const invalid = await rejectByCsrfToken(req, session.token);
    if (invalid) return invalid;
  }

  // Next.js 서버는 refresh 쿠키의 refresh token을 API의 POST /auth/logout에 보내 폐기한다.
  // API에 연결하지 못해도 세 쿠키는 지운다. 그 경우 refresh token은 만료될 때까지 API에서 유효하다.
  const refreshToken = cookies().get(REFRESH_COOKIE)?.value;
  if (refreshToken) await requestApi('/auth/logout', { method: 'POST', body: { refreshToken } });

  const res = new NextResponse(null, { status: 204 });
  res.cookies.set(SESSION_COOKIE, '', { path: '/', maxAge: 0 });
  res.cookies.set(REFRESH_COOKIE, '', { path: '/', maxAge: 0 });
  res.cookies.set(CSRF_COOKIE, '', { path: '/', maxAge: 0 });
  return res;
}
