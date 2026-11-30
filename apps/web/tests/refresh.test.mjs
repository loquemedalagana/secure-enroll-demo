// 미들웨어의 refresh token 교체 테스트. API와 Next.js 서버를 띄우고 Next.js 서버에 HTTP 요청을 보낸다(앱 계층, L7).
// 실행 전에 할 일은 helpers.mjs의 첫 주석에 있다.
// 실패한 테스트의 출력에 access token과 refresh token이 포함되지 않도록, 테스트는 쿠키의 값을 assert의 메시지에 넣지 않는다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServers } from './helpers.mjs';

const PORT = 3197;
const API_PORT = 4197;
const BASE = `http://127.0.0.1:${PORT}`;
let servers;

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

// Set-Cookie 헤더에서 이름이 name인 쿠키의 값과 Max-Age를 읽는다. 쿠키가 없으면 null을 반환한다.
function readCookie(res, name) {
  const header = res.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
  if (!header) return null;
  const [pair, ...attributes] = header.split(';');
  const maxAge = attributes.map((part) => part.trim().split('=')).find(([key]) => key.toLowerCase() === 'max-age');
  return { value: pair.slice(name.length + 1), maxAge: maxAge ? Number(maxAge[1]) : null };
}

async function login(username = 'student1') {
  const res = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  assert.equal(res.status, 200);
  return { session: readCookie(res, 'session').value, refresh: readCookie(res, 'refresh').value, csrf: readCookie(res, 'csrf').value };
}

function get(path, cookie) {
  return fetch(`${BASE}${path}`, { headers: { cookie }, redirect: 'manual' });
}

test('세션 관리(refresh token 교체): Next.js 서버는 session 쿠키 없이 refresh 쿠키만 보낸 요청을 받으면 refresh token을 교체하고, 같은 요청에 200으로 응답함', async () => {
  const { refresh } = await login();
  const res = await get('/api/enrollments/e1', `refresh=${refresh}`);
  assert.equal(res.status, 200);
  const session = readCookie(res, 'session');
  const next = readCookie(res, 'refresh');
  assert.ok(session && session.value.length > 0, '응답에 session 쿠키가 없음');
  assert.ok(next && next.value.length > 0, '응답에 refresh 쿠키가 없음');
  assert.ok(next.value !== refresh, '교체한 refresh token이 요청의 refresh token과 같음');
  assert.equal(session.maxAge, 870);
  assert.ok(next.maxAge > session.maxAge, 'refresh 쿠키의 Max-Age가 session 쿠키의 Max-Age보다 크지 않음');
});

test('세션 관리(refresh token 교체): Next.js 서버는 교체로 발급된 refresh token도 다시 교체함', async () => {
  const { refresh } = await login();
  const first = readCookie(await get('/api/enrollments/e1', `refresh=${refresh}`), 'refresh').value;
  const res = await get('/api/enrollments/e1', `refresh=${first}`);
  assert.equal(res.status, 200);
  assert.ok(readCookie(res, 'refresh')?.value, '응답에 refresh 쿠키가 없음');
});

test('재사용 탐지(유예 시간): Next.js 서버는 교체한 지 30초가 지나지 않은 이전 refresh token을 받으면 /api/ 요청에 401로 응답하고 refresh 쿠키를 삭제하지 않으며, 새로 발급된 refresh token을 받으면 200으로 응답함', async () => {
  const { refresh } = await login('student3');
  // student3은 신청이 없으므로, 첫 요청은 내 신청 내역 화면(/enrollments)으로 보내 교체한다.
  const first = await get('/enrollments', `refresh=${refresh}`);
  assert.equal(first.status, 200);
  const rotated = readCookie(first, 'refresh').value;
  const res = await get('/api/enrollments/e1', `refresh=${refresh}`);
  assert.equal(res.status, 401);
  assert.equal(res.headers.getSetCookie().length, 0);
  assert.equal((await get('/enrollments', `refresh=${rotated}`)).status, 200);
});

test('인증: Next.js 서버는 API가 발급한 적이 없는 refresh token을 받으면 화면 요청을 /login으로 이동시키고, refresh 쿠키를 삭제하지 않음', async () => {
  const res = await get('/enrollments', `refresh=${'A'.repeat(43)}`);
  assert.equal(res.status, 307);
  assert.equal(new URL(res.headers.get('location')).pathname, '/login');
  assert.equal(res.headers.getSetCookie().length, 0);
});

test('인증: Next.js 서버는 session 쿠키와 refresh 쿠키를 둘 다 보내지 않은 /api/ 요청에 401로 응답하고 쿠키를 설정하지 않음', async () => {
  const res = await get('/api/enrollments/e1', '');
  assert.equal(res.status, 401);
  assert.equal(res.headers.getSetCookie().length, 0);
});

function logout(headers, cookie) {
  return fetch(`${BASE}/api/logout`, { method: 'POST', headers: { ...headers, cookie }, body: '{}' });
}

test('로그아웃 CSRF 방어: Next.js 서버는 Content-Type이 text/plain인 로그아웃 요청에 415로 응답하고, 쿠키를 삭제하지 않으며 API는 refresh token을 폐기하지 않음', async () => {
  const { session, refresh } = await login();
  const res = await logout({ 'content-type': 'text/plain' }, `session=${session}; refresh=${refresh}`);
  assert.equal(res.status, 415);
  assert.equal(res.headers.getSetCookie().length, 0);  // API에서 refresh token이 폐기되지 않았으므로, 같은 refresh token으로 교체할 수 있다.
  assert.equal((await get('/api/enrollments/e1', `refresh=${refresh}`)).status, 200);
});

test('로그아웃 CSRF 방어: Next.js 서버는 Origin 헤더의 주소(https://evil.example)가 Host 헤더의 주소와 다른 곳에서 온 로그아웃 요청에 403으로 응답하고, 쿠키를 삭제하지 않으며 API는 refresh token을 폐기하지 않음', async () => {
  const { session, refresh } = await login();
  const res = await logout({ 'content-type': 'application/json', origin: 'https://evil.example' }, `session=${session}; refresh=${refresh}`);
  assert.equal(res.status, 403);
  assert.equal(res.headers.getSetCookie().length, 0);  // API에서 refresh token이 폐기되지 않았으므로, 같은 refresh token으로 교체할 수 있다.
  assert.equal((await get('/api/enrollments/e1', `refresh=${refresh}`)).status, 200);
});

test('세션 관리(로그아웃): Next.js 서버는 로그아웃 요청에 204로 응답하고 session 쿠키와 refresh 쿠키의 Max-Age를 0으로 설정하며(브라우저가 쿠키를 삭제함), API는 로그아웃 요청으로 받은 refresh token을 폐기함', async () => {
  const { session, refresh, csrf } = await login();
  const res = await logout({ 'content-type': 'application/json', origin: BASE, 'x-csrf-token': csrf }, `session=${session}; refresh=${refresh}`);
  assert.equal(res.status, 204);
  assert.equal(readCookie(res, 'session')?.maxAge, 0);
  assert.equal(readCookie(res, 'refresh')?.maxAge, 0);
  assert.equal((await get('/api/enrollments/e1', `refresh=${refresh}`)).status, 401);
});
