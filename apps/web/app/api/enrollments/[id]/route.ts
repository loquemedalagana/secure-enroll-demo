import { NextResponse } from 'next/server';
import { requestApi, type Course, type Enrollment } from '@/lib/api';
import { getSession } from '@/lib/auth';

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
