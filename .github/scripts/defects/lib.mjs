// 재현 스크립트(defect-N.mjs) 공통 유틸리티
// 민감 값(전화번호, 토큰, 비밀번호 해시)은 출력하지 않고 상태 코드·건수·필드 이름만 요약한다.
// 사용법: node .github/scripts/defects/defect-N.mjs [--expect vulnerable|blocked]

export const BASE = process.env.API_BASE ?? 'http://127.0.0.1:4000';
export const WEB_BASE = process.env.WEB_BASE ?? 'http://127.0.0.1:3000';

export async function webLogin(username) {
  const res = await fetch(`${WEB_BASE}/api/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  if (res.status !== 200) throw new Error(`로그인 실패: ${username} (${res.status})`);
  const cookies = {};
  for (const name of ['session', 'refresh']) {
    cookies[name] = setCookieHeader(res, name)?.split(';')[0].slice(name.length + 1);
  }
  return { res, cookies };
}

export function setCookieHeader(res, name) {
  return res.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
}

export async function bearerFor(username) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  if (res.status !== 200) throw new Error(`로그인 실패: ${username} (${res.status})`);
  return `Bearer ${(await res.json()).token}`;
}

export async function summarize(res) {
  let body = null;
  try {
    body = await res.json();
  } catch {}
  if (Array.isArray(body)) {
    return { status: res.status, rows: body.length, fields: body.length > 0 ? Object.keys(body[0]).sort() : [] };
  }
  return { status: res.status, rows: null, fields: body && typeof body === 'object' ? Object.keys(body).sort() : [] };
}

export function describe({ status, rows, fields }) {
  const parts = [`상태 코드 ${status}`];
  if (rows !== null) parts.push(`${rows}건`);
  if (fields.length > 0) parts.push(`필드: ${fields.join(', ')}`);
  return parts.join(' · ');
}

export function finish(title, steps, vulnerable, { target = BASE, reason } = {}) {
  const verdict = vulnerable ? 'vulnerable' : 'blocked';
  console.log(title);
  console.log(`대상: ${target}`);
  for (const { request, result } of steps) console.log(`- ${request}\n    → ${result}`);
  console.log(`판정: ${vulnerable ? '취약' : '양호'}${reason ? ` (${reason})` : ''}`);

  const at = process.argv.indexOf('--expect');
  const expected = at > 0 ? process.argv[at + 1] : undefined;
  if (expected !== undefined && expected !== verdict) {
    console.error(`기대(${expected})와 다릅니다.`);
    process.exit(1);
  }
}
