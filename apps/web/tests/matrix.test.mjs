// 권한 매트릭스 테스트. API와 Next.js 서버를 띄우고 Next.js 서버에 HTTP 요청을 보낸다(앱 계층, L7).
// 조회 가능 여부는 API가 판단한다. 이 테스트는 Next.js 서버가 API의 판단대로 401, 403, 200으로 응답하는지 확인한다.
// 실행 전에 할 일은 helpers.mjs의 첫 주석에 있다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServers } from './helpers.mjs';

const PORT = 3199;
const API_PORT = 4199;
const BASE = `http://127.0.0.1:${PORT}`;
let servers;

const PASSWORDS = {
  student1: 'student1-pass',
  student2: 'student2-pass',
  instructor1: 'instructor1-pass',
  instructor2: 'instructor2-pass',
  admin1: 'admin1-pass',
};

async function login(username) {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: PASSWORDS[username] }),
  });
  assert.equal(res.status, 200, `login ${username}`);
  return res.headers.get('set-cookie').split(';')[0];
}

async function get(path, cookie) {
  return fetch(`${BASE}${path}`, { headers: cookie ? { cookie } : {} });
}

// 테스트 이름의 앞말 "인증", "인가(RBAC)", "인가(ABAC)"와 상태 코드 401, 403, 200이 무엇을 뜻하는지 권한 매트릭스 테스트의 결과 위에 한 번 출력한다.
console.log(
  [
    '인증: 요청한 사람이 누구인지 확인한다. 인증되지 않은 사용자는 로그인하지 않은 사용자다.',
    '인가(RBAC): 요청한 사람의 역할(student, instructor, admin)로 허용 여부를 정한다.',
    '인가(ABAC): 요청한 사람과 대상의 속성(신청자, 담당 강사)을 비교해 허용 여부를 정한다.',
    'Next.js 서버는 인증되지 않은 요청에 401로, 인가에서 거부한 요청에 403으로, 허용한 요청에 200으로 응답한다.',
  ].join('\n'),
);

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

// 인증
test('인증: Next.js 서버는 인증되지 않은 사용자가 전체 신청 목록을 조회하면 401로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments')).status, 401);
});
test('인증: Next.js 서버는 인증되지 않은 사용자가 신청 한 건을 조회하면 401로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1')).status, 401);
});

// RBAC (역할)
test('인가(RBAC): Next.js 서버는 student가 전체 신청 목록을 조회하면 403으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('student1'))).status, 403);
});
test('인가(RBAC): Next.js 서버는 instructor가 전체 신청 목록을 조회하면 403으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('instructor1'))).status, 403);
});
test('인가(RBAC): Next.js 서버는 admin이 전체 신청 목록을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('admin1'))).status, 200);
});

// ABAC (소유자·소속)
test('인가(ABAC): Next.js 서버는 student가 본인의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('student1'))).status, 200);
});
test('인가(ABAC): Next.js 서버는 student가 다른 사용자의 신청을 조회하면 403으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('student1'))).status, 403);
});
test('인가(ABAC): Next.js 서버는 instructor가 담당 강의의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('instructor1'))).status, 200);
});
test('인가(ABAC): Next.js 서버는 instructor가 다른 강사가 담당하는 강의의 신청을 조회하면 403으로 응답함', async () => {
  // e3 = 강의 c2(instructor2 소속). instructor1은 접근 불가여야 함
  assert.equal((await get('/api/enrollments/e3', await login('instructor1'))).status, 403);
});
test('인가(ABAC): Next.js 서버는 admin이 다른 사용자의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('admin1'))).status, 200);
});

// 수강생 명단 화면(GET /courses/:id/enrollments). 화면은 API가 거부하면 상태 코드 200으로 "403 접근 권한 없음"을 보여 준다.
test('인증과 인가(ABAC): Next.js 서버는 인증되지 않은 사용자가 수강생 명단 화면을 요청하면 /login으로 이동시키고, 학생이나 다른 강의를 담당하는 강사가 요청하면 "403 접근 권한 없음"을 포함한 응답을 보냄', async () => {
  const anonymous = await fetch(`${BASE}/courses/c1/enrollments`, { redirect: 'manual' });
  assert.equal(anonymous.status, 307);
  assert.equal(new URL(anonymous.headers.get('location')).pathname, '/login');
  for (const username of ['student1', 'instructor2']) {
    const html = await (await get('/courses/c1/enrollments', await login(username))).text();
    assert.ok(html.includes('403 접근 권한 없음'), `${username}이 받은 화면에 "403 접근 권한 없음"이 없음`);
  }
  const allowed = await (await get('/courses/c1/enrollments', await login('instructor1'))).text();
  assert.ok(allowed.includes('수강생 명단') && !allowed.includes('403 접근 권한 없음'), 'instructor1이 받은 화면에 수강생 명단이 없음');
});
