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

test('발급: 발급한 토큰은 검증을 통과하고, verifyToken은 sub와 만료 시각(1시간 뒤)을 반환함', () => {
  const token = issueToken('u1', SECRET, NOW);
  assert.deepEqual(verifyToken(token, SECRET, NOW), { sub: 'u1', exp: NOW_SECONDS + TOKEN_TTL_SECONDS });
  assert.equal(TOKEN_TTL_SECONDS, 3600);
});

test('발급: 발급한 토큰은 JWT 형식(<헤더>.<페이로드>.<서명>)이고, 토큰의 헤더는 {"alg":"HS256","typ":"JWT"}임', () => {
  const parts = issueToken('u1', SECRET, NOW).split('.');
  assert.equal(parts.length, 3);
  assert.deepEqual(decode(parts[0]), HEADER);
  assert.equal(parts[2], createHmac('sha256', SECRET).update(`${parts[0]}.${parts[1]}`).digest('base64url'));
});

test('기밀성 없음: 페이로드는 암호화하지 않으므로 sub와 exp만 포함함(역할, 전화번호 없음)', () => {
  const [, body] = issueToken('u1', SECRET, NOW).split('.');
  assert.deepEqual(Object.keys(decode(body)).sort(), ['exp', 'sub']);
});

test('만료: verifyToken은 만료 시각 1초 전에 검증하면 토큰을 통과시키고, 만료 시각에 검증하면 거부함', () => {
  const token = issueToken('u1', SECRET, NOW);
  assert.ok(verifyToken(token, SECRET, NOW + (TOKEN_TTL_SECONDS - 1) * 1000));
  assert.equal(verifyToken(token, SECRET, NOW + TOKEN_TTL_SECONDS * 1000), null);
});

test('메시지 인증: verifyToken은 다른 키로 서명한 토큰을 거부함', () => {
  const token = issueToken('u1', 'another-secret-0000000000000000000000', NOW);
  assert.equal(verifyToken(token, SECRET, NOW), null);
});

test('무결성: verifyToken은 페이로드를 바꾼(sub를 a1로) 토큰을 거부함', () => {
  const [header, , signature] = issueToken('u1', SECRET, NOW).split('.');
  const forged = encode({ sub: 'a1', exp: NOW_SECONDS + TOKEN_TTL_SECONDS });
  assert.equal(verifyToken(`${header}.${forged}.${signature}`, SECRET, NOW), null);
});

test('무결성: verifyToken은 서명을 한 글자 바꾸거나 잘라 낸 토큰을 거부함', () => {
  const [header, body, signature] = issueToken('u1', SECRET, NOW).split('.');
  const flipped = (signature[0] === 'A' ? 'B' : 'A') + signature.slice(1);
  assert.equal(verifyToken(`${header}.${body}.${flipped}`, SECRET, NOW), null);
  assert.equal(verifyToken(`${header}.${body}.${signature.slice(0, -4)}`, SECRET, NOW), null);
  assert.equal(verifyToken(`${header}.${body}.`, SECRET, NOW), null);
});

test('형식: verifyToken은 세 부분이 아니거나 빈 부분이 있는 토큰을 거부함', () => {
  const token = issueToken('u1', SECRET, NOW);
  const [header, body, signature] = token.split('.');
  // 토큰의 헤더가 없는 <페이로드>.<서명> 형식의 토큰이다. 서명은 페이로드만으로 계산했다.
  const withoutHeader = `${body}.${createHmac('sha256', SECRET).update(body).digest('base64url')}`;
  for (const bad of ['', '.', '..', 'abc', withoutHeader, `${header}.${body}`, `${token}.extra`, `.${body}.${signature}`, `${header}..${signature}`]) {
    assert.equal(verifyToken(bad, SECRET, NOW), null, JSON.stringify(bad));
  }
});

test('alg 확인: verifyToken은 토큰의 헤더를 {"alg":"none","typ":"JWT"}로 바꾼 토큰을 거부함', () => {
  const [, body, signature] = issueToken('u1', SECRET, NOW).split('.');
  const none = encode({ alg: 'none', typ: 'JWT' });
  assert.equal(verifyToken(`${none}.${body}.`, SECRET, NOW), null, '서명이 빈 문자열');
  assert.equal(verifyToken(`${none}.${body}`, SECRET, NOW), null, '서명 부분 없음');
  assert.equal(verifyToken(`${none}.${body}.${signature}`, SECRET, NOW), null, '서명은 그대로');
});

test('alg 확인: verifyToken은 서명이 유효해도 토큰의 헤더에 포함된 alg가 HS256이 아니거나 typ가 JWT가 아닌 토큰을 거부함', () => {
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

test('형식: verifyToken은 서명이 유효해도 페이로드의 형식이 잘못된 토큰을 거부함', () => {
  const exp = NOW_SECONDS + 60;
  const cases = ['not json', [], null, {}, { sub: 'u1' }, { exp }, { sub: '', exp }, { sub: 1, exp }, { sub: 'u1', exp: '9999999999' }, { sub: 'u1', exp: exp + 0.5 }, { uid: 'u1', exp }];
  for (const payload of cases) {
    assert.equal(verifyToken(signed(payload), SECRET, NOW), null, JSON.stringify(payload));
  }
  // 같은 방법으로 만든, 형식이 올바른 페이로드의 토큰은 verifyToken이 통과시킨다. 앞의 거부가 서명 때문이 아니라는 것을 확인한다.
  assert.deepEqual(verifyToken(signed({ sub: 'u1', exp }), SECRET, NOW), { sub: 'u1', exp });
});
