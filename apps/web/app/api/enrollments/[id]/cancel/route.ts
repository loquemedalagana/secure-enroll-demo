import { NextResponse } from 'next/server';
import { requestApi } from '@/lib/api';
import { getSession } from '@/lib/auth';

// 신청 취소. 내 신청 내역 화면의 취소 링크가 이 경로로 이동한다.
// Next.js 서버는 API에 DELETE /enrollments/:id를 보내고, API가 204로 응답하면 내 신청 내역 화면으로 이동시킨다.
// 취소할 수 있는지는 API가 판단한다.
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
  if (cancelled.status === 204) return NextResponse.redirect(new URL('/enrollments', req.url));
  if (cancelled.status === 401) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (cancelled.status === 403) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (cancelled.status === 404) return NextResponse.json({ error: 'not found' }, { status: 404 });
  return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
}
