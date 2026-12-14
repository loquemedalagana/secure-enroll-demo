// 수강생 명단 화면 테스트. API와 Next.js 서버를 띄우고 Next.js 서버에 HTTP 요청을 보낸다(앱 계층, L7).
// 실행 전에 할 일은 helpers.mjs의 첫 주석에 있다.
// 결함 7(저장형 XSS): 결함 태그의 코드에서는 "저장형 XSS 방어" 테스트가 실패한다. 수정 태그의 코드에서는 통과한다.
// 테스트는 쿠키의 값과 전화번호를 assert의 메시지에 넣지 않는다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServers } from './helpers.mjs';

const PORT = 3185;
const API_PORT = 4185;
const BASE = `http://127.0.0.1:${PORT}`;
const API = `http://127.0.0.1:${API_PORT}`;
let servers;

// student3이 신청 메모에 넣는 HTML. <b>질문</b>은 메모 입력 칸이 만드는 서식이고, 나머지는 공격자가 삽입한 스크립트다.
const MEMO = `<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"><script>alert(1)</script><a href="javascript:alert(1)">링크</a>`;
let enrollmentId;
let rosterHtml;

async function apiToken(username) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  return (await res.json()).token;
}

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });

  // student3이 API에 c4를 신청하면서 메모를 보낸다.
  const created = await fetch(`${API}/enrollments`, {
    method: 'POST',
    headers: { authorization: `Bearer ${await apiToken('student3')}`, 'content-type': 'application/json' },
    body: JSON.stringify({ courseId: 'c4', phone: '010-0000-0003', memo: MEMO }),
  });
  assert.equal(created.status, 201);
  enrollmentId = (await created.json()).id;

  // c4의 담당 강사(instructor2)가 Next.js 서버에 로그인하고 수강생 명단 화면을 요청한다.
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'instructor2', password: 'instructor2-pass' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().map((header) => header.split(';')[0]).join('; ');
  const page = await fetch(`${BASE}/courses/c4/enrollments`, { headers: { cookie } });
  assert.equal(page.status, 200);
  rosterHtml = await page.text();
});

after(async () => {
  if (enrollmentId) {
    await fetch(`${API}/enrollments/${enrollmentId}`, { method: 'DELETE', headers: { authorization: `Bearer ${await apiToken('student3')}` } });
  }
  await servers?.stop();
});

test('저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 onerror 속성을 HTML sanitization으로 제거한 HTML을 응답으로 보냄', () => {
  assert.doesNotMatch(rosterHtml, /<img\b[^>]*\sonerror=/i);
});

test('HTML sanitization: Next.js 서버는 담당 강사의 요청이 있으면 허용 목록에 있는 <b> 태그를 수정 없이 포함한 HTML을 응답으로 보냄', () => {
  assert.ok(rosterHtml.includes('<b>질문</b>'), '수강생 명단 화면의 HTML에 <b>질문</b>이 없음');
});

test('저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 <script> 태그와 href가 javascript:인 <a> 태그를 HTML sanitization으로 제거한 HTML을 응답으로 보냄', () => {
  // 페이지에는 Next.js가 넣은 <script> 태그가 있으므로, 메모에서 온 스크립트(alert(1))와 javascript:가 없는지로 확인한다.
  assert.ok(!rosterHtml.includes('alert(1)'), '수강생 명단 화면의 HTML에 메모의 스크립트(alert(1))가 남음');
  assert.doesNotMatch(rosterHtml, /javascript:/i);
});
