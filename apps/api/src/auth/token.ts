import { createHmac, timingSafeEqual } from 'node:crypto';

// 토큰 형식: JWT(HS256). <헤더 base64url>.<페이로드 base64url>.<서명 base64url>
// 토큰의 헤더는 {"alg":"HS256","typ":"JWT"}다.
// 페이로드에는 uid와 exp만 있다. uid는 사용자의 id다. 역할은 페이로드에 포함하지 않고 요청마다 DB에서 읽는다. 그래서 역할을 변경하면 다음 요청부터 반영된다.
// 서명은 HMAC-SHA256(키, "<헤더 base64url>.<페이로드 base64url>")이고 키는 API에만 있다.
export const TOKEN_TTL_SECONDS = 60 * 60;

export type TokenPayload = { uid: string; exp: number };

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function sign(input: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(input).digest();
}

// base64url 문자열을 JSON.parse한다. JSON이 아니거나 객체가 아니면 null을 반환한다.
function parseObject(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function issueToken(uid: string, secret: string, nowMs: number = Date.now()): string {
  const payload: TokenPayload = { uid, exp: Math.floor(nowMs / 1000) + TOKEN_TTL_SECONDS };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const input = `${HEADER}.${body}`;
  return `${input}.${sign(input, secret).toString('base64url')}`;
}

// verifyToken은 유효하지 않은 토큰에 null만 반환한다. 토큰의 형식, 서명, 토큰의 헤더, 만료 가운데 어느 확인에서 거부했는지는 반환하지 않는다.
// 인증 Guard는 verifyToken이 null을 반환한 요청에 모두 같은 401로 응답한다. 그래서 공격자는 응답으로 본인이 보낸 토큰이 어느 확인까지 통과했는지 알 수 없다.
export function verifyToken(token: string, secret: string, nowMs: number = Date.now()): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts as [string, string, string];
  if (!header || !body || !signature) return null;

  // 서명은 MAC(메시지 인증 코드)이다. 서명이 맞으면 토큰의 헤더와 페이로드가 발급된 뒤에 바뀌지 않았다는 것(무결성)과 키를 가진 API가 토큰을 발급했다는 것(메시지 인증)이 확인된다.
  // 인증 Guard는 페이로드의 uid를 요청한 사람의 id로 쓴다. verifyToken은 서명을 비교해 uid의 무결성을 확인한다.
  // 그래서 서명을 먼저 확인하고, 서명이 맞지 않으면 토큰의 헤더와 페이로드를 JSON.parse하지 않고 null을 반환한다.
  // 서명은 토큰의 헤더에 포함된 alg와 관계없이 HMAC-SHA256으로만 계산한다. 공격자가 alg를 none으로 바꿔도 verifyToken은 서명 확인을 건너뛰지 않는다.
  // 서명은 timingSafeEqual로 비교한다. timingSafeEqual은 서명이 몇 번째 글자에서 달라도 끝까지 비교한다. 그래서 공격자는 응답 시간으로 올바른 서명을 한 글자씩 알아낼 수 없다.
  const expected = sign(`${header}.${body}`, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const parsedHeader = parseObject(header);
  if (parsedHeader === null) return null;
  if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') return null;

  const payload = parseObject(body);
  if (payload === null) return null;
  const { uid, exp } = payload;
  if (typeof uid !== 'string' || uid === '') return null;
  if (typeof exp !== 'number' || !Number.isInteger(exp)) return null;
  if (exp <= Math.floor(nowMs / 1000)) return null;
  return { uid, exp };
}
