// 토큰 발급·검증 단위 테스트. 빌드한 결과물(dist/auth/token.js)을 직접 불러온다.
import { test } from 'node:test';
import assert from 'node:assert/strict';
import { createHmac } from 'node:crypto';
import { TOKEN_TTL_SECONDS, issueToken, verifyToken } from '../dist/auth/token.js';

const SECRET = 'unit-test-only-secret-000000000000000';
const NOW = Date.UTC(2026, 10, 23, 0, 0, 0);
const NOW_SECONDS = NOW / 1000;
const HEADER = { alg: 'HS256', typ: 'JWT' };

function encode(value) {
  return Buffer.from(typeof value === 'string' ? value : JSON.stringify(value)).toString('base64url');
}

function decode(part) {
  return JSON.parse(Buffer.from(part, 'base64url').toString());
}

// 인자로 받은 페이로드와 토큰의 헤더에 올바른 키로 서명한 토큰을 만든다. verifyToken이 서명을 확인한 뒤에 토큰의 헤더와 페이로드의 형식도 확인하는지 테스트하는 데 쓴다.
function signed(payload, header = HEADER) {
  const input = `${encode(header)}.${encode(payload)}`;
  return `${input}.${createHmac('sha256', SECRET).update(input).digest('base64url')}`;
}

test('발급: 검증 통과 및 sub·15분 만료 시각 반환', () => {
  const token = issueToken('u1', SECRET, NOW);
  assert.deepEqual(verifyToken(token, SECRET, NOW), { sub: 'u1', exp: NOW_SECONDS + TOKEN_TTL_SECONDS });
  assert.equal(TOKEN_TTL_SECONDS, 900);
});

test('발급: JWT 3단 형식 및 헤더 {"alg":"HS256","typ":"JWT"}', () => {
  const parts = issueToken('u1', SECRET, NOW).split('.');
  assert.equal(parts.length, 3);
  assert.deepEqual(decode(parts[0]), HEADER);
  assert.equal(parts[2], createHmac('sha256', SECRET).update(`${parts[0]}.${parts[1]}`).digest('base64url'));
});

test('페이로드 최소화: sub·exp만 포함(역할·전화번호 미포함)', () => {
  const [, body] = issueToken('u1', SECRET, NOW).split('.');
  assert.deepEqual(Object.keys(decode(body)).sort(), ['exp', 'sub']);
});

test('만료: 만료 1초 전 통과, 만료 시점 거부', () => {
  const token = issueToken('u1', SECRET, NOW);
  assert.ok(verifyToken(token, SECRET, NOW + (TOKEN_TTL_SECONDS - 1) * 1000));
  assert.equal(verifyToken(token, SECRET, NOW + TOKEN_TTL_SECONDS * 1000), null);
});

test('서명 검증: 다른 키로 서명된 토큰 거부', () => {
  const token = issueToken('u1', 'another-secret-0000000000000000000000', NOW);
  assert.equal(verifyToken(token, SECRET, NOW), null);
});

test('무결성: 페이로드 변조(sub→a1) 토큰 거부', () => {
  const [header, , signature] = issueToken('u1', SECRET, NOW).split('.');
  const forged = encode({ sub: 'a1', exp: NOW_SECONDS + TOKEN_TTL_SECONDS });
  assert.equal(verifyToken(`${header}.${forged}.${signature}`, SECRET, NOW), null);
});

test('무결성: 서명 변조·절단 토큰 거부', () => {
  const [header, body, signature] = issueToken('u1', SECRET, NOW).split('.');
  const flipped = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
  assert.equal(verifyToken(`${header}.${body}.${flipped}`, SECRET, NOW), null);
  assert.equal(verifyToken(`${header}.${body}.${signature.slice(0, -4)}`, SECRET, NOW), null);
  assert.equal(verifyToken(`${header}.${body}.`, SECRET, NOW), null);
});

test('형식: 3단 미충족·빈 세그먼트 토큰 거부', () => {
  const token = issueToken('u1', SECRET, NOW);
  const [header, body, signature] = token.split('.');
  // 토큰의 헤더가 없는 <페이로드>.<서명> 형식의 토큰이다. 서명은 페이로드만으로 계산했다.
  const withoutHeader = `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`;
  for (const bad of ['', '.', '..', 'abc', withoutHeader, `${header}.${body}`, `${token}.extra`, `.${body}.${signature}`, `${header}..${signature}`]) {
    assert.equal(verifyToken(bad, SECRET, NOW), null, JSON.stringify(bad));
  }
});

test('alg 검증: alg=none 헤더 토큰 거부', () => {
  const [, body, signature] = issueToken('u1', SECRET, NOW).split('.');
  const none = encode({ alg: 'none', typ: 'JWT' });
  assert.equal(verifyToken(`${none}.${body}.`, SECRET, NOW), null, '서명이 빈 문자열');
  assert.equal(verifyToken(`${none}.${body}`, SECRET, NOW), null, '서명 부분 없음');
  assert.equal(verifyToken(`${none}.${body}.${signature}`, SECRET, NOW), null, '서명은 그대로');
});

test('alg 검증: 유효 서명이어도 alg≠HS256 또는 typ≠JWT 거부', () => {
  const payload = { sub: 'u1', exp: NOW_SECONDS + 60 };
  const cases = [
    { alg: 'none', typ: 'JWT' },
    { alg: 'HS512', typ: 'JWT' },
    { alg: 'RS256', typ: 'JWT' },
    { alg: 'hs256', typ: 'JWT' },
    { typ: 'JWT' },
    { alg: 'HS256' },
    { alg: 'HS256', typ: 'JWS' },
    {},
    [],
    null,
    'not json',
  ];
  for (const header of cases) {
    assert.equal(verifyToken(signed(payload, header), SECRET, NOW), null, JSON.stringify(header));
  }
  // 같은 방법으로 만든, 토큰의 헤더가 {"alg":"HS256","typ":"JWT"}인 토큰은 verifyToken이 통과시킨다. 앞의 거부가 서명 때문이 아니라는 것을 확인한다.
  assert.deepEqual(verifyToken(signed(payload), SECRET, NOW), payload);
});

test('형식: 유효 서명이어도 잘못된 페이로드 거부', () => {
  const exp = NOW_SECONDS + 60;
  const cases = ['not json', [], null, {}, { sub: 'u1' }, { exp }, { sub: '', exp }, { sub: 1, exp }, { sub: 'u1', exp: '9999999999' }, { sub: 'u1', exp: exp + 0.5 }, { uid: 'u1', exp }];
  for (const payload of cases) {
    assert.equal(verifyToken(signed(payload), SECRET, NOW), null, JSON.stringify(payload));
  }
  // 같은 방법으로 만든, 형식이 올바른 페이로드의 토큰은 verifyToken이 통과시킨다. 앞의 거부가 서명 때문이 아니라는 것을 확인한다.
  assert.deepEqual(verifyToken(signed({ sub: 'u1', exp }), SECRET, NOW), { sub: 'u1', exp });
});
