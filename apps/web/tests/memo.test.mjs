// 신청 메모 테스트. API와 Next.js 서버를 띄우고 Next.js 서버에 HTTP 요청을 보낸다(앱 계층, L7).
// 실행 전에 할 일은 helpers.mjs의 첫 주석에 있다.
// 테스트는 student6이 강의 c4를 신청하고, 테스트가 끝나면 그 신청을 API에서 취소한다.
// 실패한 테스트의 출력에 쿠키의 값이 포함되지 않도록, 테스트는 쿠키의 값을 assert의 메시지에 넣지 않는다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { startServers } from './helpers.mjs';

const PORT = 3186;
const API_PORT = 4186;
const BASE = `http://127.0.0.1:${PORT}`;
const API = `http://127.0.0.1:${API_PORT}`;
let servers;

before(async () => {
  servers = await startServers({ apiPort: API_PORT, webPort: PORT });
});

after(() => servers?.stop());

async function apiToken(username) {
  const res = await fetch(`${API}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  return (await res.json()).token;
}

test('신청 생성: Next.js 서버는 학생이 보낸 신청 생성 요청의 memo 필드에 든 값을 수정 없이 API에 전달하고, API는 전달받은 값을 저장함', async () => {
  const login = await fetch(`${BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username: 'student6', password: 'student6-pass' }),
  });
  assert.equal(login.status, 200);
  const pairs = login.headers.getSetCookie().map((header) => header.split(';')[0]);
  const csrf = pairs.find((pair) => pair.startsWith('csrf='))?.slice('csrf='.length) ?? '';
  const memo = '<b>질문</b><div>둘째 줄</div>';

  const created = await fetch(`${BASE}/api/enrollments`, {
    method: 'POST',
    headers: { cookie: pairs.join('; '), 'content-type': 'application/json', 'x-csrf-token': csrf },
    body: JSON.stringify({ courseId: 'c4', phone: '010-0000-0006', memo }),
  });
  assert.equal(created.status, 201);
  const { id } = await created.json();
  try {
    // c4의 담당 강사(instructor2)가 API의 수강생 명단에서 메모를 읽는다.
    const roster = await fetch(`${API}/courses/c4/enrollments`, { headers: { authorization: `Bearer ${await apiToken('instructor2')}` } });
    const row = (await roster.json()).find((e) => e.id === id);
    assert.equal(row?.memo, memo);
  } finally {
    await fetch(`${API}/enrollments/${id}`, { method: 'DELETE', headers: { authorization: `Bearer ${await apiToken('student6')}` } });
  }
});
