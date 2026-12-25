import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requestApi, type RosterEntry } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { CSRF_COOKIE } from '@/lib/session';
import LogoutButton from '../../../logout-button';

export const dynamic = 'force-dynamic';

// 수강생 명단 화면. 강의 하나의 신청과 신청 메모를 보여 준다.
export default async function RosterPage({ params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) redirect('/login');

  // 수강생 명단 조회 가능 여부는 API가 판단한다. 그 강의의 담당 강사와 관리자가 아니면 API는 403으로 응답한다.
  const roster = await requestApi<RosterEntry[]>(`/courses/${encodeURIComponent(params.id)}/enrollments`, { token: session.token });
  if (roster.status === 401) redirect('/login');
  if (roster.status !== 200) return <main><h1>403 접근 권한 없음</h1></main>;

  return (
    <main>
      <h1>수강생 명단</h1>
      <LogoutButton csrfToken={cookies().get(CSRF_COOKIE)?.value ?? ''} />
      <table>
        <thead>
          <tr><th>신청</th><th>사용자</th><th>연락처</th><th>메모</th></tr>
        </thead>
        <tbody>
          {(roster.body ?? []).map((e) => (
            <tr key={e.id}>
              <td>{e.id}</td>
              <td>{e.userId}</td>
              <td>{e.phone}</td>
              <td>{e.memo}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
