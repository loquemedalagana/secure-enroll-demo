// refresh token 테스트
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

test('로그인: 43자 base64url refresh token 및 만료 604800초 반환', async () => {
  const body = await login('student3');
  assert.ok(typeof body.refreshToken === 'string' && /^[A-Za-z0-9_-]{43}$/.test(body.refreshToken), 'refreshToken이 base64url 43자가 아닙니다');
  assert.equal(body.refreshTokenExpiresIn, REFRESH_TOKEN_TTL_SECONDS);
});

test('기밀성: refresh_tokens 테이블에 SHA-256 해시만 저장', async () => {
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

test('로그인: 동일 사용자 재로그인 시 서로 다른 familyId 발급', async () => {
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

test('refresh 교체: Authorization 없이 유효 refresh token만으로 새 토큰 쌍 발급', async () => {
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

test('refresh 교체: 기존 토큰 폐기, 새 토큰에 userId·familyId·expiresAt 승계', async () => {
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

test('입력값 검증: /auth/refresh body 누락·형식 오류·미선언 필드 400', async () => {
  const noBody = await fetch(`${server.base}/auth/refresh`, { method: 'POST' });
  assert.equal(noBody.status, 400);
  for (const body of [{}, { refreshToken: 1 }, { refreshToken: ['x'] }, { refreshToken: '' }, { refreshToken: 'A'.repeat(42) }, { refreshToken: 'A'.repeat(44) }, { refreshToken: UNKNOWN, role: 'admin' }]) {
    const res = await refresh(body);
    assert.equal(res.status, 400, JSON.stringify(Object.keys(body)));
    assert.equal((await res.json()).error, 'bad_request');
  }
});

test('인증: 미발급·만료 refresh token 모두 401', async () => {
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

test('세션 정리: 로그인 시 본인 만료 행만 삭제', async () => {
  const expired = (await login('student5')).refreshToken;
  const valid = (await login('student5')).refreshToken;
  const others = (await login('student6')).refreshToken;
  await db.query(`update refresh_tokens set "expiresAt" = '2000-01-01' where "tokenHash" = any($1)`, [[sha256(expired), sha256(others)]]);

  await login('student5');
  assert.equal(await rowOf(expired), undefined);
  assert.ok(await rowOf(valid));
  assert.ok(await rowOf(others));
});

test('재사용 탐지: 폐기된 토큰 재사용 시 401 및 동일 family 전체 폐기(타 family·타 사용자 유지)', async () => {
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

test('재사용 탐지: 동일 family가 이미 모두 폐기·만료된 경우 추가 폐기 없이 401', async () => {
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

test('재사용 탐지(유예): 동시 refresh 요청 2건 중 1건만 200, 새 토큰 유지', async () => {
  for (let round = 0; round < 5; round++) {
    const { refreshToken } = await login('student2');
    const results = await Promise.all([refresh({ refreshToken }), refresh({ refreshToken })]);
    assert.deepEqual(results.map((res) => res.status).sort(), [200, 401], `${round}번째`);
    const issued = (await results.find((res) => res.status === 200).json()).refreshToken;
    assert.equal((await rowOf(issued)).revoked, false, `${round}번째`);
  }
});

test('재사용 탐지(유예): 교체 후 30초 이내 재요청은 401만, 30초 경과 후에는 family 전체 폐기', async () => {
  const first = (await login('student2')).refreshToken;
  const second = (await (await refresh({ refreshToken: first })).json()).refreshToken;
  assert.equal((await refresh({ refreshToken: first })).status, 401);
  assert.equal((await rowOf(second)).revoked, false);
  await passGrace(first);
  assert.equal((await refresh({ refreshToken: first })).status, 401);
  assert.equal((await rowOf(second)).revoked, true);
});

test('refresh 교체: 응답 refreshTokenExpiresIn에 기존 만료까지 남은 초 반환', async () => {
  const { refreshToken } = await login('student4');
  // 교체 전 행의 expiresAt을 600초 뒤로 바꾼다.
  await db.query(`update refresh_tokens set "expiresAt" = "expiresAt" - interval '604200 seconds' where "tokenHash" = $1`, [sha256(refreshToken)]);
  const res = await refresh({ refreshToken });
  assert.equal(res.status, 200);
  const { refreshTokenExpiresIn } = await res.json();
  assert.ok(refreshTokenExpiresIn <= 600 && refreshTokenExpiresIn > 540, `refreshTokenExpiresIn: ${refreshTokenExpiresIn}`);
});

test('재사용 탐지(동시성): 폐기 처리 중 커밋된 동일 family 새 토큰도 폐기', async () => {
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

test('기밀성(로그): 로그인·refresh 요청/응답의 refresh token 서버 로그 미노출', async () => {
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

test('로그아웃: refresh token만으로 204 및 해당 토큰 폐기', async () => {
  const { refreshToken } = await login('student4');
  const res = await logout({ refreshToken });
  assert.equal(res.status, 204);
  assert.equal(await res.text(), '');
  assert.equal((await rowOf(refreshToken)).revoked, true);
  assert.equal((await refresh({ refreshToken })).status, 401);
});

test('로그아웃: 미발급·기폐기 토큰에도 멱등하게 204', async () => {
  assert.equal((await logout({ refreshToken: UNKNOWN })).status, 204);
  const { refreshToken } = await login('student4');
  assert.equal((await logout({ refreshToken })).status, 204);
  assert.equal((await logout({ refreshToken })).status, 204);
});

test('입력값 검증: /auth/logout body 누락·형식 오류·미선언 필드 400', async () => {
  const noBody = await fetch(`${server.base}/auth/logout`, { method: 'POST' });
  assert.equal(noBody.status, 400);
  for (const body of [{}, { refreshToken: 1 }, { refreshToken: ['x'] }, { refreshToken: '' }, { refreshToken: 'A'.repeat(42) }, { refreshToken: 'A'.repeat(44) }, { refreshToken: UNKNOWN, role: 'admin' }]) {
    const res = await logout(body);
    assert.equal(res.status, 400, JSON.stringify(Object.keys(body)));
    assert.equal((await res.json()).error, 'bad_request');
  }
});

test('재사용 탐지: 로그아웃 폐기 토큰 재사용 시 401(타 family 유지)', async () => {
  // student6이 노트북과 휴대폰에서 로그인한 뒤, 노트북의 refresh token으로 POST /auth/logout을 보낸다.
  const laptop = (await login('student6')).refreshToken;
  const phone = (await login('student6')).refreshToken;
  assert.equal((await logout({ refreshToken: laptop })).status, 204);
  assert.equal((await refresh({ refreshToken: laptop })).status, 401);
  assert.equal((await rowOf(phone)).revoked, false);
  assert.equal((await refresh({ refreshToken: phone })).status, 200);
});

test('로그아웃: 이미 교체된 이전 토큰으로 로그아웃 시 동일 family 전체 폐기', async () => {
  // 공격자가 student4의 refresh token 1을 먼저 교체해 refresh token 2를 받은 뒤, student4가 refresh token 1로 로그아웃한다.
  const first = (await login('student4')).refreshToken;
  const res = await refresh({ refreshToken: first });
  assert.equal(res.status, 200);
  const second = (await res.json()).refreshToken;
  assert.equal((await logout({ refreshToken: first })).status, 204);
  assert.equal((await rowOf(second)).revoked, true);
  assert.equal((await refresh({ refreshToken: second })).status, 401);
});

test('기밀성(로그): /auth/logout 요청의 refresh token 서버 로그 미노출', async () => {
  const { refreshToken } = await login('admin1');
  assert.equal((await logout({ refreshToken })).status, 204);
  assert.ok(!server.output().includes(refreshToken), 'POST /auth/logout에 보낸 refresh token이 서버 로그에 있습니다');
});
