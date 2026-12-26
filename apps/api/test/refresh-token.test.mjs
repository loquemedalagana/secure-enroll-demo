// refresh token 테스트
// API를 띄우고 HTTP 요청을 보낸다(앱 계층, L7). DB는 실제 PostgreSQL을 쓴다.
// refresh token의 값은 assert.equal이나 assert.notEqual에 전달하지 않고, assert.ok에 전달하는 식 안에서 비교한다. assert.equal이나 assert.notEqual이 실패하면 node --test가 전달받은 값을 테스트 로그에 기록하기 때문이다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { createHash, randomBytes } from 'node:crypto';
import pg from 'pg';
import { verifyToken } from '../dist/auth/token.js';
import { DATABASE_URL, TOKEN_SECRET, startServer } from './helpers.mjs';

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

test('인증(로그인): API는 로그인 응답에 base64url 43자의 refresh token과 refreshTokenExpiresIn 604800을 포함함', async () => {
  const body = await login('student3');
  assert.ok(typeof body.refreshToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(body.refreshToken), 'refreshToken이 base64url 43자가 아닙니다');
  assert.equal(body.refreshTokenExpiresIn, REFRESH_TOKEN_TTL_SECONDS);
});

test('기밀성(refresh token 저장): API는 refresh_tokens 테이블에 refresh token의 SHA-256 해시만 저장하고, refresh token의 값은 저장하지 않음', async () => {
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

test('인증(로그인): API는 같은 사용자가 두 번 로그인하면 refresh token 두 개에 서로 다른 familyId를 저장함', async () => {
  const first = await rowOf((await login('student3')).refreshToken);
  const second = await rowOf((await login('student3')).refreshToken);
  assert.ok(first && second, 'refresh token의 SHA-256 해시가 저장된 행이 없습니다');
  assert.notEqual(first.familyId, second.familyId);
});

// ---- POST /auth/refresh ----

function refresh(body) {
  return fetch(`${server.base}/auth/refresh`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

// 존재하지 않는 refresh token. 형식(base64url 43자)은 API가 발급하는 refresh token과 같다.
const UNKNOWN = 'A'.repeat(43);

// 교체로 폐기한 시각을 유예 시간(30초)보다 앞으로 옮긴다. 유예 시간이 지난 뒤에 같은 refresh token이 온 경우를 만든다.
async function passGrace(refreshToken) {
  await db.query(`update refresh_tokens set "rotatedAt" = "rotatedAt" - interval '31 seconds' where "tokenHash" = $1`, [sha256(refreshToken)]);
}

test('세션 관리(refresh token 교체): API는 Authorization 헤더 없이 유효한 refresh token만 보낸 요청에 200으로 응답하고, 새 access token과 새 refresh token을 발급함', async () => {
  const { refreshToken } = await login('student4');
  const res = await refresh({ refreshToken });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ['expiresIn', 'refreshToken', 'refreshTokenExpiresIn', 'token']);
  assert.equal(verifyToken(body.token, TOKEN_SECRET)?.sub, 'u4');
  assert.equal(body.expiresIn, 900);
  assert.ok(/^[A-Za-z0-9_-]{43}$/.test(body.refreshToken) && body.refreshToken !== refreshToken, '새 refresh token이 아닙니다');
  // 로그인한 뒤 1분 안에 교체했으므로 남은 초는 7일보다 1분 이상 짧지 않다.
  assert.ok(body.refreshTokenExpiresIn <= REFRESH_TOKEN_TTL_SECONDS && body.refreshTokenExpiresIn > REFRESH_TOKEN_TTL_SECONDS - 60);
});

test('세션 관리(refresh token 교체): API는 요청으로 받은 refresh token을 폐기하고, 새 refresh token에 이전 refresh token과 같은 userId, familyId, expiresAt을 저장함', async () => {
  const { refreshToken } = await login('student4');
  const before = await rowOf(refreshToken);
  const res = await refresh({ refreshToken });
  assert.equal(res.status, 200);
  const next = (await res.json()).refreshToken;

  assert.equal((await rowOf(refreshToken)).revoked, true);
  const row = await rowOf(next);
  assert.ok(row, '새 refresh token의 SHA-256 해시가 저장된 행이 없습니다');
  assert.equal(row.revoked, false);
  assert.equal(row.userId, before.userId);
  assert.equal(row.familyId, before.familyId);
  assert.equal(row.expiresAtMs, before.expiresAtMs);
});

test('입력값 검증: API는 POST /auth/refresh 요청에 request body가 없거나, refreshToken이 43자의 문자열이 아니거나, 선언하지 않은 필드가 포함된 경우 400으로 응답함', async () => {
  const noBody = await fetch(`${server.base}/auth/refresh`, { method: 'POST' });
  assert.equal(noBody.status, 400);
  for (const body of [{}, { refreshToken: 1 }, { refreshToken: ['x'] }, { refreshToken: '' }, { refreshToken: 'A'.repeat(42) }, { refreshToken: 'A'.repeat(44) }, { refreshToken: UNKNOWN, role: 'admin' }]) {
    const res = await refresh(body);
    assert.equal(res.status, 400, JSON.stringify(Object.keys(body)));
    assert.equal((await res.json()).error, 'bad_request');
  }
});

test('인증: API는 발급한 적이 없는 refresh token과 만료된 refresh token을 받으면 똑같이 401로 응답함', async () => {
  const unknown = await refresh({ refreshToken: UNKNOWN });
  assert.equal(unknown.status, 401);
  assert.deepEqual(await unknown.json(), { error: 'unauthorized' });

  const { refreshToken } = await login('student4');
  await db.query(`update refresh_tokens set "expiresAt" = '2000-01-01' where "tokenHash" = $1`, [sha256(refreshToken)]);
  const expired = await refresh({ refreshToken });
  assert.equal(expired.status, 401);
  assert.deepEqual(await expired.json(), { error: 'unauthorized' });
  // API는 만료된 refresh token이 포함된 요청을 받아도 만료된 refresh token을 폐기하지 않는다.
  assert.equal((await rowOf(refreshToken)).revoked, false);
});

test('세션 관리: API는 로그인 요청을 받으면 해당 사용자의 만료된 refresh token의 행을 삭제하고, 만료되지 않은 행과 다른 사용자의 행은 삭제하지 않음', async () => {
  const expired = (await login('student5')).refreshToken;
  const valid = (await login('student5')).refreshToken;
  const others = (await login('student6')).refreshToken;
  await db.query(`update refresh_tokens set "expiresAt" = '2000-01-01' where "tokenHash" = any($1)`, [[sha256(expired), sha256(others)]]);

  await login('student5');
  assert.equal(await rowOf(expired), undefined);
  assert.ok(await rowOf(valid));
  assert.ok(await rowOf(others));
});

test('재사용 탐지: API는 이미 폐기된 refresh token을 받으면 401로 응답하고, 같은 familyId에 폐기되지 않고 만료되지 않은 refresh token이 있으면 같은 familyId의 refresh token을 모두 폐기하며, 같은 사용자의 다른 familyId의 refresh token과 다른 사용자의 refresh token은 폐기하지 않음', async () => {
  const other = (await login('student4')).refreshToken;
  // student5가 노트북과 휴대폰에서 로그인한다. familyId가 서로 다른 행 두 개가 저장된다.
  const laptop1 = (await login('student5')).refreshToken;
  const phone1 = (await login('student5')).refreshToken;
  const laptop2 = (await (await refresh({ refreshToken: laptop1 })).json()).refreshToken;

  // 유예 시간이 지난 뒤에 공격자가 노트북에서 교체로 폐기된 laptop1을 POST /auth/refresh로 보낸다.
  await passGrace(laptop1);
  const reused = await refresh({ refreshToken: laptop1 });
  assert.equal(reused.status, 401);
  assert.deepEqual(await reused.json(), { error: 'unauthorized' });

  assert.equal((await rowOf(laptop2)).revoked, true);
  assert.equal((await refresh({ refreshToken: laptop2 })).status, 401);
  assert.equal((await rowOf(phone1)).revoked, false);
  assert.equal((await refresh({ refreshToken: phone1 })).status, 200);
  assert.equal((await rowOf(other)).revoked, false);
});

test('재사용 탐지: API는 이미 폐기된 refresh token을 받아도, 같은 familyId의 refresh token이 모두 폐기됐거나 만료됐으면 401로만 응답하고 어떤 refresh token도 폐기하지 않음', async () => {
  // familyId가 같은 refresh token이 모두 폐기된 경우: 테스트는 교체로 폐기된 laptop1을 POST /auth/refresh로 다시 보낸다. API가 laptop1과 familyId가 같은 refresh token을 모두 폐기한 뒤에 student6이 다시 로그인한다.
  const laptop1 = (await login('student6')).refreshToken;
  await refresh({ refreshToken: laptop1 });
  await passGrace(laptop1);
  assert.equal((await refresh({ refreshToken: laptop1 })).status, 401);
  const relogin = (await login('student6')).refreshToken;
  assert.equal((await refresh({ refreshToken: laptop1 })).status, 401);
  assert.equal((await rowOf(relogin)).revoked, false);

  // familyId가 같은 refresh token이 모두 만료된 경우: 교체 전 행과 교체한 새 행의 expiresAt을 지난 시각으로 바꾼다.
  const old1 = (await login('student6')).refreshToken;
  const old2 = (await (await refresh({ refreshToken: old1 })).json()).refreshToken;
  await db.query(`update refresh_tokens set "expiresAt" = '2000-01-01' where "tokenHash" = any($1)`, [[sha256(old1), sha256(old2)]]);
  await passGrace(old1);
  assert.equal((await refresh({ refreshToken: old1 })).status, 401);
  assert.equal((await rowOf(old2)).revoked, false);
  assert.equal((await rowOf(relogin)).revoked, false);
  assert.equal((await refresh({ refreshToken: relogin })).status, 200);
});

test('재사용 탐지(유예 시간): API는 같은 refresh token을 보낸 요청 두 개를 동시에 받으면 한 요청에만 200으로 응답하고, 200 응답을 통해 발급한 refresh token은 폐기하지 않음', async () => {
  for (let round = 0; round < 5; round++) {
    const { refreshToken } = await login('student2');
    const results = await Promise.all([refresh({ refreshToken }), refresh({ refreshToken })]);
    assert.deepEqual(results.map((res) => res.status).sort(), [200, 401], `${round}번째`);
    const issued = (await results.find((res) => res.status === 200).json()).refreshToken;
    assert.equal((await rowOf(issued)).revoked, false, `${round}번째`);
  }
});

test('재사용 탐지(유예 시간): API는 교체한 지 30초가 지나지 않은 이전 refresh token을 받으면 401로만 응답하고 어떤 refresh token도 폐기하지 않으며, 30초가 지난 뒤에 받으면 같은 familyId의 refresh token을 모두 폐기함', async () => {
  const first = (await login('student2')).refreshToken;
  const second = (await (await refresh({ refreshToken: first })).json()).refreshToken;
  assert.equal((await refresh({ refreshToken: first })).status, 401);
  assert.equal((await rowOf(second)).revoked, false);
  await passGrace(first);
  assert.equal((await refresh({ refreshToken: first })).status, 401);
  assert.equal((await rowOf(second)).revoked, true);
});

test('세션 관리(refresh token 교체): API는 교체 응답의 refreshTokenExpiresIn에 이전 refresh token이 만료될 때까지 남은 초를 포함함', async () => {
  const { refreshToken } = await login('student4');
  // 교체 전 행의 expiresAt을 600초 뒤로 바꾼다.
  await db.query(`update refresh_tokens set "expiresAt" = "expiresAt" - interval '604200 seconds' where "tokenHash" = $1`, [sha256(refreshToken)]);
  const res = await refresh({ refreshToken });
  assert.equal(res.status, 200);
  const { refreshTokenExpiresIn } = await res.json();
  assert.ok(refreshTokenExpiresIn <= 600 && refreshTokenExpiresIn > 540, `refreshTokenExpiresIn: ${refreshTokenExpiresIn}`);
});

test('재사용 탐지: API는 이미 폐기된 refresh token을 받은 요청을 처리하는 동안 같은 familyId의 교체 트랜잭션이 커밋되면, 커밋된 교체 트랜잭션에서 발급된 refresh token도 폐기함', async () => {
  const first = (await login('instructor1')).refreshToken;
  const second = (await (await refresh({ refreshToken: first })).json()).refreshToken;
  const third = randomBytes(32).toString('base64url');
  // API의 교체 트랜잭션과 같은 순서(users 행의 락, 교체 전 행의 폐기, 새 행의 저장)로 트랜잭션을 열어 두고, 커밋하기 전에 폐기된 first를 보낸다.
  const tx = new pg.Client({ connectionString: DATABASE_URL });
  await tx.connect();
  try {
    await tx.query('begin');
    await tx.query('select 1 from users where id = $1 for no key update', ['i1']);
    await tx.query(`update refresh_tokens set "revokedAt" = now() where "tokenHash" = $1`, [sha256(second)]);
    await tx.query(
      `insert into refresh_tokens (id, "userId", "familyId", "tokenHash", "expiresAt")
         select gen_random_uuid(), "userId", "familyId", $2, "expiresAt" from refresh_tokens where "tokenHash" = $1`,
      [sha256(second), sha256(third)],
    );
    await passGrace(first);
    const reused = refresh({ refreshToken: first });
    await new Promise((resolve) => setTimeout(resolve, 300));
    await tx.query('commit');
    assert.equal((await reused).status, 401);
  } finally {
    await tx.end();
  }
  assert.equal((await rowOf(third)).revoked, true);
});

test('기밀성(서버 로그): 서버 로그에 refresh token 값이 없음 (로그인 응답, POST /auth/refresh의 request body와 response body)', async () => {
  const issued = (await login('admin1')).refreshToken;
  const rotated = (await (await refresh({ refreshToken: issued })).json()).refreshToken;
  const unknown = 'B'.repeat(43);
  assert.equal((await refresh({ refreshToken: unknown })).status, 401);

  const output = server.output();
  assert.ok(!output.includes(issued), '로그인 응답의 refresh token이 서버 로그에 있습니다');
  assert.ok(!output.includes(rotated), 'POST /auth/refresh가 발급한 refresh token이 서버 로그에 있습니다');
  assert.ok(!output.includes(unknown), '존재하지 않는 refresh token이 서버 로그에 있습니다');
});

// ---- POST /auth/logout ----

function logout(body) {
  return fetch(`${server.base}/auth/logout`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('세션 관리(로그아웃): API는 Authorization 헤더 없이 refresh token만 보낸 로그아웃 요청에 204로 응답하고, 요청으로 받은 refresh token을 폐기함', async () => {
  const { refreshToken } = await login('student4');
  const res = await logout({ refreshToken });
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
  assert.equal((await rowOf(refreshToken)).revoked, true);
  assert.equal((await refresh({ refreshToken })).status, 401);
});

test('세션 관리(로그아웃): API는 발급한 적이 없는 refresh token이나 이미 폐기된 refresh token을 받아도 로그아웃 요청에 204로 응답함', async () => {
  assert.equal((await logout({ refreshToken: UNKNOWN })).status, 204);
  const { refreshToken } = await login('student4');
  assert.equal((await logout({ refreshToken })).status, 204);
  assert.equal((await logout({ refreshToken })).status, 204);
});

test('입력값 검증: API는 POST /auth/logout 요청에 request body가 없거나, refreshToken이 43자의 문자열이 아니거나, 선언하지 않은 필드가 포함된 경우 400으로 응답함', async () => {
  const noBody = await fetch(`${server.base}/auth/logout`, { method: 'POST' });
  assert.equal(noBody.status, 400);
  for (const body of [{}, { refreshToken: 1 }, { refreshToken: ['x'] }, { refreshToken: '' }, { refreshToken: 'A'.repeat(42) }, { refreshToken: 'A'.repeat(44) }, { refreshToken: UNKNOWN, role: 'admin' }]) {
    const res = await logout(body);
    assert.equal(res.status, 400, JSON.stringify(Object.keys(body)));
    assert.equal((await res.json()).error, 'bad_request');
  }
});

test('재사용 탐지: API는 로그아웃으로 폐기된 refresh token을 받으면 401로만 응답하고, 다른 familyId의 refresh token은 폐기하지 않음', async () => {
  // student6이 노트북과 휴대폰에서 로그인한 뒤, 노트북의 refresh token으로 POST /auth/logout을 보낸다.
  const laptop = (await login('student6')).refreshToken;
  const phone = (await login('student6')).refreshToken;
  assert.equal((await logout({ refreshToken: laptop })).status, 204);
  assert.equal((await refresh({ refreshToken: laptop })).status, 401);
  assert.equal((await rowOf(phone)).revoked, false);
  assert.equal((await refresh({ refreshToken: phone })).status, 200);
});

test('세션 관리(로그아웃): API는 이미 교체되어 폐기된 refresh token을 받아도 같은 familyId의 refresh token을 모두 폐기함', async () => {
  // 공격자가 student4의 refresh token 1을 먼저 교체해 refresh token 2를 받은 뒤, student4가 refresh token 1로 로그아웃한다.
  const first = (await login('student4')).refreshToken;
  const res = await refresh({ refreshToken: first });
  assert.equal(res.status, 200);
  const second = (await res.json()).refreshToken;
  assert.equal((await logout({ refreshToken: first })).status, 204);
  assert.equal((await rowOf(second)).revoked, true);
  assert.equal((await refresh({ refreshToken: second })).status, 401);
});

test('기밀성(서버 로그): 서버 로그에 refresh token 값이 없음 (POST /auth/logout의 request body)', async () => {
  const { refreshToken } = await login('admin1');
  assert.equal((await logout({ refreshToken })).status, 204);
  assert.ok(!server.output().includes(refreshToken), 'POST /auth/logout에 보낸 refresh token이 서버 로그에 있습니다');
});
