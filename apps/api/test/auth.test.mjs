// 인증 테스트: 로그인, 입력값 검증, 전역 인증 Guard
// API를 띄우고 HTTP 요청을 보낸다(앱 계층, L7). DB는 실제 PostgreSQL을 쓴다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import pg from 'pg';
import { issueToken, verifyToken } from '../dist/auth/token.js';
import { DATABASE_URL, TOKEN_SECRET, startServer } from './helpers.mjs';

let server;
before(async () => {
  server = await startServer(4196);
});
after(async () => {
  await server?.stop();
});

function login(body) {
  return fetch(`${server.base}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify(body),
  });
}

test('인증(로그인): API는 아이디와 비밀번호를 올바르게 입력한 로그인 요청에 200으로 응답하고, access token의 페이로드의 sub는 로그인한 사용자의 id이며, 응답의 Cache-Control은 no-store임', async () => {
  const res = await login({ username: 'student1', password: 'student1-pass' });
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  const body = await res.json();
  assert.deepEqual(Object.keys(body).sort(), ['csrfToken', 'expiresIn', 'refreshToken', 'refreshTokenExpiresIn', 'token']);
  assert.equal(body.expiresIn, 900);
  assert.equal(verifyToken(body.token, TOKEN_SECRET)?.sub, 'u1');
});

test('인증(로그인): API는 비밀번호를 잘못 입력한 로그인 요청과 존재하지 않는 아이디로 보낸 로그인 요청에 똑같이 401로 응답함', async () => {
  const wrong = await login({ username: 'student1', password: 'student2-pass' });
  const unknown = await login({ username: 'nobody', password: 'student1-pass' });
  assert.equal(wrong.status, 401);
  assert.equal(unknown.status, 401);
  assert.deepEqual(await wrong.json(), { error: 'unauthorized' });
  assert.deepEqual(await unknown.json(), { error: 'unauthorized' });
});

test('입력값 검증: API는 로그인 요청의 request body에 필드가 빠지거나 비어 있으면 400으로 응답하고, 어느 필드가 잘못됐는지 응답의 details에 포함함', async () => {
  for (const body of [{}, { username: 'student1' }, { password: 'student1-pass' }, { username: '', password: 'student1-pass' }]) {
    const res = await login(body);
    assert.equal(res.status, 400, JSON.stringify(body));
    const json = await res.json();
    assert.equal(json.error, 'bad_request');
    assert.ok(Array.isArray(json.details) && json.details.length > 0);
  }
});

test('입력값 검증: API는 로그인 요청의 request body에 선언하지 않은 필드(role)가 있으면 400으로 응답함', async () => {
  const res = await login({ username: 'student1', password: 'student1-pass', role: 'admin' });
  assert.equal(res.status, 400);
  assert.match((await res.json()).details.join(' '), /role/);
});

test('입력값 검증: API는 로그인 요청의 username이 문자열이 아니면(객체, 배열, 숫자) 400으로 응답함', async () => {
  for (const username of [{ $ne: null }, ['student1'], 1]) {
    const res = await login({ username, password: 'student1-pass' });
    assert.equal(res.status, 400, JSON.stringify(username));
  }
});

test('입력값 검증: API는 로그인 요청의 username에 널 바이트가 포함되어 있으면 400으로 응답함', async () => {
  const res = await login({ username: 'student1\0', password: 'student1-pass' });
  assert.equal(res.status, 400);
});

test('입력값 검증: API는 상한보다 긴 비밀번호를 받으면 400으로 응답하고, 오류 응답에 입력값을 포함하지 않음', async () => {
  const secret = 'S3cret-value-that-must-not-echo';
  const res = await login({ username: 'student1', password: secret.repeat(10) });
  assert.equal(res.status, 400);
  assert.ok(!(await res.text()).includes(secret));

  const denied = await login({ username: 'student1', password: secret });
  assert.equal(denied.status, 401);
  assert.ok(!(await denied.text()).includes(secret));
});

test('기밀성(서버 로그): 서버 로그에 비밀번호와 access token 값이 없음', async () => {
  const res = await login({ username: 'admin1', password: 'admin1-pass' });
  assert.equal(res.status, 200);
  const { token } = await res.json();
  assert.equal(typeof token, 'string');
  await login({ username: 'admin1', password: 'wrong-pass-for-log-check' });
  const output = server.output();
  assert.ok(!output.includes('admin1-pass'));
  assert.ok(!output.includes('wrong-pass-for-log-check'));
  assert.ok(!output.includes(token));
});

// 결함 3(docs/v2-defects.md)을 잡는다. 이 테스트는 로그인 응답으로 받은 토큰을 Authorization 헤더에 넣어 GET /auth/me를 요청한 뒤,
// 받은 토큰이 서버 로그에 없는지 확인한다. 바로 위의 '서버 로그에 비밀번호와 토큰 값이 없음' 테스트는 토큰을 Authorization 헤더에 넣어
// 요청하지 않아서, 인증 Guard가 헤더의 토큰을 서버 로그에 기록하는지 확인하지 못한다.
test('기밀성(서버 로그): 서버 로그에 요청으로 받은 access token 값이 없음 (유효한 access token, 유효하지 않은 access token)', async () => {
  const valid = await tokenFor('student1');
  assert.equal((await me(`Bearer ${valid}`)).status, 200);
  // 유효하지 않은 토큰도 서버 로그에 남으면 안 된다. 다른 테스트의 토큰과 겹치지 않는 값을 쓴다.
  const wrong = 'bG9nLWNoZWNrLXdyb25nLXRva2Vu.bm90LWEtcmVhbC1zaWduYXR1cmU';
  assert.equal((await me(`Bearer ${wrong}`)).status, 401);

  const output = server.output();
  // assert가 실패할 때 토큰 값을 테스트 로그에 기록하지 않도록 문구를 직접 준다.
  assert.ok(!output.includes(valid), '유효한 토큰이 서버 로그에 있습니다');
  assert.ok(!output.includes(wrong), '유효하지 않은 토큰이 서버 로그에 있습니다');
});

// ---- 전역 인증 Guard ----

async function tokenFor(username) {
  const res = await login({ username, password: `${username}-pass` });
  assert.equal(res.status, 200);
  return (await res.json()).token;
}

function me(authorization) {
  return fetch(`${server.base}/auth/me`, { headers: authorization === undefined ? {} : { authorization } });
}

async function assertUnauthorized(res, label) {
  assert.equal(res.status, 401, label);
  assert.deepEqual(await res.json(), { error: 'unauthorized' }, label);
}

test('인증: API는 유효한 access token을 받으면 200으로 응답하고, 응답에 요청한 사람의 id와 역할을 포함함', async () => {
  const student = await me(`Bearer ${await tokenFor('student1')}`);
  assert.equal(student.status, 200);
  assert.deepEqual(await student.json(), { id: 'u1', role: 'student' });

  const admin = await me(`Bearer ${await tokenFor('admin1')}`);
  assert.deepEqual(await admin.json(), { id: 'a1', role: 'admin' });
});

test('인증: API는 access token이 없거나 Authorization 헤더의 형식이 잘못된 요청에 401로 응답함', async () => {
  const token = await tokenFor('student1');
  await assertUnauthorized(await me(undefined), '헤더 없음');
  for (const header of ['Bearer', 'Bearer ', token, `Basic ${token}`, `Bearer ${token} extra`, `Bearer ${token}.extra`]) {
    await assertUnauthorized(await me(header), header.slice(0, 12));
  }
});

test('무결성: API는 페이로드의 sub를 관리자(a1)로 바꾼 access token을 받으면 401로 응답함', async () => {
  const [header, body, signature] = (await tokenFor('student1')).split('.');
  const payload = JSON.parse(Buffer.from(body, 'base64url').toString());
  const forged = Buffer.from(JSON.stringify({ ...payload, sub: 'a1' })).toString('base64url');
  await assertUnauthorized(await me(`Bearer ${header}.${forged}.${signature}`), '변조');
});

test('무결성(alg 확인): API는 헤더를 {"alg":"none","typ":"JWT"}로 바꾼 access token을 받으면 401로 응답함', async () => {
  const [, body, signature] = (await tokenFor('student1')).split('.');
  const none = Buffer.from(JSON.stringify({ alg: 'none', typ: 'JWT' })).toString('base64url');
  await assertUnauthorized(await me(`Bearer ${none}.${body}.`), '서명이 빈 문자열');
  await assertUnauthorized(await me(`Bearer ${none}.${body}.${signature}`), '서명은 그대로');
});

test('인증: API는 만료된 access token을 받으면 401로 응답함', async () => {
  // 서버와 같은 키로, 발급 시각을 15분 1초 전으로 해서 만든다.
  const expired = issueToken('u1', TOKEN_SECRET, Date.now() - 901 * 1000);
  await assertUnauthorized(await me(`Bearer ${expired}`), '만료');
  // 같은 키로 지금 발급한 토큰에는 API가 200으로 응답한다. 앞의 401이 만료 때문이라는 것을 확인한다.
  assert.equal((await me(`Bearer ${issueToken('u1', TOKEN_SECRET)}`)).status, 200);
});

test('메시지 인증: API는 다른 키로 서명한 access token과 존재하지 않는 사용자의 access token을 받으면 401로 응답함', async () => {
  await assertUnauthorized(await me(`Bearer ${issueToken('a1', 'attacker-chosen-secret-00000000000000')}`), '다른 키');
  await assertUnauthorized(await me(`Bearer ${issueToken('no-such-user', TOKEN_SECRET)}`), '존재하지 않는 사용자');
});

test('인가(RBAC): API는 역할을 access token이 아니라 DB에서 읽으므로, DB에서 역할을 바꾸면 같은 access token을 보낸 다음 요청에 바뀐 역할로 응답함', async () => {
  const token = await tokenFor('instructor2');
  const db = new pg.Client({ connectionString: DATABASE_URL });
  await db.connect();
  try {
    assert.deepEqual(await (await me(`Bearer ${token}`)).json(), { id: 'i2', role: 'instructor' });
    await db.query(`update users set role = 'student' where id = 'i2'`);
    assert.deepEqual(await (await me(`Bearer ${token}`)).json(), { id: 'i2', role: 'student' });
  } finally {
    await db.query(`update users set role = 'instructor' where id = 'i2'`);
    await db.end();
  }
});

test('인증(공개 경로): API는 @Public이 붙은 경로(헬스 체크, 로그인)에서 access token 없는 요청에 200으로 응답함', async () => {
  assert.equal((await fetch(`${server.base}/health/live`)).status, 200);
  assert.equal((await fetch(`${server.base}/health/ready`)).status, 200);
  assert.equal((await login({ username: 'student1', password: 'student1-pass' })).status, 200);
});
