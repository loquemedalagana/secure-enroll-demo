import { createHash, randomBytes } from 'node:crypto';

// refresh token은 randomBytes(32)로 만든 32바이트를 base64url로 인코딩한 43자의 문자열이다. refresh token은 JWT가 아니다.
// API는 DB에 refresh token의 SHA-256 해시(hex)만 저장한다. DB의 refresh_tokens 행을 읽은 사람은 tokenHash에서 refresh token의 값을 계산할 수 없다.
// refresh token은 로그인한 시각부터 7일 동안 유효하다.
export const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;
// 교체한 refresh token이 ROTATION_GRACE_SECONDS초 안에 다시 오면, API는 재사용으로 판단하지 않고 어떤 refresh token도 폐기하지 않은 채 401로 응답한다(유예 시간).
// 값은 Okta의 refresh token rotation grace period의 기본값(30초)과 같다.
export const ROTATION_GRACE_SECONDS = 30;

export function newRefreshToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashRefreshToken(refreshToken: string): string {
  return createHash('sha256').update(refreshToken).digest('hex');
}
