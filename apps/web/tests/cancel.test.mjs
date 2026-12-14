// 신청 취소 테스트. API와 Next.js 서버를 띄우고 Next.js 서버에 HTTP 요청을 보낸다(앱 계층, L7).
// 실행 전에 할 일은 helpers.mjs의 첫 주석에 있다.
// 테스트는 student5가 강의 c4를 신청한 뒤 취소를 확인하고, 테스트가 끝나면 남은 신청을 API에서 취소한다.
// 실패한 테스트의 출력에 쿠키의 값이 포함되지 않도록, 테스트는 쿠키의 값을 assert의 메시지에 넣지 않는다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServers } from './helpers.mjs';

const PORT = 3196;
const API_PORT = 4196;
const BASE = `http://127.0.0.1:${PORT}`;
const API = `http://127.0.0.1:${API_PORT}`;
let servers;

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

// student5로 Next.js 서버에 로그인하고 강의 c4를 신청한다. Cookie 헤더에 넣을 값, csrf 쿠키의 CSRF token, 신청 id를 반환한다.
// 페이지의 스크립트처럼 CSRF token을 X-CSRF-Token 헤더에 넣어 신청한다.
async function enrollStudent5() {
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'student5', password: 'student5-pass' }),
  });
  assert.equal(login.status, 200);
  const pairs = login.headers.getSetCookie().map((header) => header.split(';')[0]);
  const cookie = pairs.join('; ');
  const csrf = pairs.find((pair) => pair.startsWith('csrf='))?.slice('csrf='.length) ?? '';
  const created = await fetch(`${BASE}/api/enrollments`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: JSON.stringify({ courseId: 'c4', phone: '010-0000-0005' }),
  });
  assert.equal(created.status, 201);
  return { cookie, csrf, id: (await created.json()).id };
}

// 테스트가 남긴 신청을 student5가 API에서 취소한다. 이미 취소된 신청이면 API는 404로 응답한다.
async function cleanUp(id) {
  const login = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'student5', password: 'student5-pass' }),
  });
  const { token } = await login.json();
  await fetch(`${API}/enrollments/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${token}` } });
}

function lookup(id, cookie) {
  return fetch(`${BASE}/api/enrollments/${id}`, { headers: { cookie } });
}

test('신청 취소 CSRF 방어: Next.js 서버는 GET /api/enrollments/:id/cancel 요청만으로 신청을 취소하지 않음', async () => {
  const { cookie, id } = await enrollStudent5();
  try {
    const res = await fetch(`${BASE}/api/enrollments/${id}/cancel`, { headers: { cookie }, redirect: 'manual' });
    assert.ok([404, 405].includes(res.status), `GET 취소 요청의 상태 코드가 ${res.status}임`);
    assert.equal((await lookup(id, cookie)).status, 200);
  } finally {
    await cleanUp(id);
  }
});

test('신청 취소: Next.js 서버는 본인의 DELETE /api/enrollments/:id 요청에 204로 응답하고 신청을 취소함', async () => {
  const { cookie, csrf, id } = await enrollStudent5();
  try {
    const res = await fetch(`${BASE}/api/enrollments/${id}`, { method: 'DELETE', headers: { cookie, origin: BASE, 'x-csrf-token': csrf } });
    assert.equal(res.status, 204);
    assert.equal((await lookup(id, cookie)).status, 404);
  } finally {
    await cleanUp(id);
  }
});

test('신청 취소 CSRF 방어: Next.js 서버는 Origin 헤더의 주소(https://evil.example)가 Host 헤더의 주소와 다른 곳에서 온 DELETE 요청에 403으로 응답하고 신청을 취소하지 않음', async () => {
  const { cookie, csrf, id } = await enrollStudent5();
  try {
    const res = await fetch(`${BASE}/api/enrollments/${id}`, {
      method: 'DELETE',
      headers: { cookie, origin: 'https://evil.example', 'x-csrf-token': csrf },
    });
    assert.equal(res.status, 403);
    assert.equal((await lookup(id, cookie)).status, 200);
  } finally {
    await cleanUp(id);
  }
});

