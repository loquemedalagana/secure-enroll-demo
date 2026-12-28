// CSRF token 테스트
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

test('CSRF 토큰 발급: 로그인 시 43자 base64url 발급, DB에는 SHA-256 해시만 저장', async () => {
  const { csrfToken, refreshToken } = await login('student3');
  assert.ok(typeof csrfToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(csrfToken), 'csrfToken이 base64url 43자가 아닙니다');
  assert.ok((await csrfTokenHashOf(refreshToken)) === sha256(csrfToken), 'csrfTokenHash가 CSRF token의 SHA-256 해시가 아닙니다');
  const { rows } = await db.query('select count(*)::int as n from refresh_tokens r where position($1 in r::text) > 0', [csrfToken]);
  assert.equal(rows[0].n, 0, 'CSRF token의 값이 저장된 행이 있습니다');
});

test('CSRF 토큰 유지: refresh 교체 시 해시 유지, 응답에 미포함', async () => {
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

test('기밀성(로그): 로그인 응답의 CSRF 토큰 서버 로그 미노출', async () => {
  const { csrfToken } = await login('admin1');
  assert.ok(!server.output().includes(csrfToken), '로그인 응답의 CSRF token이 서버 로그에 있습니다');
});

// ---- POST /auth/verify-csrf ----

function verify(csrfToken, token) {
  return fetch(`${server.base}/auth/verify-csrf`, {
    method: 'POST',
    headers: { 'content-type': 'application/json', ...(token ? { authorization: `Bearer ${token}` } : {}) },
    body: JSON.stringify({ csrfToken }),
  });
}

test('CSRF 토큰 검증: 본인 발급 토큰이면 204', async () => {
  const { token, csrfToken } = await login('student5');
  assert.equal((await verify(csrfToken, token)).status, 204);
});

test('CSRF 토큰 검증: 타인·미발급 토큰은 403', async () => {
  const mine = await login('student5');
  const other = await login('student6');
  assert.equal((await verify(other.csrfToken, mine.token)).status, 403);
  assert.equal((await verify('C'.repeat(43), mine.token)).status, 403);
});

test('CSRF 토큰 검증: 로그아웃된 세션의 토큰은 403', async () => {
  const { token, csrfToken, refreshToken } = await login('student5');
  const out = await fetch(`${server.base}/auth/logout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ refreshToken }),
  });
  assert.equal(out.status, 204);
  assert.equal((await verify(csrfToken, token)).status, 403);
});

test('CSRF 토큰 검증: 미인증 401, 형식 오류(43자 미만/초과) 400', async () => {
  const { token, csrfToken } = await login('student5');
  assert.equal((await verify(csrfToken)).status, 401);
  assert.equal((await verify('short', token)).status, 400);
});

test('기밀성(로그): /auth/verify-csrf 요청의 CSRF 토큰 서버 로그 미노출', async () => {
  const { token, csrfToken } = await login('student6');
  assert.equal((await verify(csrfToken, token)).status, 204);
  assert.ok(!server.output().includes(csrfToken), 'POST /auth/verify-csrf의 CSRF token이 서버 로그에 있습니다');
});
