import { createHash, randomBytes } from 'node:crypto';

// refresh token은 randomBytes(32)로 만든 32바이트를 base64url로 인코딩한 43자의 문자열이다. refresh token은 JWT가 아니다.
// API는 DB에 refresh token의 SHA-256 해시(hex)만 저장한다. DB의 refresh_tokens 행을 읽은 사람은 tokenHash에서 refresh token의 값을 계산할 수 없다.
// refresh token은 로그인한 시각부터 7일 동안 유효하다.
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(refreshToken: string): string {
  return createHash('sha256').update(refreshToken).digest('hex');
}
