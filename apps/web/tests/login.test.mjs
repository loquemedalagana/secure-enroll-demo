// 로그인 CSRF 방어와 쿠키 보안 속성 테스트.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServers } from './helpers.mjs';

const PORT = 3198;
const API_PORT = 4198;
const BASE = `http://127.0.0.1:${PORT}`;
const CREDENTIALS = JSON.stringify({ username: 'student1', password: 'student1-pass' });
let servers;

function login(headers) {
  return fetch(`${BASE}/api/login`, { method: 'POST', headers, body: CREDENTIALS });
}

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

test('로그인 CSRF: Content-Type text/plain 415(쿠키 미설정)', async () => {
  // 다른 사이트의 <form enctype="text/plain">이 만들 수 있는 요청
  const res = await login({ 'content-type': 'text/plain' });
  assert.equal(res.status, 415);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('로그인 CSRF: 타 출처 Origin 403(쿠키 미설정)', async () => {
  const res = await login({ 'content-type': 'application/json', origin: 'https://evil.example' });
  assert.equal(res.status, 403);
  assert.equal(res.headers.get('set-cookie'), null);
});

test('로그인 CSRF: 동일 출처 Origin 200', async () => {
  const res = await login({ 'content-type': 'application/json', origin: BASE });
  assert.equal(res.status, 200);
});

test('쿠키 속성: 로그인 Set-Cookie에 HttpOnly 포함', async () => {
  const res = await login({ 'content-type': 'application/json' });
  assert.equal(res.status, 200);
  // 실패한 테스트의 출력에 토큰이 포함되지 않도록, 테스트는 Set-Cookie 헤더의 값을 비교하지 않고 속성의 이름만 확인한다.
  const header = res.headers.getSetCookie().find((value) => value.startsWith('session=')) ?? '';
  const names = header.split(';').slice(1).map((part) => part.trim().split('=')[0].toLowerCase());
  assert.ok(names.includes('httponly'), 'Set-Cookie 헤더에 HttpOnly 속성이 없음');
});

// 실패한 테스트의 출력에 refresh token이 포함되지 않도록, 아래 두 테스트도 Set-Cookie 헤더의 값을 비교하지 않고 속성의 이름과 Max-Age만 확인한다.
function cookieAttributes(res, name) {
  const header = res.headers.getSetCookie().find((value) => value.startsWith(`${name}=`)) ?? '';
  return Object.fromEntries(
    header
      .split(';')
      .slice(1)
      .map((part) => part.trim().split('='))
      .map(([key, value]) => [key.toLowerCase(), value ?? true]),
  );
}

test('쿠키 속성: refresh 쿠키 HttpOnly·SameSite=Lax·Path=/', async () => {
  const res = await login({ 'content-type': 'application/json' });
  assert.equal(res.status, 200);
  const attributes = cookieAttributes(res, 'refresh');
  assert.equal(attributes.httponly, true, 'refresh 쿠키에 HttpOnly 속성이 없음');
  assert.equal(String(attributes.samesite).toLowerCase(), 'lax');
  assert.equal(attributes.path, '/');
});

test('쿠키 속성: session 우선 설정, Max-Age 870 < refresh Max-Age', async () => {
  const res = await login({ 'content-type': 'application/json' });
  assert.equal(res.status, 200);
  assert.ok(res.headers.getSetCookie()[0].startsWith('session='), '첫 Set-Cookie 헤더가 session 쿠키가 아님');
  const session = Number(cookieAttributes(res, 'session')['max-age']);
  const refresh = Number(cookieAttributes(res, 'refresh')['max-age']);
  assert.equal(session, 870);
  assert.ok(session > 0 && refresh > session, `session Max-Age ${session}, refresh Max-Age ${refresh}`);
});
