import { createHash, randomBytes } from 'node:crypto';

// CSRF token은 randomBytes(32)로 만든 32바이트를 base64url로 인코딩한 43자의 문자열이다.
// API는 로그인할 때 CSRF token을 발급해 로그인 응답에 포함하고, DB에는 SHA-256 해시(hex)만 refresh_tokens 행의 csrfTokenHash에 저장한다.
// CSRF token은 로그인 한 번에 한 개다. refresh token을 교체해도 CSRF token은 바뀌지 않는다.
export function newCsrfToken(): string {
  return randomBytes(32).toString('base64url');
}

export function hashCsrfToken(csrfToken: string): string {
  return createHash('sha256').update(csrfToken).digest('hex');
}
