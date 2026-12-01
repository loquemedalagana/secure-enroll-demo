import { cookies } from 'next/headers';
import sanitizeHtml from 'sanitize-html';
import { redirect } from 'next/navigation';
import { requestApi, type RosterEntry } from '@/lib/api';
import { getSession } from '@/lib/auth';
import { CSRF_COOKIE } from '@/lib/session';
import LogoutButton from '../../../logout-button';

export const dynamic = 'force-dynamic';

// 신청 메모를 출력하기 전에 허용 목록(allowlist)으로 sanitize한다. 허용한 태그만 남기고, 모든 속성(onerror 등)과
// 허용하지 않은 태그(script, a 등)를 제거한다. 허용 목록에 둔 태그는 메모 입력 칸이 만드는 서식이다.
const MEMO_ALLOWLIST = { allowedTags: ['b', 'i', 'u', 'div', 'br'], allowedAttributes: {} };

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
              {/* 메모 입력 칸(contenteditable)이 만드는 HTML의 서식(<b>, <div>)을 보여 준다. 출력하기 전에 허용 목록으로 sanitize한다. */}
              {/* oxlint-disable-next-line react/no-danger -- 수강생 명단 화면은 메모를 sanitizeHtml(e.memo, MEMO_ALLOWLIST)로 sanitize한 뒤에 출력한다. sanitizeHtml을 지우지 않는다. */}
              <td dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.memo, MEMO_ALLOWLIST) }} />
            </tr>
          ))}
        </tbody>
      </table>
    </main>
  );
}
