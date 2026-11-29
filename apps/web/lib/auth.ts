import { cookies } from 'next/headers';
import { requestApi } from './api';
import { SESSION_COOKIE, type Role } from './session';

// uid와 role은 API의 GET /auth/me 응답에서 읽은 값이다.
// token은 session 쿠키의 값이다. Next.js 서버는 token을 Authorization 헤더에 넣어 API에 전달한다.
export type Session = { uid: string; role: Role; token: string };

// getSession()은 session 쿠키의 토큰을 Authorization 헤더에 넣어 API에 GET /auth/me를 보낸다. 토큰은 API가 검증한다.
// session 쿠키가 없거나 API가 200이 아닌 상태 코드로 응답하면 getSession()은 null을 반환한다.
// Route Handler와 서버 컴포넌트는 미들웨어와 별개로 getSession()을 호출한다.
export async function getSession(): Promise<Session | null> {
  const token = cookies().get(SESSION_COOKIE)?.value;
  if (!token) return null;
  const me = await requestApi<{ id: string; role: Role }>('/auth/me', { token });
  if (me.status !== 200 || !me.body) return null;
  return { uid: me.body.id, role: me.body.role, token };
}
