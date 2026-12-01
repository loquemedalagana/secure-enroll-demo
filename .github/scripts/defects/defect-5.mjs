// 결함 5 재현: Next.js 서버가 신청 취소를 GET 요청으로 받는지 확인한다.
// 보고서: docs/diagnosis/defect-5.md
//
// 사용법: node .github/scripts/defects/defect-5.mjs [--expect vulnerable|blocked]
//   Next.js 서버의 주소는 lib.mjs의 WEB_BASE, API의 주소는 lib.mjs의 BASE다.
//   Next.js 서버는 API_BASE_URL이 같은 API를 가리키도록 띄워야 한다. node .github/scripts/up.mjs가 API와 Next.js 서버를 함께 띄운다.
// 쿠키와 토큰의 값, 전화번호는 출력하지 않는다. 상태 코드만 출력한다.
// 재현 스크립트는 Next.js 서버에 쿠키를 직접 넣어 보낸다. 다른 사이트의 페이지에서 시작된 이동은 브라우저에서 확인한다(defect-5-attacker.mjs).
import { BASE, WEB_BASE, bearerFor, finish, webLogin } from './lib.mjs';

const course = 'c1';
const students = [
  { username: 'student3', userId: 'u3', phone: '010-0000-0003' },
  { username: 'student4', userId: 'u4', phone: '010-0000-0004' },
];

// 준비: 두 학생이 Next.js 서버에 로그인해 session 쿠키와 refresh 쿠키를 받는다. API에도 로그인한다.
for (const s of students) {
  s.cookies = (await webLogin(s.username)).cookies;
  s.bearer = await bearerFor(s.username);
}
const instructor = await bearerFor('instructor1');

// ① 두 학생이 API에 신청한다.
const created = [];
for (const s of students) {
  const res = await fetch(`${BASE}/enrollments`, {
    method: 'POST',
    headers: { authorization: s.bearer, 'content-type': 'application/json' },
    body: JSON.stringify({ courseId: course, phone: s.phone }),
  });
  created.push(res.status);
}

// ② 강사가 수강생 명단에서 두 학생의 신청 id를 읽는다.
const roster = await fetch(`${BASE}/courses/${course}/enrollments`, { headers: { authorization: instructor } });
const rows = roster.status === 200 ? await roster.json() : [];
for (const s of students) s.enrollmentId = rows.find((e) => e.userId === s.userId)?.id;
const [first, second] = students;

// ③ 강사는 학생의 신청을 취소할 수 없다(API의 인가). 이 요청이 403이어야 ④의 결과를 판정한다.
const byInstructor = first.enrollmentId
  ? await fetch(`${BASE}/enrollments/${first.enrollmentId}`, { method: 'DELETE', headers: { authorization: instructor } })
  : null;
if (!first.enrollmentId || !second.enrollmentId || byInstructor.status !== 403) {
  throw new Error(`판정할 수 없습니다: 명단 ${roster.status}, 강사의 취소 ${byInstructor?.status ?? '보내지 않음'}`);
}

// ④ 학생의 쿠키를 넣어 Next.js 서버에 GET /api/enrollments/<신청 id>/cancel을 보낸다. redirect는 따라가지 않는다.
// student4에는 refresh 쿠키만 넣는다. session 쿠키의 Max-Age가 지나 브라우저가 session 쿠키를 지운 뒤를 대신한다.
async function cancelByGet(id, cookie) {
  return (await fetch(`${WEB_BASE}/api/enrollments/${id}/cancel`, { headers: { cookie }, redirect: 'manual' })).status;
}
const getFirst = await cancelByGet(first.enrollmentId, `session=${first.cookies.session}; refresh=${first.cookies.refresh}`);
const getSecond = await cancelByGet(second.enrollmentId, `refresh=${second.cookies.refresh}`);

// ⑤ 학생이 API에 자기 신청을 조회한다. 취소됐으면 404다.
async function lookup(s) {
  return (await fetch(`${BASE}/enrollments/${s.enrollmentId}`, { headers: { authorization: s.bearer } })).status;
}
const afterFirst = await lookup(first);
const afterSecond = await lookup(second);

// 정리: 남아 있는 신청은 학생이 API에서 취소한다.
for (const s of students) {
  await fetch(`${BASE}/enrollments/${s.enrollmentId}`, { method: 'DELETE', headers: { authorization: s.bearer } });
}

const cancelledFirst = afterFirst === 404;
const cancelledSecond = afterSecond === 404;
if (cancelledFirst !== cancelledSecond) {
  throw new Error(`판정할 수 없습니다: student3의 신청 조회 ${afterFirst}, student4의 신청 조회 ${afterSecond}`);
}

finish(
  '결함 5: 신청 취소를 GET 요청으로 받음',
  [
    { request: `POST /enrollments (student3, student4, 강의 ${course}, API)`, result: `상태 코드 ${created.join(', ')}` },
    { request: `GET /courses/${course}/enrollments (instructor1, API)`, result: `상태 코드 ${roster.status} · 두 학생의 신청 id를 읽음` },
    { request: 'DELETE /enrollments/<student3의 신청 id> (instructor1, API)', result: `상태 코드 ${byInstructor.status}` },
    { request: 'GET /api/enrollments/<student3의 신청 id>/cancel (student3의 session 쿠키와 refresh 쿠키)', result: `상태 코드 ${getFirst}` },
    { request: 'GET /api/enrollments/<student4의 신청 id>/cancel (student4의 refresh 쿠키만)', result: `상태 코드 ${getSecond}` },
    { request: 'GET /enrollments/<신청 id> (student3, student4, API)', result: `상태 코드 ${afterFirst}, ${afterSecond}` },
  ],
  // 학생이 보내지 않은 GET 요청으로 신청이 취소되면 취약이다. 브라우저는 다른 사이트의 링크로 이동할 때도 SameSite=Lax 쿠키를 포함한다.
  cancelledFirst,
  { target: WEB_BASE, reason: cancelledFirst ? 'GET 요청으로 신청이 취소됨' : 'GET 요청으로 신청이 취소되지 않음' },
);
