import { NextResponse } from 'next/server';
import { requestApi } from './api';

// Origin 헤더가 있으면 Origin의 host가 요청의 Host 헤더와 같은지 비교한다. 브라우저는 교차 출처 POST 요청에 Origin 헤더를 붙인다.
function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false; // "null" 등 해석할 수 없는 Origin은 거부
  }
}

// 통과 조건: req.headers.get('content-type')?.split(';')[0].trim().toLowerCase() === 'application/json'
// 통과하면 null을, 거부하면 415 응답을 반환한다. 호출하는 곳은 반환값이 null이 아니면 그 응답을 반환한다.
export function rejectByContentType(req: Request): NextResponse | null {
  const type = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return NextResponse.json({ error: 'unsupported media type' }, { status: 415 });
  return null;
}

// 통과 조건: !origin 또는 new URL(origin).host === req.headers.get('host') (origin은 req.headers.get('origin'))
// 통과하면 null을, 거부하면 403 응답을 반환한다. 호출하는 곳은 반환값이 null이 아니면 그 응답을 반환한다.
export function rejectByOrigin(req: Request): NextResponse | null {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return null;
}

// 페이지의 스크립트가 X-CSRF-Token 헤더에 넣어 보낸 CSRF token을 API의 POST /auth/verify-csrf로 확인한다.
// accessToken은 getSession()이 반환한 session 쿠키의 값이다. API는 access token의 sub로 행을 찾으므로 getSession() 뒤에 호출한다.
// 통과하면(API 204) null을 반환한다. 헤더가 없으면 API에 요청하지 않고 403, API가 400이나 403이면 403, 401이면 401, 그 밖의 응답이면 502 응답을 반환한다.
export async function rejectByCsrfToken(req: Request, accessToken: string): Promise<NextResponse | null> {
  const csrfToken = req.headers.get('x-csrf-token');
  if (!csrfToken) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const verified = await requestApi('/auth/verify-csrf', { method: 'POST', token: accessToken, body: { csrfToken } });
  if (verified.status === 204) return null;
  if (verified.status === 400 || verified.status === 403) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (verified.status === 401) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
}
