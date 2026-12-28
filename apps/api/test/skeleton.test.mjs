// API 골격 테스트: 헬스 체크, 오류 응답 형식, 시작 조건, 시드
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { DATABASE_URL, TOKEN_SECRET, runUntilExit, startServer } from './helpers.mjs';

let server;
before(async () => {
  server = await startServer(4199);
});
after(async () => {
  await server?.stop();
});

test('헬스 체크: GET /health/live 200', async () => {
  const res = await fetch(`${server.base}/health/live`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('헬스 체크: GET /health/ready 200 (DB 쿼리 정상)', async () => {
  const res = await fetch(`${server.base}/health/ready`);
  assert.equal(res.status, 200);
  assert.deepEqual(await res.json(), { status: 'ok' });
});

test('헬스 체크: DB 단절 시 /health/ready 503, /health/live 200', async () => {
  // 아무것도 듣지 않는 포트를 DB 주소로 준다.
  const down = await startServer(4198, { DATABASE_URL: 'postgresql://enroll:dummy-local-only@127.0.0.1:1/enroll' });
  try {
    const ready = await fetch(`${down.base}/health/ready`);
    assert.equal(ready.status, 503);
    assert.deepEqual(await ready.json(), { error: 'service_unavailable' });
    assert.equal((await fetch(`${down.base}/health/live`)).status, 200);
  } finally {
    await down.stop();
  }
});

test('오류 형식: 미등록 경로 404 및 error 필드만 반환', async () => {
  const res = await fetch(`${server.base}/no-such-path`);
  assert.equal(res.status, 404);
  assert.deepEqual(await res.json(), { error: 'not_found' });
});

test('오류 형식: 잘못된 JSON 400(스택·경로 미노출)', async () => {
  const res = await fetch(`${server.base}/health/live`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: '{"broken": ',
  });
  assert.equal(res.status, 400);
  const text = await res.text();
  assert.deepEqual(JSON.parse(text), { error: 'bad_request' });
  assert.doesNotMatch(text, /at |node_modules|\.js|SyntaxError|Unexpected/);
});

test('보안 헤더: X-Powered-By 미노출', async () => {
  const res = await fetch(`${server.base}/health/live`);
  assert.equal(res.headers.get('x-powered-by'), null);
});

test('시작 조건: DATABASE_URL 누락 시 기동 거부', async () => {
  const { code } = await runUntilExit({ PORT: '4197', TOKEN_SECRET });
  assert.notEqual(code, 0);
  assert.notEqual(code, null);
});

test('시작 조건: TOKEN_SECRET 누락·32자 미만 시 기동 거부', async () => {
  for (const env of [{}, { TOKEN_SECRET: 'too-short' }]) {
    const { code } = await runUntilExit({ PORT: '4197', DATABASE_URL, ...env });
    assert.notEqual(code, 0);
    assert.notEqual(code, null);
  }
});

test('시드: 사용자 9·강의 4·신청 3 및 비밀번호 해시 저장', async () => {
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    const count = async (table) => Number((await db.query(`select count(*) from ${table}`)).rows[0].count);
    assert.equal(await count('users'), 9);
    assert.equal(await count('courses'), 4);
    assert.equal(await count('enrollments'), 3);

    const { rows } = await db.query('select username, "passwordHash" from users');
    for (const { username, passwordHash } of rows) {
      assert.match(passwordHash, /^scrypt\$[0-9a-f]{32}\$[0-9a-f]{64}$/, username);
      assert.ok(!passwordHash.includes(`${username}-pass`), username);
    }
    // 솔트가 사용자마다 달라서 해시가 서로 겹치지 않는다.
    assert.equal(new Set(rows.map((r) => r.passwordHash)).size, rows.length);
  } finally {
    await db.end();
  }
});
