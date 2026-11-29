// session은 토큰이 포함된 쿠키의 이름이다. 토큰은 API가 발급하고 검증한다. Next.js 서버에는 토큰의 서명 키가 없다.
export type Role = 'student' | 'instructor' | 'admin';

export const SESSION_COOKIE = 'session';
