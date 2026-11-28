// can() 단위 테스트: 역할 × 행위 × 소유 여부
// Node 22.18+/24의 TS 타입 제거 기능으로 policy.ts를 직접 import한다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { can } from '../lib/policy.ts';

const student = { uid: 'u1', role: 'student' };
const instructor = { uid: 'i1', role: 'instructor' };
const admin = { uid: 'a1', role: 'admin' };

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
  ['can()은 알 수 없는 역할(guest)의 신청 조회를 거부함', { uid: 'x', role: 'guest' }, 'enrollment:read', mine, false],
  ['can()은 알 수 없는 행위(enrollment:delete)를 admin에게도 거부함', admin, 'enrollment:delete', mine, false],
  ['can()은 uid가 강의의 instructorId와 같은 student의 신청 조회를 거부함', { uid: 'i1', role: 'student' }, 'enrollment:read', mine, false],
];

for (const [name, user, action, resource, expected] of cases) {
  test(name, () => assert.equal(can(user, action, resource), expected));
}
