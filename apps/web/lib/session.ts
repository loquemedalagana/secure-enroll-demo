import type { NextResponse } from 'next/server';

export type Role = 'student' | 'instructor' | 'admin';

export const SESSION_COOKIE = 'session';
export const REFRESH_COOKIE = 'refresh';
export const CSRF_COOKIE = 'csrf';

export type Tokens = { token: string; expiresIn: number; refreshToken: string; refreshTokenExpiresIn: number };

// access token 만료 전에 미들웨어가 refresh 토큰으로 선제 교체하도록 쿠키 만료를 30초 앞당긴다.
const SESSION_EARLY_SECONDS = 30;

export function readTokens(body: unknown): Tokens | null {
  const b = body as Partial<Tokens> | null;
  if (typeof b?.token !== 'string' || typeof b.refreshToken !== 'string') return null;
  if (typeof b.expiresIn !== 'number' || typeof b.refreshTokenExpiresIn !== 'number') return null;
  if (!(b.expiresIn > 0) || !(b.refreshTokenExpiresIn > 0)) return null;
  return { token: b.token, expiresIn: b.expiresIn, refreshToken: b.refreshToken, refreshTokenExpiresIn: b.refreshTokenExpiresIn };
}

// session을 먼저 설정해 첫 Set-Cookie 헤더가 항상 session 쿠키가 되게 한다.
export function setTokenCookies(res: NextResponse, tokens: Tokens): void {
  const common = { httpOnly: true, sameSite: 'lax' as const, secure: process.env.COOKIE_SECURE === 'true', path: '/' };
  res.cookies.set(SESSION_COOKIE, tokens.token, { ...common, maxAge: Math.max(1, tokens.expiresIn - SESSION_EARLY_SECONDS) });
  res.cookies.set(REFRESH_COOKIE, tokens.refreshToken, { ...common, maxAge: tokens.refreshTokenExpiresIn });
}

// 로그인 시에만 설정한다(refresh 교체 시 CSRF 토큰은 유지).
export function setCsrfCookie(res: NextResponse, csrfToken: string, maxAge: number): void {
  res.cookies.set(CSRF_COOKIE, csrfToken, { httpOnly: true, sameSite: 'lax', secure: process.env.COOKIE_SECURE === 'true', path: '/', maxAge });
}
