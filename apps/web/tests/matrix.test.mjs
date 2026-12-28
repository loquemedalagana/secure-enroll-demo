// 권한 매트릭스 테스트.
// 조회 가능 여부는 API가 판단한다. 이 테스트는 Next.js 서버가 API의 판단대로 401, 403, 200으로 응답하는지 확인한다.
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

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

// 인증
test('인증: 비로그인 전체 신청 목록 조회 401', async () => {
  assert.equal((await get('/api/admin/enrollments')).status, 401);
});
test('인증: 비로그인 신청 단건 조회 401', async () => {
  assert.equal((await get('/api/enrollments/e1')).status, 401);
});

// RBAC (역할)
test('인가(RBAC): student 전체 신청 목록 조회 403', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('student1'))).status, 403);
});
test('인가(RBAC): instructor 전체 신청 목록 조회 403', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('instructor1'))).status, 403);
});
test('인가(RBAC): admin 전체 신청 목록 조회 200', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('admin1'))).status, 200);
});

// ABAC (소유자·소속)
test('인가(ABAC): student 본인 신청 조회 200', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('student1'))).status, 200);
});
test('인가(ABAC): student 타인 신청 조회 403', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('student1'))).status, 403);
});
test('인가(ABAC): instructor 담당 강의 신청 조회 200', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('instructor1'))).status, 200);
});
test('인가(ABAC): instructor 타 강의 신청 조회 403', async () => {
  // e3 = 강의 c2(instructor2 소속). instructor1은 접근 불가여야 함
  assert.equal((await get('/api/enrollments/e3', await login('instructor1'))).status, 403);
});
test('인가(ABAC): admin 타인 신청 조회 200', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('admin1'))).status, 200);
});

// 수강생 명단 화면(GET /courses/:id/enrollments). 화면은 API가 거부하면 상태 코드 200으로 "403 접근 권한 없음"을 보여 준다.
test('인증·인가(ABAC): 수강생 명단 화면 비로그인 /login 리다이렉트, 학생·비담당 강사 403 표시', async () => {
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
