import { redirect } from 'next/navigation';
import { requestApi, type Course, type Enrollment } from '@/lib/api';
import { getSession } from '@/lib/auth';
import LogoutButton from '../logout-button';
import CancelButton from './cancel-button';

export const dynamic = 'force-dynamic';

export default async function MyEnrollments() {
  const session = await getSession();
  if (!session) redirect('/login');

  // API는 GET /enrollments에 요청한 사람이 조회할 수 있는 신청으로 응답한다.
  const enrollments = await requestApi<Enrollment[]>('/enrollments', { token: session.token });
  if (enrollments.status === 401) redirect('/login');
  const courses = await requestApi<Course[]>('/courses');
  const titleOf = (courseId: string) => (courses.status === 200 ? (courses.body ?? []) : []).find((c) => c.id === courseId)?.title;

  // 내 신청 내역 화면은 응답에 포함된 신청 가운데 e.userId === session.uid인 신청만 보여 준다.
  const mine = (enrollments.status === 200 ? (enrollments.body ?? []) : []).filter((e) => e.userId === session.uid);

  return (
    <main>
      <h1>내 신청 내역</h1>
      <LogoutButton />
      <ul>
        {mine.map((e) => (
          <li key={e.id}>
            {titleOf(e.courseId)} — <a href={`/api/enrollments/${e.id}`}>상세(JSON)</a> <CancelButton id={e.id} />
          </li>
        ))}
      </ul>
    </main>
  );
}
