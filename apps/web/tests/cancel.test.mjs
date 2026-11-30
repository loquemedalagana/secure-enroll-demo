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

// student5로 Next.js 서버에 로그인하고 강의 c4를 신청한다. Cookie 헤더에 넣을 값과 신청 id를 반환한다.
async function enrollStudent5() {
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'student5', password: 'student5-pass' }),
  });
  assert.equal(login.status, 200);
  const cookie = login.headers.getSetCookie().map((header) => header.split(';')[0]).join('; ');
  const created = await fetch(`${BASE}/api/enrollments`, {
    method: 'POST',
    headers: { cookie, 'content-type': 'application/json' },
    body: JSON.stringify({ courseId: 'c4', phone: '010-0000-0005' }),
  });
  assert.equal(created.status, 201);
  return { cookie, id: (await created.json()).id };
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
  const { cookie, id } = await enrollStudent5();
  try {
    const res = await fetch(`${BASE}/api/enrollments/${id}`, { method: 'DELETE', headers: { cookie, origin: BASE } });
    assert.equal(res.status, 204);
    assert.equal((await lookup(id, cookie)).status, 404);
  } finally {
    await cleanUp(id);
  }
});

test('신청 취소 CSRF 방어: Next.js 서버는 Origin 헤더의 주소(https://evil.example)가 Host 헤더의 주소와 다른 곳에서 온 DELETE 요청에 403으로 응답하고 신청을 취소하지 않음', async () => {
  const { cookie, id } = await enrollStudent5();
  try {
    const res = await fetch(`${BASE}/api/enrollments/${id}`, {
      method: 'DELETE',
      headers: { cookie, origin: 'https://evil.example' },
    });
    assert.equal(res.status, 403);
    assert.equal((await lookup(id, cookie)).status, 200);
  } finally {
    await cleanUp(id);
  }
});
