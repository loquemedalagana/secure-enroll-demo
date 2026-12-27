import { NextResponse } from 'next/server';
import { requestApi, type Course, type Enrollment } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { rejectByCsrfToken, rejectByOrigin } from '@/lib/csrf';

export async function GET(_req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  // params.id를 encodeURIComponent로 인코딩해 API의 경로에 넣는다.
  // params.id에 '/'가 포함돼도 Next.js 서버는 API의 GET /enrollments/:id에만 요청을 보낸다.
  // 신청 조회 가능 여부는 API가 판단한다.
  const found = await requestApi<Enrollment>(`/enrollments/${encodeURIComponent(params.id)}`, { token: session.token });
  if (found.status === 401) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (found.status === 403) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (found.status === 404) return NextResponse.json({ error: 'not found' }, { status: 404 });
  if (found.status !== 200 || !found.body) return NextResponse.json({ error: 'bad gateway' }, { status: 502 });

  const enrollment = found.body;
  const courses = await requestApi<Course[]>('/courses');
  const course = (courses.status === 200 ? (courses.body ?? []) : []).find((c) => c.id === enrollment.courseId);
  return NextResponse.json({ enrollment, course });
}

// 신청 취소. 내 신청 내역 화면의 취소 버튼이 fetch()로 DELETE를 보낸다.
// 다른 사이트의 페이지는 링크나 폼으로 DELETE를 보낼 수 없다. 그래도 Origin 헤더의 주소가 Host 헤더의 주소와 다르면 403으로 거부한다.
// request body가 없는 DELETE에는 브라우저가 Content-Type 헤더를 붙이지 않으므로 rejectByContentType은 호출하지 않는다.
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const rejected = rejectByOrigin(req);
  if (rejected) return rejected;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const invalid = await rejectByCsrfToken(req, session.token);
  if (invalid) return invalid;

  // 취소할 수 있는지는 API가 판단한다.
  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
  if (cancelled.status === 204) return new NextResponse(null, { status: 204 });
  if (cancelled.status === 401) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (cancelled.status === 403) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (cancelled.status === 404) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
}
