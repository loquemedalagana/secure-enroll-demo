import { NextResponse, type NextRequest } from 'next/server';
import { requestApi } from '@/lib/api';
import { REFRESH_COOKIE, SESSION_COOKIE, readTokens, setTokenCookies } from '@/lib/session';

// 미들웨어는 session 쿠키가 있으면 요청을 그대로 넘긴다. access token은 API가 검증한다(lib/auth.ts의 getSession()).
// session 쿠키가 없고 refresh 쿠키가 있으면, 미들웨어는 API에 POST /auth/refresh를 보내 refresh token을 교체한다.
export async function middleware(req: NextRequest) {
  if (req.cookies.get(SESSION_COOKIE)?.value) return NextResponse.next();

  const refreshToken = req.cookies.get(REFRESH_COOKIE)?.value;
  if (!refreshToken) return deny(req);

  const refreshed = await requestApi('/auth/refresh', { method: 'POST', body: { refreshToken } });
  const tokens = refreshed.status === 200 ? readTokens(refreshed.body) : null;
  if (!tokens) {
    const res = deny(req);
    // API가 401로 응답하면 refresh 쿠키를 지우지 않는다. 탭 두 개가 같은 refresh token을 보내 한 탭이 유예 시간의 401을 받으면,
    // 이 응답이 다른 탭이 받은 새 refresh 쿠키보다 늦게 도착해 그 쿠키를 지울 수 있기 때문이다.
    // 그 밖의 실패(400, 404, 5xx, requestApi의 502, 형식이 다른 200)에는 refresh 쿠키를 지운다.
    // API가 교체한 뒤에 응답이 도착하지 않았을 수 있고, 유예 시간이 지난 뒤에 같은 refresh token을 다시 보내면 API는 재사용으로 판단한다.
    if (refreshed.status !== 401) res.cookies.set(REFRESH_COOKIE, '', { path: '/', maxAge: 0 });
    return res;
  }

  // Route Handler와 서버 컴포넌트가 이 요청에서 새 access token을 읽도록, 요청의 Cookie 헤더에서 session과 refresh의 값을 바꾼다.
  const headers = new Headers(req.headers);
  headers.set('cookie', replaceTokenCookies(req.headers.get('cookie') ?? '', tokens.token, tokens.refreshToken));
  const res = NextResponse.next({ request: { headers } });
  setTokenCookies(res, tokens);
  return res;
}

// 화면을 요청했으면 /login으로 이동시키고, /api/ 경로를 요청했으면 401로 응답한다.
function deny(req: NextRequest): NextResponse {
  if (req.nextUrl.pathname.startsWith('/api/')) {
    return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  }
  return NextResponse.redirect(new URL('/login', req.url));
}

// Cookie 헤더에서 session과 refresh를 지우고 새 값을 붙인다. 다른 쿠키는 그대로 둔다.
function replaceTokenCookies(cookie: string, token: string, refreshToken: string): string {
  const others = cookie
    .split(';')
    .map((part) => part.trim())
    .filter((part) => part && ![SESSION_COOKIE, REFRESH_COOKIE].includes(part.split('=')[0]));
  return [...others, `${SESSION_COOKIE}=${token}`, `${REFRESH_COOKIE}=${refreshToken}`].join('; ');
}

export const config = {
  matcher: ['/admin/:path*', '/api/admin/:path*', '/enrollments/:path*', '/api/enrollments/:path*', '/courses/:path*'],
};