test('신청 취소 CSRF 방어: Next.js 서버는 요청 헤더에 X-CSRF-Token이 없는 DELETE 요청과, X-CSRF-Token의 CSRF token이 로그인한 학생의 CSRF token과 다른 DELETE 요청에 403으로 응답하고 신청을 취소하지 않음', async () => {
  const { cookie, id } = await enrollStudent5();
  try {
    const missing = await fetch(`${BASE}/api/enrollments/${id}`, { method: 'DELETE', headers: { cookie } });
    assert.equal(missing.status, 403);
    const wrong = await fetch(`${BASE}/api/enrollments/${id}`, { method: 'DELETE', headers: { cookie, 'x-csrf-token': 'C'.repeat(43) } });
    assert.equal(wrong.status, 403);
    assert.equal((await lookup(id, cookie)).status, 200);
  } finally {
    await cleanUp(id);
  }
});

test('신청 CSRF 방어: Next.js 서버는 요청 헤더에 X-CSRF-Token이 없는 신청 요청에 403으로 응답함', async () => {
  const { cookie, id } = await enrollStudent5();
  try {
    const res = await fetch(`${BASE}/api/enrollments`, {
      method: 'POST',
      headers: { cookie, 'content-type': 'application/json' },
      body: JSON.stringify({ courseId: 'c2', phone: '010-0000-0005' }),
    });
    assert.equal(res.status, 403);
  } finally {
    await cleanUp(id);
  }
});

test('쿠키 보안 속성: Next.js 서버는 로그인 응답의 csrf 쿠키에 HttpOnly, SameSite=Lax, Path=/ 속성을 포함하고, 로그아웃 응답에서 csrf 쿠키의 Max-Age를 0으로 설정함(브라우저가 쿠키를 삭제함)', async () => {
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'student6', password: 'student6-pass' }),
  });
  assert.equal(login.status, 200);
  const header = login.headers.getSetCookie().find((value) => value.startsWith('csrf='));
  assert.ok(header, '로그인 응답에 csrf 쿠키가 없음');
  const names = header.split(';').slice(1).map((part) => part.trim().toLowerCase());
  assert.ok(names.includes('httponly'), 'HttpOnly 속성이 없음');
  assert.ok(names.includes('samesite=lax'), 'SameSite=Lax 속성이 없음');
  assert.ok(names.includes('path=/'), 'Path=/ 속성이 없음');

  const cookie = login.headers.getSetCookie().map((value) => value.split(';')[0]).join('; ');
  const csrf = header.split(';')[0].slice('csrf='.length);
  const out = await fetch(`${BASE}/api/logout`, { method: 'POST', headers: { cookie, 'content-type': 'application/json', 'x-csrf-token': csrf }, body: '{}' });
  assert.equal(out.status, 204);
  const cleared = out.headers.getSetCookie().find((value) => value.startsWith('csrf='));
  assert.ok(cleared && /max-age=0/i.test(cleared), '로그아웃 응답이 csrf 쿠키를 지우지 않음');
});

// student6으로 Next.js 서버에 로그인하고, Cookie 헤더에 넣을 값과 csrf 쿠키의 CSRF token을 반환한다.
async function loginStudent6() {
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'student6', password: 'student6-pass' }),
  });
  assert.equal(login.status, 200);
  const pairs = login.headers.getSetCookie().map((header) => header.split(';')[0]);
  return { pairs, csrf: pairs.find((pair) => pair.startsWith('csrf='))?.slice('csrf='.length) ?? '' };
}

function logout(cookie, csrf) {
  return fetch(`${BASE}/api/logout`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json', ...(csrf === undefined ? {} : { 'x-csrf-token': csrf }) },
    body: '{}',
  });
}

test('로그아웃 CSRF 방어: Next.js 서버는 session 쿠키가 있는 로그아웃 요청 가운데, 요청 헤더에 X-CSRF-Token이 없는 요청과 X-CSRF-Token의 CSRF token이 로그인한 학생의 CSRF token과 다른 요청에 403으로 응답하고 쿠키를 삭제하지 않음', async () => {
  const { pairs } = await loginStudent6();
  const cookie = pairs.join('; ');
  for (const csrf of [undefined, 'C'.repeat(43)]) {
    const res = await logout(cookie, csrf);
    assert.equal(res.status, 403);
    assert.equal(res.headers.getSetCookie().length, 0);
  }
});

test('로그아웃 CSRF 방어: Next.js 서버는 session 쿠키가 없는 로그아웃 요청에는 CSRF token을 확인하지 않고 204로 응답함', async () => {
  const { pairs } = await loginStudent6();
  const withoutSession = pairs.filter((pair) => !pair.startsWith('session=')).join('; ');
  const res = await logout(withoutSession);
  assert.equal(res.status, 204);
});
