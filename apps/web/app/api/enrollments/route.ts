import { NextResponse } from 'next/server';
import { requestApi, type Enrollment } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { rejectByContentType, rejectByCsrfToken, rejectByOrigin } from '@/lib/csrf';

// API의 상태 코드 가운데 Next.js 서버가 같은 상태 코드로 돌려주는 것과 그때의 response body다.
const PASS_THROUGH: Record<number, string> = {
  400: 'bad request',
  401: 'unauthorized',
  403: 'forbidden',
  404: 'not found',
  409: 'conflict',
};

// 신청. 로그인 경로, 로그아웃 경로와 같은 CSRF 방어를 같은 순서(415, 403)로 확인한다.
export async function POST(req: Request) {
  const rejected = rejectByContentType(req) ?? rejectByOrigin(req);
  if (rejected) return rejected;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const invalid = await rejectByCsrfToken(req, session.token);
  if (invalid) return invalid;

  // request body에서 courseId, phone, memo만 골라 API에 보낸다. 값은 API가 확인한다. memo가 없으면 JSON.stringify가 필드를 빼고 보낸다.
  // 신청자는 API가 access token의 사용자로 정한다. Next.js 서버는 사용자 id를 보내지 않는다.
  const body = await req.json().catch(() => null);
  const created = await requestApi<Enrollment>('/enrollments', {
    method: 'POST',
    token: session.token,
    body: { courseId: body?.courseId, phone: body?.phone, memo: body?.memo },
  });
  if (created.status === 201 && created.body) return NextResponse.json({ id: created.body.id }, { status: 201 });
  const error = PASS_THROUGH[created.status];
  if (error) return NextResponse.json({ error }, { status: created.status });
  return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
}
