import { createHmac, timingSafeEqual } from 'node:crypto';

// JWT(HS256): 역할은 페이로드에 넣지 않고 요청마다 DB에서 조회해 변경 즉시 반영한다.
export const TOKEN_TTL_SECONDS = 15 * 60;

export type TokenPayload = { sub: string; exp: number };

const HEADER = Buffer.from(JSON.stringify({ alg: 'HS256', typ: 'JWT' })).toString('base64url');

function sign(input: string, secret: string): Buffer {
  return createHmac('sha256', secret).update(input).digest();
}

function parseObject(part: string): Record<string, unknown> | null {
  try {
    const value: unknown = JSON.parse(Buffer.from(part, 'base64url').toString('utf8'));
    return typeof value === 'object' && value !== null ? (value as Record<string, unknown>) : null;
  } catch {
    return null;
  }
}

export function issueToken(sub: string, secret: string, nowMs: number = Date.now()): string {
  const payload: TokenPayload = { sub, exp: Math.floor(nowMs / 1000) + TOKEN_TTL_SECONDS };
  const body = Buffer.from(JSON.stringify(payload)).toString('base64url');
  const input = `${HEADER}.${body}`;
  return `${input}.${sign(input, secret).toString('base64url')}`;
}

// 실패 원인을 외부로 드러내지 않도록 모든 무효 토큰에 null만 반환한다.
export function verifyToken(token: string, secret: string, nowMs: number = Date.now()): TokenPayload | null {
  const parts = token.split('.');
  if (parts.length !== 3) return null;
  const [header, body, signature] = parts as [string, string, string];
  if (!header || !body || !signature) return null;

  // 헤더 파싱 전에 HS256 서명을 상수 시간(timingSafeEqual)으로 먼저 검증해 alg=none 우회를 차단한다.
  const expected = sign(`${header}.${body}`, secret);
  const actual = Buffer.from(signature, 'base64url');
  if (actual.length !== expected.length || !timingSafeEqual(actual, expected)) return null;

  const parsedHeader = parseObject(header);
  if (parsedHeader === null) return null;
  if (parsedHeader.alg !== 'HS256' || parsedHeader.typ !== 'JWT') return null;

  const payload = parseObject(body);
  if (payload === null) return null;
  const { sub, exp } = payload;
  if (typeof sub !== 'string' || sub === '') return null;
  if (typeof exp !== 'number' || !Number.isInteger(exp)) return null;
  if (exp <= Math.floor(nowMs / 1000)) return null;
  return { sub, exp };
}
