// CSRF token 테스트
// API를 띄우고 HTTP 요청을 보낸다(앱 계층, L7). DB는 실제 PostgreSQL을 쓴다.
// CSRF token의 값은 assert.equal이나 assert.notEqual에 전달하지 않고, assert.ok에 전달하는 식 안에서 비교한다. assert.equal이나 assert.notEqual이 실패하면 node --test가 전달받은 값을 테스트 로그에 기록하기 때문이다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { DATABASE_URL, startServer } from './helpers.mjs';

let server;
let db;
before(async () => {
  server = await startServer(4188);
  db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
});
after(async () => {
  await db?.end();
  await server?.stop();
});

async function login(username) {
  const res = await fetch(`${server.base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  assert.equal(res.status, 200);
  return res.json();
}

const sha256 = (value) => createHash('sha256').update(value).digest('hex');

async function csrfTokenHashOf(refreshToken) {
  const { rows } = await db.query('select "csrfTokenHash" from refresh_tokens where "tokenHash" = $1', [sha256(refreshToken)]);
  return rows[0]?.csrfTokenHash;
}

test('로그인: API는 로그인 응답에 base64url 43자의 CSRF token을 포함하고, refresh_tokens 행에는 CSRF token의 SHA-256 해시만 저장함', async () => {
  const { csrfToken, refreshToken } = await login('student3');
  assert.ok(typeof csrfToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(csrfToken), 'csrfToken이 base64url 43자가 아닙니다');
  assert.ok((await csrfTokenHashOf(refreshToken)) === sha256(csrfToken), 'csrfTokenHash가 CSRF token의 SHA-256 해시가 아닙니다');
  const { rows } = await db.query('select count(*)::int as n from refresh_tokens r where position($1 in r::text) > 0', [csrfToken]);
  assert.equal(rows[0].n, 0, 'CSRF token의 값이 저장된 행이 있습니다');
});

test('POST /auth/refresh: API는 refresh token을 교체할 때 csrfTokenHash를 새 행에 그대로 저장하고, 응답에는 CSRF token을 포함하지 않음', async () => {
  const { csrfToken, refreshToken } = await login('student4');
  const res = await fetch(`${server.base}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  assert.equal(res.status, 200);
  const body = await res.json();
  assert.equal(body.csrfToken, undefined);
  assert.ok((await csrfTokenHashOf(body.refreshToken)) === sha256(csrfToken), '새 행의 csrfTokenHash가 교체 전 행과 다릅니다');
});

test('서버 로그에 CSRF token 값이 없음 (로그인 응답)', async () => {
  const { csrfToken } = await login('admin1');
  assert.ok(!server.output().includes(csrfToken), '로그인 응답의 CSRF token이 서버 로그에 있습니다');
});
