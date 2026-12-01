import { cookies } from 'next/headers';
import { redirect } from 'next/navigation';
import { requestApi, type Course } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { CSRF_COOKIE } from '@/lib/session';
import EnrollForm from './enroll-form';

export const dynamic = 'force-dynamic';

// 신청하는 화면. 강의 목록은 API의 GET /courses에서 읽는다.
export default async function NewEnrollment() {
  const session = await getSession();
  if (!session) redirect('/login');

  const courses = await requestApi<Course[]>('/courses');
  return (
    <main>
      <h1>신청하기</h1>
      <EnrollForm courses={courses.status === 200 ? (courses.body ?? []) : []} csrfToken={cookies().get(CSRF_COOKIE)?.value ?? ''} />
    </main>
  );
}
