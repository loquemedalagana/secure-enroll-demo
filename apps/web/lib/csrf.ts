import { NextResponse } from 'next/server';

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
