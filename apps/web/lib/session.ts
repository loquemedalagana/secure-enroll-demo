import type { NextResponse } from 'next/server';

// session은 access token이 포함된 쿠키의 이름이다. access token은 API가 발급하고 검증한다. Next.js 서버에는 access token의 서명 키가 없다.
// refresh는 refresh token이 포함된 쿠키의 이름이다. Next.js 서버는 refresh token을 API의 POST /auth/refresh와 POST /auth/logout에 보낸다.
export type Role = 'student' | 'instructor' | 'admin';

export const SESSION_COOKIE = 'session';
export const REFRESH_COOKIE = 'refresh';
// csrf는 CSRF token이 포함된 쿠키의 이름이다. Next.js 서버는 화면을 만들 때 이 쿠키에서 CSRF token을 읽어 HTML에 넣는다.
export const CSRF_COOKIE = 'csrf';

// API의 POST /auth/login과 POST /auth/refresh가 200으로 응답할 때의 response body다.
export type Tokens = { token: string; expiresIn: number; refreshToken: string; refreshTokenExpiresIn: number };

// session 쿠키는 access token보다 SESSION_EARLY_SECONDS초 먼저 만료된다.
// 그래서 access token이 만료되기 전에 브라우저가 session 쿠키를 보내지 않고, 미들웨어가 refresh token으로 교체한다.
const SESSION_EARLY_SECONDS = 30;

// response body의 네 값이 모두 있고 형식이 맞으면 Tokens를 반환하고, 아니면 null을 반환한다.
export function readTokens(body: unknown): Tokens | null {
  const b = body as Partial<Tokens> | null;
  if (typeof b?.token !== 'string' || typeof b.refreshToken !== 'string') return null;
  if (typeof b.expiresIn !== 'number' || typeof b.refreshTokenExpiresIn !== 'number') return null;
  if (!(b.expiresIn > 0) || !(b.refreshTokenExpiresIn > 0)) return null;
  return { token: b.token, expiresIn: b.expiresIn, refreshToken: b.refreshToken, refreshTokenExpiresIn: b.refreshTokenExpiresIn };
}

// session 쿠키를 먼저 설정하고 refresh 쿠키를 그 뒤에 설정한다. 응답의 첫 Set-Cookie 헤더는 session 쿠키다.
// session 쿠키의 Max-Age는 expiresIn - 30이고, 1보다 작으면 1이다. refresh 쿠키의 Max-Age는 refresh token이 만료되기까지 남은 초다.
export function setTokenCookies(res: NextResponse, tokens: Tokens): void {
  const common = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.COOKIE_SECURE === 'true', path: '/' };
  res.cookies.set(SESSION_COOKIE, tokens.token, { ...common, maxAge: Math.max(1, tokens.expiresIn - SESSION_EARLY_SECONDS) });
  res.cookies.set(REFRESH_COOKIE, tokens.refreshToken, { ...common, maxAge: tokens.refreshTokenExpiresIn });
}

// csrf 쿠키는 로그인할 때만 설정한다. 속성은 refresh 쿠키와 같고, Max-Age는 로그인 응답의 refreshTokenExpiresIn이다.
// 미들웨어가 refresh token을 교체할 때는 설정하지 않는다. CSRF token은 로그인 한 번에 한 개이고 refresh 쿠키와 같은 때에 만료된다.
export function setCsrfCookie(res: NextResponse, csrfToken: string, maxAge: number): void {
  res.cookies.set(CSRF_COOKIE, csrfToken, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge });
}
