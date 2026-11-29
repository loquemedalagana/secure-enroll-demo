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

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

// 인증
test('Next.js 서버는 비로그인 요청의 전체 신청 목록 조회에 401로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments')).status, 401);
});
test('Next.js 서버는 비로그인 요청의 신청 한 건 조회에 401로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1')).status, 401);
});

// RBAC (역할)
test('Next.js 서버는 student의 전체 신청 목록 조회에 403으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('student1'))).status, 403);
});
test('Next.js 서버는 instructor의 전체 신청 목록 조회에 403으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('instructor1'))).status, 403);
});
test('Next.js 서버는 admin의 전체 신청 목록 조회에 200으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('admin1'))).status, 200);
});

// ABAC (소유자·소속)
test('Next.js 서버는 student가 본인의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('student1'))).status, 200);
});
test('Next.js 서버는 student가 다른 사용자의 신청을 조회하면 403으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('student1'))).status, 403);
});
test('Next.js 서버는 instructor가 담당 강의의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('instructor1'))).status, 200);
});
test('Next.js 서버는 instructor가 다른 강사가 담당하는 강의의 신청을 조회하면 403으로 응답함', async () => {
  // e3 = 강의 c2(instructor2 소속). instructor1은 접근 불가여야 함
  assert.equal((await get('/api/enrollments/e3', await login('instructor1'))).status, 403);
});
test('Next.js 서버는 admin이 다른 사용자의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('admin1'))).status, 200);
});
