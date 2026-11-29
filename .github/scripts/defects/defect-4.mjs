// 결함 4 재현: Next.js 서버가 로그인 응답의 Set-Cookie 헤더에 HttpOnly 속성을 포함하는지 확인한다.
// 보고서: docs/diagnosis/defect-4.md
//
// 사용법: node .github/scripts/defects/defect-4.mjs [--expect vulnerable|blocked]
//   Next.js 서버의 주소는 WEB_BASE 환경 변수에서 읽고(기본 http://127.0.0.1:3000), API의 주소는 lib.mjs의 BASE다.
//   Next.js 서버는 API_BASE_URL이 같은 API를 가리키도록 띄워야 한다. node .github/scripts/up.mjs가 API와 Next.js 서버를 함께 띄운다.
// 토큰의 값은 출력하지 않는다. Set-Cookie 헤더는 속성의 이름만, GET /auth/me는 상태 코드만 출력한다.
import { BASE, finish } from './lib.mjs';

const WEB_BASE = process.env.WEB_BASE ?? 'http://127.0.0.1:3000';
const username = 'student1';

const login = await fetch(`${WEB_BASE}/api/login`, {
  method: 'POST',
  headers: { 'content-type': 'application/json' },
  body: JSON.stringify({ username, password: `${username}-pass` }),
});
if (login.status !== 200) throw new Error(`로그인 실패: ${username} (${login.status})`);

// Set-Cookie 헤더는 "session=<토큰>; Path=/; …" 모양이다. 첫 부분이 쿠키의 이름과 값이고, 나머지가 속성이다.
const header = login.headers.getSetCookie().find((value) => value.startsWith('session='));
if (!header) throw new Error('로그인 응답에 session 쿠키가 없습니다.');
const [pair, ...attributes] = header.split(';');
const token = pair.slice('session='.length);
const names = attributes.map((part) => part.trim().split('=')[0]).filter((name) => name.length > 0);
const hasHttpOnly = names.some((name) => name.toLowerCase() === 'httponly');

// session 쿠키의 값이 API가 발급한 토큰인지 확인한다. Next.js 서버의 getSession()처럼 Authorization 헤더에 넣어 API에 보낸다.
const me = await fetch(`${BASE}/auth/me`, { headers: { authorization: `Bearer ${token}` } });

finish(
  '결함 4: 로그인 응답의 Set-Cookie 헤더',
  [
    { request: `POST /api/login (${username})`, result: `상태 ${login.status} · Set-Cookie의 속성: ${names.join(', ')}` },
    { request: 'GET /auth/me (session 쿠키의 값을 Authorization 헤더에 넣어 API에 요청)', result: `상태 ${me.status}` },
  ],
  // Set-Cookie 헤더에 HttpOnly 속성이 없으면 페이지의 스크립트가 document.cookie를 통해 토큰을 읽을 수 있으므로 취약이다.
  !hasHttpOnly,
  { target: WEB_BASE, reason: hasHttpOnly ? 'Set-Cookie에 HttpOnly 속성 있음' : 'Set-Cookie에 HttpOnly 속성 없음' },
);
