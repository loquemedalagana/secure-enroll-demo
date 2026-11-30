// refresh token 테스트
// API를 띄우고 HTTP 요청을 보낸다(앱 계층, L7). DB는 실제 PostgreSQL을 쓴다.
// refresh token의 값은 assert.equal이나 assert.notEqual에 전달하지 않고, assert.ok에 전달하는 식 안에서 비교한다. assert.equal이나 assert.notEqual이 실패하면 node --test가 전달받은 값을 테스트 로그에 기록하기 때문이다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash } from 'node:crypto';
import pg from 'pg';
import { DATABASE_URL, startServer } from './helpers.mjs';

const REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60;

let server;
let db;
before(async () => {
  server = await startServer(4189);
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

// refresh token의 SHA-256 해시가 저장된 행을 조회한다.
// pg는 timestamp 컬럼의 값을 로컬 시각으로 읽으므로, expiresAt은 DB에서 epoch 밀리초로 바꿔 조회한다.
async function rowOf(refreshToken) {
  const { rows } = await db.query(
    `select "userId", "familyId", "revokedAt" is not null as revoked,
            (extract(epoch from "expiresAt") * 1000)::bigint as "expiresAtMs"
       from refresh_tokens where "tokenHash" = $1`,
    [sha256(refreshToken)],
  );
  return rows[0] ? { ...rows[0], expiresAtMs: Number(rows[0].expiresAtMs) } : undefined;
}

test('로그인: API는 로그인 응답에 base64url 43자의 refresh token과 refreshTokenExpiresIn 604800을 포함함', async () => {
  const body = await login('student3');
  assert.ok(typeof body.refreshToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(body.refreshToken), 'refreshToken이 base64url 43자가 아닙니다');
  assert.equal(body.refreshTokenExpiresIn, REFRESH_TOKEN_TTL_SECONDS);
});

test('로그인: API는 refresh_tokens 테이블에 refresh token의 SHA-256 해시를 저장하고, refresh token의 값은 어느 행에도 저장하지 않음', async () => {
  const startedMs = Date.now();
  const { refreshToken } = await login('student3');
  const endedMs = Date.now();

  const row = await rowOf(refreshToken);
  assert.ok(row, 'refresh token의 SHA-256 해시가 저장된 행이 없습니다');
  assert.equal(row.userId, 'u3');
  assert.equal(row.revoked, false);
  // expiresAt은 API가 로그인 요청을 처리한 시각에 7일을 더한 값이다.
  const ttlMs = REFRESH_TOKEN_TTL_SECONDS * 1000;
  assert.ok(row.expiresAtMs >= startedMs + ttlMs && row.expiresAtMs <= endedMs + ttlMs, 'expiresAt이 로그인한 시각에 7일을 더한 값이 아닙니다');

  const { rows } = await db.query('select count(*)::int as n from refresh_tokens r where position($1 in r::text) > 0', [refreshToken]);
  assert.equal(rows[0].n, 0, 'refresh token의 값이 저장된 행이 있습니다');
});

test('로그인: API는 같은 사용자가 보낸 로그인 요청 두 개를 받으면 refresh_tokens 테이블에 familyId가 서로 다른 행 두 개를 저장함', async () => {
  const first = await rowOf((await login('student3')).refreshToken);
  const second = await rowOf((await login('student3')).refreshToken);
  assert.ok(first && second, 'refresh token의 SHA-256 해시가 저장된 행이 없습니다');
  assert.notEqual(first.familyId, second.familyId);
});
