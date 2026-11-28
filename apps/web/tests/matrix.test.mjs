// 권한 매트릭스 테스트. 웹 앱을 띄우고 HTTP 요청을 보낸다(앱 계층, L7).
// 실행 전: npm ci && npm run build
// 기대 결과: vulnerable 브랜치에서는 일부 실패(= 인가 결함의 증거), fixed 브랜치에서는 전부 통과.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { spawn } from 'node:child_process';

const PORT = 3199;
const BASE = `http://127.0.0.1:${PORT}`;
let server;

const PASSWORDS = {
  student1: 'student1-pass',
  student2: 'student2-pass',
  instructor1: 'instructor1-pass',
  instructor2: 'instructor2-pass',
  admin1: 'admin1-pass',
};

async function waitReady() {
  for (let i = 0; i < 60; i++) {
    try {
      const r = await fetch(`${BASE}/login`);
      if (r.ok) return;
    } catch {}
    await new Promise((r) => setTimeout(r, 500));
  }
  throw new Error('server did not start (먼저 npm run build 를 실행했는지 확인)');
}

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
  server = spawn('node_modules/.bin/next', ['start', '-p', String(PORT)], {
    env: { ...process.env, SESSION_SECRET: 'dummy-test-secret' },
    stdio: 'ignore',
  });
  await waitReady();
});

after(() => server?.kill());

// 인증
test('웹 앱은 비로그인 요청의 전체 신청 목록 조회에 401로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments')).status, 401);
});
test('웹 앱은 비로그인 요청의 신청 한 건 조회에 401로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1')).status, 401);
});

// RBAC (역할)
test('웹 앱은 student의 전체 신청 목록 조회에 403으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('student1'))).status, 403);
});
test('웹 앱은 instructor의 전체 신청 목록 조회에 403으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('instructor1'))).status, 403);
});
test('웹 앱은 admin의 전체 신청 목록 조회에 200으로 응답함', async () => {
  assert.equal((await get('/api/admin/enrollments', await login('admin1'))).status, 200);
});

// ABAC (소유자·소속)
test('웹 앱은 student가 본인의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('student1'))).status, 200);
});
test('웹 앱은 student가 다른 사용자의 신청을 조회하면 403으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('student1'))).status, 403);
});
test('웹 앱은 instructor가 담당 강의의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e1', await login('instructor1'))).status, 200);
});
test('웹 앱은 instructor가 다른 강사가 담당하는 강의의 신청을 조회하면 403으로 응답함', async () => {
  // e3 = 강의 c2(instructor2 소속). instructor1은 접근 불가여야 함
  assert.equal((await get('/api/enrollments/e3', await login('instructor1'))).status, 403);
});
test('웹 앱은 admin이 다른 사용자의 신청을 조회하면 200으로 응답함', async () => {
  assert.equal((await get('/api/enrollments/e2', await login('admin1'))).status, 200);
});
