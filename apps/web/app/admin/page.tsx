import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requestApi, type Course, type Enrollment } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { CSRF_COOKIE } from '@/lib/session';
import LogoutButton from '../logout-button';

export const dynamic = 'force-dynamic';

export default async function AdminPage() {
  const session = await getSession();
  if (!session) redirect('/login');

  // 전체 신청 목록 조회 가능 여부는 API가 판단한다. 요청한 사람이 관리자가 아니면 API는 403으로 응답한다.
  const enrollments = await requestApi<Enrollment[]>('/admin/enrollments', { token: session.token });
  if (enrollments.status === 401) redirect('/login');
  if (enrollments.status !== 200) return <main><h1>403 접근 권한 없음</h1></main>;
  const courses = await requestApi<Course[]>('/courses');
  const titleOf = (courseId: string) => (courses.status === 200 ? (courses.body ?? []) : []).find((c) => c.id === courseId)?.title;

  return (
    <main>
      <h1>관리자 — 전체 신청 목록</h1>
      <LogoutButton csrfToken={cookies().get(CSRF_COOKIE)?.value ?? ''} />
      <table>
        <thead>
          <tr><th>신청</th><th>사용자</th><th>강의</th><th>연락처</th></tr>
        </thead>
        <tbody>
          {(enrollments.body ?? []).map((e) => (
            <tr key={e.id}>
              <td>{e.id}</td>
              <td>{e.userId}</td>
              <td>{titleOf(e.courseId)}</td>
              <td>{e.phone}</td>
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
