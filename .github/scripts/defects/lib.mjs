// lib.mjs에는 재현 스크립트(defect-N.mjs)가 import해서 쓰는 함수와 상수가 있다.
// 재현 스크립트는 서버를 띄우지 않고, 실행 중인 API나 Next.js 서버에 HTTP 요청을 보낸다.
// 재현 스크립트는 요청을 받은 서버에 취약점이 있다고 판정하면 "판정: 취약"을, 없다고 판정하면 "판정: 양호"를 출력한다.
// 출력에는 응답의 값(전화번호, 토큰, 비밀번호 해시)을 포함하지 않고 상태 코드, 건수, 필드 이름만 포함한다.
//
// 사용법: node .github/scripts/defects/defect-N.mjs [--expect vulnerable|blocked]
//   API의 주소는 API_BASE 환경 변수에서 읽는다(기본 http://127.0.0.1:4000).
//   --expect를 지정하면, 재현 스크립트는 판정이 기대와 다른 경우 종료 코드 1로 끝난다.

export const BASE = process.env.API_BASE ?? 'http://127.0.0.1:4000';
// Next.js 서버의 주소. Next.js 서버의 결함(결함 4)을 재현하는 스크립트가 쓴다.
export const WEB_BASE = process.env.WEB_BASE ?? 'http://127.0.0.1:3000';

// 더미 계정으로 Next.js 서버의 POST /api/login에 로그인한다. 비밀번호는 시드의 규칙("<username>-pass")대로 만든다.
// 응답(res)과, 응답의 Set-Cookie 헤더에서 이름으로 찾은 session 쿠키와 refresh 쿠키의 값(cookies)을 반환한다.
// 응답에 없는 쿠키의 값은 undefined다. 결함 4의 결함 태그와 수정 태그의 Next.js 서버는 refresh 쿠키를 설정하지 않는다.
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

// 응답의 Set-Cookie 헤더 가운데 이름이 name인 쿠키의 헤더("name=<값>; Path=/; …")를 반환한다. 없으면 undefined다.
export function setCookieHeader(res, name) {
  return res.headers.getSetCookie().find((value) => value.startsWith(`${name}=`));
}

// 더미 계정으로 로그인해 Authorization 헤더에 넣을 값(Bearer <토큰>)을 반환한다. 비밀번호는 시드의 규칙("<username>-pass")대로 만든다.
export async function bearerFor(username) {
  const res = await fetch(`${BASE}/auth/login`, {
    method: 'POST',
    headers: { 'content-type': 'application/json' },
    body: JSON.stringify({ username, password: `${username}-pass` }),
  });
  if (res.status !== 200) throw new Error(`로그인 실패: ${username} (${res.status})`);
  return `Bearer ${(await res.json()).token}`;
}

// 응답을 값 없이 요약한다. 배열이면 건수와 첫 항목의 필드 이름만 남긴다.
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

// steps: [{ request: '요청 설명', result: '응답 요약' }], vulnerable: 이 상태가 취약한가
// target: "대상:" 줄에 출력하는 주소. 지정하지 않으면 API의 주소(BASE)다.
// reason: 판정의 이유. 지정하면 "판정:" 줄의 끝에 괄호로 출력한다. 예: 판정: 취약 (Set-Cookie에 HttpOnly 속성 없음)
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
