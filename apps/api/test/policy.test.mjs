// can() 단위 테스트: 역할 × 행위 × 소유 여부. 앞의 16건은 v1(apps/web/tests/policy.test.mjs)과 같은 경우이고, 그 뒤는 API에 새로 생긴 행위다.
// 빌드한 결과물(dist/authz/policy.js)을 직접 불러온다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can, enrollmentScope } from '../dist/authz/policy.js';

const student = { id: 'u1', role: 'student' };
const instructor = { id: 'i1', role: 'instructor' };
const admin = { id: 'a1', role: 'admin' };

const mine = { ownerId: 'u1', instructorId: 'i1' };
const others = { ownerId: 'u2', instructorId: 'i2' };

const cases = [
  // [설명, 주체, 행위, 리소스, 기대값]
  ['can()은 비로그인 요청의 신청 조회를 거부함', null, 'enrollment:read', mine, false],
  ['can()은 비로그인 요청의 전체 신청 목록 조회를 거부함', null, 'admin:read', undefined, false],
  ['can()은 student가 본인의 신청을 조회하는 것을 허용함', student, 'enrollment:read', mine, true],
  ['can()은 student가 다른 사용자의 신청을 조회하는 것을 거부함', student, 'enrollment:read', others, false],
  ['can()은 리소스 없이 온 student의 신청 조회를 거부함', student, 'enrollment:read', undefined, false],
  ['can()은 student가 전체 신청 목록을 조회하는 것을 거부함', student, 'admin:read', undefined, false],
  ['can()은 instructor가 담당 강의의 신청을 조회하는 것을 허용함', instructor, 'enrollment:read', mine, true],
  ['can()은 instructor가 다른 강사가 담당하는 강의의 신청을 조회하는 것을 거부함', instructor, 'enrollment:read', others, false],
  ['can()은 리소스 없이 온 instructor의 신청 조회를 거부함', instructor, 'enrollment:read', undefined, false],
  ['can()은 instructor가 전체 신청 목록을 조회하는 것을 거부함', instructor, 'admin:read', undefined, false],
  ['can()은 admin이 다른 사용자의 신청을 조회하는 것을 허용함', admin, 'enrollment:read', others, true],
  ['can()은 리소스 없이 온 admin의 신청 조회를 허용함', admin, 'enrollment:read', undefined, true],
  ['can()은 admin이 전체 신청 목록을 조회하는 것을 허용함', admin, 'admin:read', undefined, true],
  ['can()은 알 수 없는 역할(guest)의 신청 조회를 거부함', { id: 'x', role: 'guest' }, 'enrollment:read', mine, false],
  ['can()은 알 수 없는 행위(enrollment:delete)를 admin에게도 거부함', admin, 'enrollment:delete', mine, false],
  ['can()은 id가 강의의 instructorId와 같은 student의 신청 조회를 거부함', { id: 'i1', role: 'student' }, 'enrollment:read', mine, false],
  // API에 새로 생긴 행위
  ['can()은 비로그인 요청의 신청 목록 조회를 거부함', null, 'enrollment:list', undefined, false],
  ['can()은 student의 신청 목록 조회를 허용함(목록의 범위는 enrollmentScope가 정함)', student, 'enrollment:list', undefined, true],
  ['can()은 알 수 없는 역할(guest)의 신청 목록 조회를 거부함', { id: 'x', role: 'guest' }, 'enrollment:list', undefined, false],
  ['can()은 student의 본인 정보 조회를 허용함', student, 'self:read', undefined, true],
  ['can()은 비로그인 요청의 본인 정보 조회를 거부함', null, 'self:read', undefined, false],
  ['can()은 student의 CSRF token 확인을 허용함', student, 'csrf:verify', undefined, true],
  ['can()은 비로그인 요청의 CSRF token 확인을 거부함', null, 'csrf:verify', undefined, false],
  // 수강생 명단. 대상은 강의이고 담당 강사만 채운다.
  ['can()은 비로그인 요청의 수강생 명단 조회를 거부함', null, 'roster:read', { instructorId: 'i1' }, false],
  ['can()은 student의 수강생 명단 조회를 본인이 신청한 강의여도 거부함', student, 'roster:read', { instructorId: 'i1' }, false],
  ['can()은 instructor가 담당 강의의 수강생 명단을 조회하는 것을 허용함', instructor, 'roster:read', { instructorId: 'i1' }, true],
  ['can()은 instructor가 다른 강사가 담당하는 강의의 수강생 명단을 조회하는 것을 거부함', instructor, 'roster:read', { instructorId: 'i2' }, false],
  ['can()은 리소스 없이 온 instructor의 수강생 명단 조회를 거부함', instructor, 'roster:read', undefined, false],
  ['can()은 admin의 수강생 명단 조회를 허용함', admin, 'roster:read', { instructorId: 'i2' }, true],
  // 신청 생성. 대상이 아직 없으므로 리소스 없이 역할만 본다.
  ['can()은 비로그인 요청의 신청 생성을 거부함', null, 'enrollment:create', undefined, false],
  ['can()은 student의 신청 생성을 허용함', student, 'enrollment:create', undefined, true],
  ['can()은 instructor의 신청 생성을 거부함', instructor, 'enrollment:create', undefined, false],
  ['can()은 admin의 신청 생성을 거부함(대리 신청 없음)', admin, 'enrollment:create', undefined, false],
  // 신청 취소. 신청자와 관리자만.
  ['can()은 비로그인 요청의 신청 취소를 거부함', null, 'enrollment:cancel', mine, false],
  ['can()은 student가 본인의 신청을 취소하는 것을 허용함', student, 'enrollment:cancel', mine, true],
  ['can()은 student가 다른 사용자의 신청을 취소하는 것을 거부함', student, 'enrollment:cancel', others, false],
  ['can()은 리소스 없이 온 student의 신청 취소를 거부함', student, 'enrollment:cancel', undefined, false],
  ['can()은 instructor가 담당 강의의 신청을 취소하는 것을 거부함(조회만 허용)', instructor, 'enrollment:cancel', mine, false],
  ['can()은 admin이 다른 사용자의 신청을 취소하는 것을 허용함', admin, 'enrollment:cancel', others, true],
];

for (const [name, user, action, resource, expected] of cases) {
  test(`정책: ${name}`, () => assert.equal(can(user, action, resource), expected));
}

test('정책: enrollmentScope는 학생에게 본인의 신청, 강사에게 담당 강의의 신청, 관리자에게 전체를 범위로 반환하고, 그 밖의 역할에는 null을 반환함', () => {
  assert.deepEqual(enrollmentScope(student), { userId: 'u1' });
  assert.deepEqual(enrollmentScope(instructor), { course: { instructorId: 'i1' } });
  assert.deepEqual(enrollmentScope(admin), {});
  assert.equal(enrollmentScope({ id: 'x', role: 'guest' }), null);
});
