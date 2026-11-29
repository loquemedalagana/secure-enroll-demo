import { NextResponse } from 'next/server';
import { requestApi, type Enrollment } from '@/lib/api';
import { getSession } from '@/lib/auth';

export async function GET() {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  // 전체 신청 목록 조회 가능 여부는 API가 판단한다. 요청한 사람이 관리자가 아니면 API는 403으로 응답한다.
  const list = await requestApi<Enrollment[]>('/admin/enrollments', { token: session.token });
  if (list.status === 401) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  if (list.status === 403) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (list.status !== 200) return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
  return NextResponse.json({ enrollments: list.body });
}
