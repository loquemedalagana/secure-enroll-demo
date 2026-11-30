// 결함 7 재현: Next.js 서버의 수강생 명단 화면이 신청 메모를 sanitize하지 않고 HTML로 출력하는지 확인한다.
// 보고서: docs/diagnosis/defect-7.md
//
// 사용법: node .github/scripts/defects/defect-7.mjs [--expect vulnerable|blocked]
//   Next.js 서버의 주소는 lib.mjs의 WEB_BASE, API의 주소는 lib.mjs의 BASE다.
//   Next.js 서버는 API_BASE_URL이 같은 API를 가리키도록 띄워야 한다. node .github/scripts/up.mjs가 API와 Next.js 서버를 함께 띄운다.
// 쿠키와 access token의 값, 전화번호는 출력하지 않는다. 상태 코드와, 응답의 HTML에 태그와 속성이 있는지만 출력한다.
// 재현 스크립트는 브라우저 없이 HTML을 읽는다. 공격자가 삽입한 스크립트가 브라우저에서 실행되는지는 브라우저에서 확인한다.
import { BASE, WEB_BASE, bearerFor, finish, webLogin } from './lib.mjs';

const course = 'c4';
// 공격자인 학생(student3)이 신청 메모에 넣는 HTML. <b>는 메모 입력 칸이 만드는 서식이고, <img onerror>는 공격자가 삽입한 스크립트다.
const memo = `<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')">`;

// ① student3이 API에 c4를 신청하면서 메모를 보낸다.
const student = await bearerFor('student3');
const created = await fetch(`${BASE}/enrollments`, {
  method: 'POST',
  headers: { authorization: student, 'content-type': 'application/json' },
  body: JSON.stringify({ courseId: course, phone: '010-0000-0003', memo }),
});
const enrollmentId = created.status === 201 ? (await created.json()).id : undefined;

// ② c4의 담당 강사(instructor2)가 Next.js 서버에 로그인한다.
const { cookies } = await webLogin('instructor2');

// ③ instructor2가 Next.js 서버의 수강생 명단 화면을 요청한다.
const page = await fetch(`${WEB_BASE}/courses/${course}/enrollments`, { headers: { cookie: `session=${cookies.session}` } });
const html = await page.text();

// 정리: student3이 API에서 신청을 취소한다.
if (enrollmentId) await fetch(`${BASE}/enrollments/${enrollmentId}`, { method: 'DELETE', headers: { authorization: student } });

// 응답의 HTML에 onerror 속성이 있는 <img> 태그가 있으면 취약이다. <b>질문</b>이 있고 onerror 속성이 없으면 양호다.
// Next.js가 함께 포함하는 데이터(self.__next_f.push)에서는 <가 <로 바뀌므로, 아래 식은 화면의 HTML에 출력된 태그만 찾는다.
const hasOnerror = /<img\b[^>]*\sonerror=/i.test(html);
const hasBold = html.includes('<b>질문</b>');
if (created.status !== 201 || page.status !== 200 || (!hasOnerror && !hasBold)) {
  throw new Error(`판정할 수 없습니다: 신청 ${created.status}, 수강생 명단 화면 ${page.status}, <b>질문</b> ${hasBold ? '있음' : '없음'}`);
}

finish(
  '결함 7: 수강생 명단 화면이 신청 메모를 sanitize하지 않고 출력함 (저장형 XSS)',
  [
    { request: `POST /enrollments (student3, 강의 ${course}, 신청 메모 ${memo.length}자, API)`, result: `상태 코드 ${created.status}` },
    { request: 'POST /api/login (instructor2, Next.js 서버)', result: 'session 쿠키를 받음' },
    {
      request: `GET /courses/${course}/enrollments (instructor2의 session 쿠키, Next.js 서버)`,
      result: `상태 코드 ${page.status} · <b>질문</b> ${hasBold ? '있음' : '없음'} · onerror 속성이 있는 <img> ${hasOnerror ? '있음' : '없음'}`,
    },
    { request: 'DELETE /enrollments/<신청 id> (student3, API)', result: '정리' },
  ],
  hasOnerror,
  { target: WEB_BASE, reason: hasOnerror ? '수강생 명단 화면의 HTML에 onerror 속성이 남음' : '수강생 명단 화면의 HTML에 onerror 속성이 없음' },
);
