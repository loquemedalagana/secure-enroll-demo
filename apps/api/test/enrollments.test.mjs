// 신청 조회 테스트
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

test('신청 목록: 학생은 본인 신청만 조회', async () => {
  const res = await get('/enrollments', auth.student1);
  assert.equal(res.status, 200);
  assert.equal(res.headers.get('cache-control'), 'no-store');
  assert.deepEqual(await res.json(), [{ id: 'e1', userId: 'u1', courseId: 'c1', phone: '010-0000-0001' }]);
  assert.deepEqual(await ids(await get('/enrollments', auth.student2)), ['e2', 'e3']);
});

test('신청 목록: 강사는 담당 강의만, 관리자는 전체 조회', async () => {
  assert.deepEqual(await ids(await get('/enrollments', auth.instructor1)), ['e1', 'e2']);
  assert.deepEqual(await ids(await get('/enrollments', auth.instructor2)), ['e3']);
  assert.deepEqual(await ids(await get('/enrollments', auth.admin1)), ['e1', 'e2', 'e3']);
});

test('신청 단건: 학생 본인 200, 타인 403', async () => {
  const mine = await get('/enrollments/e1', auth.student1);
  assert.equal(mine.status, 200);
  assert.equal((await mine.json()).userId, 'u1');

  const others = await get('/enrollments/e2', auth.student1);
  assert.equal(others.status, 403);
  assert.deepEqual(await others.json(), { error: 'forbidden' });
});

test('신청 단건: 강사 담당 강의 200, 타 강의 403', async () => {
  assert.equal((await get('/enrollments/e1', auth.instructor1)).status, 200);
  assert.equal((await get('/enrollments/e3', auth.instructor1)).status, 403);
});

test('신청 단건: 관리자 200, 미존재 id 404', async () => {
  assert.equal((await get('/enrollments/e3', auth.admin1)).status, 200);
  const missing = await get('/enrollments/no-such-id', auth.admin1);
  assert.equal(missing.status, 404);
  assert.equal((await get('/enrollments/e1%00', auth.admin1)).status, 404);
  assert.deepEqual(await missing.json(), { error: 'not_found' });
});

test('전체 신청 목록: 관리자 조회 시 200·3건', async () => {
  const res = await get('/admin/enrollments', auth.admin1);
  assert.equal(res.status, 200);
  assert.deepEqual(await ids(res), ['e1', 'e2', 'e3']);
});

test('신청 조회: 목록·단건·전체 응답에 memo 미포함', async () => {
  const responses = [
    await (await get('/enrollments', auth.student1)).json(),
    [await (await get('/enrollments/e1', auth.student1)).json()],
    await (await get('/admin/enrollments', auth.admin1)).json(),
  ];
  for (const rows of responses) {
    for (const row of rows) assert.ok(!('memo' in row), `응답의 키: ${Object.keys(row).join(', ')}`);
  }
});
