// 신청 조회 테스트
// API를 띄우고 HTTP 요청을 보낸다(앱 계층, L7). DB는 실제 PostgreSQL을 쓴다.
import { test, before, after } from 'node:test';
import assert from 'node:assert/strict';
import { bearerFor, startServer } from './helpers.mjs';

let server;
const auth = {};
before(async () => {
  server = await startServer(4195);
  for (const name of ['student1', 'student2', 'instructor1', 'instructor2', 'admin1']) {
    auth[name] = await bearerFor(server.base, name);
  }
});
after(async () => {
  await server?.stop();
});

const get = (path, authorization) => fetch(`${server.base}${path}`, { headers: authorization ? { authorization } : {} });
const ids = async (res) => (await res.json()).map((e) => e.id);

test('내 신청 목록: API는 학생의 요청에 본인의 신청만으로 응답함', async () => {
  const res = await get('/enrollments', auth.student1);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), [{ id: 'e1', userId: 'u1', courseId: 'c1', phone: '010-0000-0001' }]);
  assert.deepEqual(await ids(await get('/enrollments', auth.student2)), ['e2', 'e3']);
});

test('내 신청 목록: API는 강사의 요청에 담당 강의의 신청만으로, 관리자의 요청에 전체 신청으로 응답함', async () => {
  assert.deepEqual(await ids(await get('/enrollments', auth.instructor1)), ['e1', 'e2']);
  assert.deepEqual(await ids(await get('/enrollments', auth.instructor2)), ['e3']);
  assert.deepEqual(await ids(await get('/enrollments', auth.admin1)), ['e1', 'e2', 'e3']);
});

test('신청 한 건: API는 학생이 본인의 신청을 조회하면 200으로, 다른 사용자의 신청을 조회하면 403으로 응답함', async () => {
  const mine = await get('/enrollments/e1', auth.student1);
  assert.equal(mine.status, 200);
  assert.equal((await mine.json()).userId, 'u1');

  const others = await get('/enrollments/e2', auth.student1);
  assert.equal(others.status, 403);
  assert.deepEqual(await others.json(), { error: 'forbidden' });
});

test('신청 한 건: API는 강사가 담당 강의의 신청을 조회하면 200으로, 다른 강사가 담당하는 강의의 신청을 조회하면 403으로 응답함', async () => {
  assert.equal((await get('/enrollments/e1', auth.instructor1)).status, 200);
  assert.equal((await get('/enrollments/e3', auth.instructor1)).status, 403);
});

test('신청 한 건: API는 관리자의 요청에 200으로, 존재하지 않는 신청 id로 온 요청에 404로 응답함', async () => {
  assert.equal((await get('/enrollments/e3', auth.admin1)).status, 200);
  const missing = await get('/enrollments/no-such-id', auth.admin1);
  assert.equal(missing.status, 404);
  assert.equal((await get('/enrollments/e1%00', auth.admin1)).status, 404);
  assert.deepEqual(await missing.json(), { error: 'not_found' });
});

test('전체 신청 목록: API는 관리자의 요청에 200과 신청 3건으로 응답함', async () => {
  const res = await get('/admin/enrollments', auth.admin1);
  assert.equal(res.status, 200);
  assert.deepEqual(await ids(res), ['e1', 'e2', 'e3']);
});

test('신청 조회: API는 내 신청 목록, 신청 한 건, 전체 신청 목록을 조회하는 요청이 있으면 memo를 포함하지 않은 응답을 보냄', async () => {
  const responses = [
    await (await get('/enrollments', auth.student1)).json(),
    [await (await get('/enrollments/e1', auth.student1)).json()],
    await (await get('/admin/enrollments', auth.admin1)).json(),
  ];
  for (const rows of responses) {
    for (const row of rows) assert.ok(!('memo' in row), `응답의 키: ${Object.keys(row).join(', ')}`);
  }
});
