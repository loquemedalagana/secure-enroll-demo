# 결함 5 진단 보고서: 신청 취소의 CSRF (Next.js 서버가 신청 취소를 GET 요청으로 받음)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-5`의 코드로 로컬에서 띄운 Next.js 서버(`http://127.0.0.1:3000`)와 API(`http://127.0.0.1:4000`) |
| 경로 | Next.js 서버의 `GET /api/enrollments/:id/cancel`. Next.js 서버는 이 요청을 받으면 API에 `DELETE /enrollments/:id` 요청을 보냅니다 |
| 분류 | OWASP Top 10 2025 A01 Broken Access Control / CWE-352 (Cross-Site Request Forgery, CSRF) |
| 위험도 | 중간 |
| 해당 구성 요소 | 시행 지점(PEP)인 Next.js 서버의 Route Handler. 인증과 인가(판단, PE)는 API에 있고 정상으로 동작합니다. Next.js 서버가 신청 취소를 GET 요청으로 받는 것이 결함입니다. 이 결함 때문에, 공격자는 자신이 만든 사이트의 링크를 학생이 누르게 해서, 학생이 취소하려고 하지 않은 신청을 학생의 권한으로 취소할 수 있습니다. 이 취약점이 CSRF입니다 |
| 상태 | 조치 완료 (`v2-fix-5`) |

## 1. 요약

```mermaid
sequenceDiagram
  autonumber
  participant P as 공격자가 만든 사이트의 페이지
  participant B as student1의 브라우저
  participant W as Next.js 서버
  participant A as API

  Note over B: student1이 세미나 신청 서비스에 로그인함<br/>브라우저에 session 쿠키와 refresh 쿠키가 있음
  P-->>B: student1이 링크를 누름<br/>링크의 주소: …/api/enrollments/e1/cancel
  rect rgba(207, 34, 46, 0.25)
    B->>W: GET /api/enrollments/e1/cancel<br/>session 쿠키와 refresh 쿠키를 포함함 (SameSite=Lax)
  end
  W->>A: GET /auth/me<br/>Authorization: Bearer <access token>
  A-->>W: 200 student1의 id와 역할
  W->>A: DELETE /enrollments/e1<br/>Authorization: Bearer <access token>
  A-->>W: 204 (신청 e1이 취소됨)
  W-->>B: 307 Location: /enrollments
```

- 빨간색 상자는 student1이 공격자가 만든 사이트의 링크를 눌러 브라우저가 Next.js 서버에 보내는 요청을 나타냅니다.

Next.js 서버는 신청 취소를 `GET /api/enrollments/:id/cancel`로 받습니다([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8)). Next.js 서버는 `session` 쿠키와 `refresh` 쿠키를 `SameSite=Lax`로 설정합니다([`apps/web/lib/session.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/session.ts#L29)). cross-site 요청(세미나 신청 서비스가 아닌 사이트의 페이지에서 시작된 요청)에는 `SameSite=Lax` 쿠키가 포함되지 않습니다. 다만 주소창의 주소가 바뀌는 GET 요청(top-level navigation)에는 쿠키가 포함됩니다. student1이 세미나 신청 서비스에 로그인한 브라우저에서 공격자가 만든 사이트의 링크를 누르면, 브라우저는 student1의 `session` 쿠키와 `refresh` 쿠키를 넣어 Next.js 서버에 `GET /api/enrollments/e1/cancel` 요청을 보냅니다. Next.js 서버는 `session` 쿠키의 access token을 `Authorization` 헤더에 넣어 API에 `DELETE /enrollments/e1` 요청을 보냅니다([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L12)). API는 이 요청을 받아 신청 `e1`을 취소합니다.

API의 인증 Guard는 아직 access token이 유효하기 때문에 `DELETE /enrollments/e1` 요청을 student1이 보낸 요청으로 처리합니다. 인가 Guard는 신청 `e1`의 신청자가 student1이기 때문에 취소를 허용합니다. Next.js 서버와 API는 student1이 내 신청 내역 화면에서 취소를 눌러 보낸 요청과, 공격자가 만든 사이트의 링크를 눌러 보낸 요청을 구별하지 않습니다.

위험도를 중간으로 본 근거입니다.

| | 근거 |
|---|---|
| 높이는 쪽 | 공격자는 student1의 access token을 읽지 않고도 student1의 권한으로 신청 `e1`을 취소할 수 있습니다. API의 `enrollment:cancel` 규칙([`apps/api/src/authz/policy.ts` 44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44))은 신청자와 관리자만 허용하므로, 담당 강사인 instructor1은 직접 취소할 수 없습니다 |
| 높이는 쪽 | `GET /api/enrollments/:id/cancel`의 `:id`에 넣을 신청 id를 담당 강사가 알 수 있습니다. instructor1은 API의 `GET /courses/c1/enrollments` 응답에서 강의 `c1`(웹 보안 입문)의 신청 id를 조회할 수 있습니다 |
| 높이는 쪽 | `session` 쿠키가 만료된 뒤에는 `refresh` 쿠키만 있어도 신청 `e1`이 취소됩니다. 미들웨어는 `refresh` 쿠키의 refresh token을 교체해 새 access token을 받은 뒤 `GET /api/enrollments/e1/cancel` 요청을 Route Handler에 전달합니다([`apps/web/middleware.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/middleware.ts#L13)). refresh token은 로그인한 시각부터 7일 동안 유효합니다([`apps/api/src/auth/refresh-token.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/refresh-token.ts#L6)의 `REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60`) |
| 높이는 쪽 | student1의 신청이 취소된 뒤 student1이 아닌 학생이 강의 `c1`을 신청해 정원이 차면, student1은 강의 `c1`을 다시 신청하지 못합니다. API는 강의의 신청 수가 정원 이상이면 신청 요청에 409로 응답합니다([`apps/api/src/enrollments/enrollments.service.ts` 39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/enrollments/enrollments.service.ts#L39)의 `if (taken >= course.capacity) throw new ConflictException()`). 409 응답은 테스트 "정원: API는 정원이 찬 강의를 신청한 요청에 409로 응답함"([`apps/api/test/enrollments-write.test.mjs` 127행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/test/enrollments-write.test.mjs#L127))이 확인합니다. 재현 스크립트는 신청이 취소되는 것까지 확인하고, 취소된 뒤의 신청은 실행하지 않습니다 |
| 낮추는 쪽 | 공격자가 실행할 수 있는 일은 신청 취소 하나입니다. Next.js 서버의 응답은 `NextResponse.redirect(new URL('/enrollments', req.url))`([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L13))이고, 전화번호와 access token을 포함하지 않습니다 |
| 낮추는 쪽 | student1이 세미나 신청 서비스에 로그인한 브라우저에서 공격자가 만든 사이트의 링크를 눌러야 합니다 |

위험도를 높음이 아니라 중간으로 둔 이유는, student1이 세미나 신청 서비스에 로그인한 브라우저에서 공격자가 만든 사이트의 링크를 눌러야 하기 때문입니다.

## 2. 재현 절차

준비 (결함 태그 `v2-defect-5`의 코드를 `../defect5-check` 폴더에 꺼내고, 그 코드로 DB, API, Next.js 서버를 함께 띄웁니다. 재현 스크립트는 `main`에 있으므로 명령은 `main`에서 실행합니다):

```bash
git worktree add --detach ../defect5-check v2-defect-5
node .github/scripts/up.mjs ../defect5-check
```

요청 1 (`student1`로 로그인하고, 응답의 쿠키를 `cookies.txt` 파일에 저장):

```bash
curl -s -i -c cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"username":"student1","password":"student1-pass"}' \
  http://127.0.0.1:3000/api/login
```

Next.js 서버는 200으로 응답합니다. 응답의 `Set-Cookie` 헤더 두 개에 `SameSite=lax` 속성이 있습니다. 아래 출력에서 쿠키의 값과 만료 시각은 가렸습니다.

```
HTTP/1.1 200 OK
content-type: application/json
set-cookie: session=<access token>; Path=/; Expires=<만료 시각>; Max-Age=870; HttpOnly; SameSite=lax
set-cookie: refresh=<refresh token>; Path=/; Expires=<만료 시각>; Max-Age=604800; HttpOnly; SameSite=lax

{"ok":true,"role":"student"}
```

요청 2 (`cookies.txt`에 저장한 쿠키를 넣어 Next.js 서버에 `GET /api/enrollments/e1/cancel` 요청을 보냄):

```bash
curl -s -i -b cookies.txt http://127.0.0.1:3000/api/enrollments/e1/cancel
```

Next.js 서버는 307로 응답합니다. 응답의 `Location` 헤더는 내 신청 내역 화면의 주소입니다.

```
HTTP/1.1 307 Temporary Redirect
location: http://localhost:3000/enrollments
```

요청 3 (`cookies.txt`에 저장한 쿠키를 넣어 Next.js 서버에 `GET /api/enrollments/e1` 요청을 보내 신청 `e1`을 조회):

```bash
curl -s -i -b cookies.txt http://127.0.0.1:3000/api/enrollments/e1
```

Next.js 서버는 404로 응답합니다. 요청 2로 신청 `e1`이 취소됐다는 뜻입니다.

```
HTTP/1.1 404 Not Found
content-type: application/json

{"error":"not found"}
```

재현 스크립트 (`main`의 스크립트를 결함 상태의 Next.js 서버와 API에 실행):

```bash
node .github/scripts/defects/defect-5.mjs
```

```
결함 5: 신청 취소를 GET 요청으로 받음
대상: http://127.0.0.1:3000
- POST /enrollments (student3, student4, 강의 c1, API)
    → 상태 코드 201, 201
- GET /courses/c1/enrollments (instructor1, API)
    → 상태 코드 200 · 두 학생의 신청 id를 읽음
- DELETE /enrollments/<student3의 신청 id> (instructor1, API)
    → 상태 코드 403
- GET /api/enrollments/<student3의 신청 id>/cancel (student3의 session 쿠키와 refresh 쿠키)
    → 상태 코드 307
- GET /api/enrollments/<student4의 신청 id>/cancel (student4의 refresh 쿠키만)
    → 상태 코드 307
- GET /enrollments/<신청 id> (student3, student4, API)
    → 상태 코드 404, 404
판정: 취약 (GET 요청으로 신청이 취소됨)
```

재현 스크립트는 student3과 student4가 API에서 강의 `c1`을 신청한 뒤에 확인을 시작합니다. 출력에서 읽을 수 있는 것은 다음과 같습니다.

- instructor1이 API에 `DELETE /enrollments/<student3의 신청 id>` 요청을 보내면 API는 403으로 응답합니다. 담당 강사는 학생의 신청을 직접 취소할 수 없습니다.
- 재현 스크립트가 student3의 `session` 쿠키와 `refresh` 쿠키를 넣어 Next.js 서버에 `GET /api/enrollments/<student3의 신청 id>/cancel` 요청을 보내면 Next.js 서버는 307로 응답합니다.
- 재현 스크립트가 student4의 `refresh` 쿠키만 넣어 같은 요청을 보내도 Next.js 서버는 307로 응답합니다.
- student3과 student4가 API에서 자신의 신청을 조회하면 API는 404로 응답합니다. 신청이 취소됐다는 뜻입니다.

재현 스크립트는 쿠키와 토큰의 값, 전화번호를 출력하지 않고 상태 코드만 출력합니다.

브라우저에서 확인:

요청 2와 재현 스크립트는 쿠키를 요청에 직접 넣습니다. 브라우저가 공격자가 만든 사이트의 페이지에서 시작된 요청에 쿠키를 넣는지는 브라우저에서 확인합니다. 아래 명령은 `http://127.0.0.1:4812/`에 페이지를 띄웁니다. 확인 시에는 이 페이지를 공격자가 만든 사이트의 페이지로 씁니다.

```bash
node .github/scripts/defects/defect-5-attacker.mjs e1
```

1. 브라우저에서 `http://localhost:3000/login`을 열고 `student1`로 로그인합니다. 브라우저는 `localhost`와 `127.0.0.1`을 서로 다른 사이트로 처리합니다.
2. 같은 브라우저에서 개발자 도구의 Network 탭을 열고 `http://127.0.0.1:4812/`를 엽니다. 페이지의 `<img>`가 `GET http://localhost:3000/api/enrollments/e1/cancel` 요청을 보냅니다.
3. 페이지의 "1. 링크"를 누릅니다. 브라우저는 같은 주소로 GET 요청을 보내고, 주소창의 주소는 `http://localhost:3000/enrollments`로 바뀝니다.

| | `<img>`가 보낸 요청 | 링크를 눌러 보낸 요청 |
|---|---|---|
| `Sec-Fetch-Site` 헤더 | `cross-site` | `cross-site` |
| `Sec-Fetch-Dest` 헤더 | `image` | `document` |
| `Cookie` 헤더 | 없습니다 | 있습니다 (`session` 쿠키와 `refresh` 쿠키) |
| Next.js 서버가 응답한 상태 코드 | 401 | 307 |
| 신청 `e1` | 취소되지 않았습니다 | 취소됐습니다 |

`<img>`가 보낸 요청과 링크를 눌러 보낸 요청은 모두 cross-site 요청입니다. 브라우저는 링크를 눌러 보낸 요청에만 쿠키를 넣었습니다. 표의 값은 2026-12-08에 로컬 브라우저(Chrome 158)의 시크릿 창에서 확인했습니다. 수정 상태의 결과는 5절에 있습니다. 아래 캡처에서 쿠키의 값은 모자이크로 가렸습니다.

![결함 상태의 Network 탭: <img>가 보낸 cancel 요청의 Request Headers에 Cookie 헤더가 없음](images/defect-5-image-request-defect.png)

![결함 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청의 Request Headers에 Cookie 헤더가 있음](images/defect-5-link-request-defect.png)

## 3. 원인

### 3.1 원인 코드

Next.js 서버는 신청 취소를 GET 요청으로 받습니다. Route Handler는 [`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8\~13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8-L13)에 있습니다.

```ts
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
  if (cancelled.status === 204) return NextResponse.redirect(new URL('/enrollments', req.url));
```

8행은 함수를 `GET`이라는 이름으로 export합니다. Next.js는 Route Handler 파일이 export한 함수의 이름을 HTTP 메서드로 씁니다. 9\~10행은 `getSession()`이 `null`을 반환하면 401로 응답합니다. 12행은 API에 `DELETE /enrollments/:id` 요청을 보냅니다. 8\~12행에는 `Origin` 헤더나 `Content-Type` 헤더를 확인하는 코드가 없습니다.

내 신청 내역 화면은 취소를 링크로 만듭니다([`apps/web/app/enrollments/page.tsx` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/enrollments/page.tsx#L29)).

```tsx
            <a href={`/api/enrollments/${e.id}/cancel`}>취소</a>
```

공격자가 만든 사이트의 페이지에도 주소가 `http://localhost:3000/api/enrollments/e1/cancel`인 링크를 둘 수 있습니다. 브라우저는 링크를 눌러 보내는 요청에 `SameSite=Lax` 쿠키를 넣습니다(2절의 브라우저에서 확인).

### 3.2 값이 어디에서 오는가

| 값 | 어디에서 오는가 | 공격자가 정할 수 있는가 |
|---|---|---|
| HTTP 메서드 | 브라우저. 브라우저는 링크를 눌러 보내는 요청을 GET으로 보냅니다 | 정할 수 있습니다. 공격자는 본인이 만든 사이트의 페이지에 링크를 둡니다 |
| 신청 id | 요청의 URL. Route Handler는 12행의 `params.id`로 읽습니다 | 정할 수 있습니다. 공격자는 링크의 주소에 신청 id를 적습니다. 담당 강사는 API의 `GET /courses/c1/enrollments` 응답에서 신청 id를 조회할 수 있습니다 |
| access token | student1의 브라우저에 저장된 `session` 쿠키. `getSession()`은 [`apps/web/lib/auth.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/auth.ts#L13)의 `cookies().get(SESSION_COOKIE)?.value`로 읽습니다 | 정할 수 없습니다. 공격자는 access token을 읽지 못합니다. student1의 브라우저가 `session` 쿠키를 요청에 넣습니다 |
| 취소를 요청한 사용자 | API. API는 access token으로 사용자를 정합니다. `getSession()`은 [`apps/web/lib/auth.ts` 15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/auth.ts#L15)에서 API에 `GET /auth/me` 요청을 보냅니다 | 정할 수 없습니다. 사용자는 student1입니다 |

공격자는 HTTP 메서드와 신청 id를 정하고, student1의 브라우저는 access token을 넣습니다. Next.js 서버가 받은 요청에는 취소에 필요한 값이 모두 있습니다.

API의 판단에는 결함이 없습니다. API의 `DELETE /enrollments/:id`는 `@Authorize('enrollment:cancel', { resource: 'enrollment' })`로 인가를 확인합니다([`apps/api/src/enrollments/enrollments.controller.ts` 45행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/enrollments/enrollments.controller.ts#L45)). `enrollment:cancel` 규칙은 [`apps/api/src/authz/policy.ts` 44\~48행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44-L48)에 있습니다.

```ts
    case 'enrollment:cancel':
      // 취소는 신청자와 관리자만 한다. 담당 강사는 조회만 할 수 있다.
      if (user.role === 'admin') return true;
      if (!resource) return false;
      return user.role === 'student' && resource.ownerId === user.id;
```

student1의 access token으로 보낸 요청에서 `user.role === 'student' && resource.ownerId === user.id`는 `true`입니다. API는 Next.js 서버가 보낸 `DELETE /enrollments/e1` 요청만 받으므로, student1이 공격자가 만든 사이트의 링크를 눌렀는지를 알 수 없습니다.

### 3.3 신청과 취소의 차이

Next.js 서버는 신청을 `POST /api/enrollments`로 받습니다. 신청과 취소는 모두 DB의 데이터를 바꾸는 요청입니다.

```mermaid
flowchart TB
  subgraph post["신청: POST /api/enrollments"]
    direction TB
    p1["Next.js 서버가<br/>요청을 받음"] --> p2{"Content-Type 헤더가<br/>application/json인가"}
    p2 -- "아니요" --> p3["415로 응답함"]
    p2 -- "예" --> p4{"Origin 헤더가 없거나<br/>Origin 헤더의 host가<br/>Host 헤더와 같은가"}
    p4 -- "아니요" --> p5["403으로 응답함"]
    p4 -- "예" --> p6["session 쿠키의 access token으로<br/>API에 신청 요청을 보냄"]
  end
  subgraph get["취소: GET /api/enrollments/:id/cancel"]
    direction TB
    g1["Next.js 서버가<br/>요청을 받음"] --> g2["Content-Type 헤더와 Origin 헤더를<br/>확인하지 않음"]
    g2 --> g3["session 쿠키의 access token으로<br/>API에 취소 요청을 보냄"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class g2 danger
  class p1,p2,p3,p4,p5,p6,g1,g3 neutral
  style post fill:none,stroke:#57606a
  style get fill:none,stroke:#57606a
```

- 빨간색 상자는 결함 5 때문에 생기는 단계를 나타냅니다.
- "신청" 상자는 [`apps/web/app/api/enrollments/route.ts` 17\~18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/route.ts#L17-L18)이 하는 일입니다. 17행은 `rejectByContentType(req) ?? rejectByOrigin(req)`이고, 두 함수는 [`apps/web/lib/csrf.ts` 16\~27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/csrf.ts#L16-L27)에 있습니다.
- "취소" 상자는 `cancel/route.ts` 8\~12행이 하는 일입니다.

신청에는 CSRF 방어가 세 가지 있습니다.

| CSRF 방어 | 신청 (`POST /api/enrollments`) | 취소 (`GET /api/enrollments/:id/cancel`) |
|---|---|---|
| `SameSite=Lax` 쿠키 | cross-site POST 요청에는 쿠키가 포함되지 않습니다 | 링크를 눌러 보내는 GET 요청에는 쿠키가 포함됩니다 |
| `Content-Type` 헤더 확인 | `rejectByContentType(req)`가 `application/json`이 아닌 요청에 415로 응답합니다 | 확인하지 않습니다 |
| `Origin` 헤더 확인 | `rejectByOrigin(req)`가 `new URL(origin).host === req.headers.get('host')`가 `false`인 요청에 403으로 응답합니다 | 확인하지 않습니다 |

폼이 보낸 cross-site POST 요청에 쿠키가 포함되지 않는 것은 브라우저에서 확인했습니다. 결과는 4.1절의 "채택하지 않은 대안"에 있습니다.

취소를 GET 요청으로 받는 한, `Origin` 헤더 확인을 추가해도 링크를 눌러 보내는 요청을 거부할 수 없습니다. 2절의 캡처에서 링크를 눌러 보낸 요청의 Request Headers에는 `Origin` 헤더가 없습니다. `rejectByOrigin(req)`는 `Origin` 헤더가 없는 요청을 거부하지 않습니다([`apps/web/lib/csrf.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/csrf.ts#L6)의 `if (!origin) return true;`). 그래서 원인은 `Origin` 헤더 확인이 없는 것이 아니라, Next.js 서버가 신청 취소를 GET 요청으로 받는 것입니다.

### 3.4 결함이 있으면 실패하는 테스트

`apps/web/tests/cancel.test.mjs`를 추가했습니다([`468de85`](https://github.com/loquemedalagana/secure-enroll-demo/commit/468de85)). 테스트는 student5가 강의 `c4`를 신청한 뒤에 취소 요청을 보내고, 신청이 남아 있는지를 `GET /api/enrollments/:id`로 확인합니다. 테스트는 쿠키의 값을 assert의 메시지에 넣지 않습니다. 실패한 테스트의 출력에 쿠키의 값이 포함되지 않게 하기 위해서입니다.

| 테스트 | 보내는 요청 | 개발 관점: 무엇을 확인하나 | 보안 관점: 무엇을 지키나 |
|---|---|---|---|
| 신청 취소 CSRF 방어: Next.js 서버는 GET /api/enrollments/:id/cancel 요청만으로 신청을 취소하지 않음 | student5의 쿠키를 넣은 `GET /api/enrollments/:id/cancel` | 응답이 404 또는 405이고, 신청을 조회한 응답이 200인지 | 신청의 무결성. 링크를 눌러 보내는 GET 요청으로 신청이 취소되지 않는가 |
| 신청 취소: Next.js 서버는 본인의 DELETE /api/enrollments/:id 요청에 204로 응답하고 신청을 취소함 | student5의 쿠키와 `Origin: http://127.0.0.1:3196`을 넣은 `DELETE /api/enrollments/:id` | 응답이 204이고, 신청을 조회한 응답이 404인지 | 가용성. 결함을 고친 뒤에도 학생이 본인의 신청을 취소할 수 있는가 |
| 신청 취소 CSRF 방어: Next.js 서버는 Origin 헤더의 주소(https://evil.example)가 Host 헤더의 주소와 다른 곳에서 온 DELETE 요청에 403으로 응답하고 신청을 취소하지 않음 | student5의 쿠키와 `Origin: https://evil.example`을 넣은 `DELETE /api/enrollments/:id` | 응답이 403이고, 신청을 조회한 응답이 200인지 | 신청의 무결성. 세미나 신청 서비스가 아닌 사이트의 페이지가 보낸 DELETE 요청으로 신청이 취소되지 않는가 |

결함 태그(`v2-defect-5`)의 코드에서 `node --test tests/cancel.test.mjs`를 실행하면 3건이 모두 실패합니다.

```
✖ 신청 취소 CSRF 방어: Next.js 서버는 GET /api/enrollments/:id/cancel 요청만으로 신청을 취소하지 않음
    GET 취소 요청의 상태 코드가 307임
✖ 신청 취소: Next.js 서버는 본인의 DELETE /api/enrollments/:id 요청에 204로 응답하고 신청을 취소함
    405 !== 204
✖ 신청 취소 CSRF 방어: Next.js 서버는 Origin 헤더의 주소(https://evil.example)가 Host 헤더의 주소와 다른 곳에서 온 DELETE 요청에 403으로 응답하고 신청을 취소하지 않음
    405 !== 403
```

첫째 테스트는 결함 5가 있어서 실패합니다. Next.js 서버가 `GET /api/enrollments/:id/cancel` 요청에 307로 응답했습니다. 둘째 테스트와 셋째 테스트는 결함 태그의 코드에 `DELETE /api/enrollments/:id`가 없어서 실패합니다. Next.js 서버는 405로 응답했습니다. `DELETE /api/enrollments/:id`는 수정 커밋에서 추가했고, 4절에 있습니다.

### 3.5 보안 관점: 접근통제 구성 요소로 본 결함

| 구성 요소 | 이 결함에서 | 코드에서 확인하는 곳 |
|---|---|---|
| 주체 | 정상으로 동작합니다. Next.js 서버는 `session` 쿠키의 access token을 `Authorization` 헤더에 넣어 API에 보내고, 인증 Guard가 access token을 검증하고 `req.user = user`를 실행합니다 | [`apps/web/lib/auth.ts` 13\~15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/auth.ts#L13-L15), [`apps/api/src/auth/auth.guard.ts` 26\~29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/auth.guard.ts#L26-L29) |
| 시행 (PEP) | 정상으로 동작합니다. API는 토큰 없는 요청에 401로, `can()`이 `false`를 반환한 요청에 403으로 응답합니다 | [`apps/api/src/auth/auth.guard.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/auth.guard.ts#L27), [`apps/api/src/authz/authz.guard.ts` 62행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/authz.guard.ts#L62) |
| 판단 (PE) | 정상으로 동작합니다. `can()`은 `enrollment:cancel`을 `user.role === 'admin'`이거나 `user.role === 'student' && resource.ownerId === user.id`인 요청에 허용합니다 | [`apps/api/src/authz/policy.ts` 44\~48행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44-L48) |
| 요청이 시작된 곳 | **Next.js 서버는 신청 취소를 GET 요청으로 받고, 요청이 세미나 신청 서비스의 화면에서 시작됐는지를 확인하지 않습니다. 이 부분이 결함이고, 그 결과 공격자가 만든 사이트의 링크로 학생의 신청을 학생의 권한으로 취소할 수 있는 취약점(CSRF)이 생깁니다** | [`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8\~12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8-L12) |

결함 8에서는 판단이 끝난 뒤에 핸들러가 신청자를 request body의 `userId`로 정했습니다. 결함 5에서는 주체, 시행, 판단이 모두 정상으로 동작합니다. API가 받는 access token은 신청자인 학생의 access token이고, `can()`은 신청자의 취소 요청을 허용합니다. 요청을 시작한 곳이 공격자가 만든 사이트의 페이지라는 사실은 주체, 시행, 판단의 입력에 없습니다.

제로 트러스트의 원칙으로 보면, 결함 상태의 Next.js 서버는 주체를 요청마다 검증하지만, 쿠키가 포함된 요청은 학생이 보낸 요청이라고 확인하지 않고 신뢰합니다.

## 4. 조치

### 4.1 조치 방안 비교

방안은 다섯 가지를 비교했습니다.

- **방안 1 (신청 취소를 DELETE로 받음)**: `GET /api/enrollments/:id/cancel`을 없애고 신청 취소를 `DELETE /api/enrollments/:id`로 받습니다. 브라우저는 링크를 눌러 보내는 요청을 GET으로 보내므로, 공격자가 만든 사이트의 링크로는 DELETE 요청을 보낼 수 없습니다.
- **방안 2 (`Origin` 헤더 확인)**: `DELETE /api/enrollments/:id`에서 `rejectByOrigin(req)`를 호출합니다. `Origin` 헤더의 host가 `Host` 헤더와 다른 요청에 403으로 응답합니다. 방안 1과 함께 적용합니다.
- **방안 3 (`Sec-Fetch-Site` 헤더 확인)**: `Sec-Fetch-Site` 헤더의 값이 `cross-site`인 요청을 거부합니다. 2절의 표에서 링크를 눌러 보낸 요청의 `Sec-Fetch-Site` 헤더는 `cross-site`입니다.
- **방안 4 (`SameSite=Strict`)**: `session` 쿠키와 `refresh` 쿠키를 `SameSite=Strict`로 설정합니다. 신청 취소는 GET 요청으로 그대로 받습니다.
- **방안 5 (CSRF token)**: API가 로그인할 때 CSRF token을 발급합니다. 내 신청 내역 화면의 취소 버튼은 CSRF token을 `X-CSRF-Token` 헤더에 넣어 보냅니다. 공격자가 만든 사이트의 페이지는 CSRF token을 읽을 수 없으므로 `X-CSRF-Token` 헤더에 넣을 값을 알 수 없습니다.

방안 5는 CSRF token을 비교하는 곳에 따라 두 방식으로 나뉩니다.

- **방식 A**: API의 `DELETE /enrollments/:id`가 `X-CSRF-Token` 헤더를 직접 비교합니다.
- **방식 B**: Next.js 서버가 API의 `POST /auth/verify-csrf`로 CSRF token을 확인한 뒤에 API에 `DELETE /enrollments/:id` 요청을 보냅니다. API의 `DELETE /enrollments/:id`는 바꾸지 않습니다.

검토했지만 적용해 보지 않은 대안이 두 가지 더 있습니다.

- **HMAC으로 서명한 double-submit cookie**: Next.js 서버가 CSRF token을 서명 키로 서명해 쿠키에 넣고, 요청의 `X-CSRF-Token` 헤더의 값을 쿠키의 값과 비교합니다. DB에는 CSRF token을 저장하지 않습니다.
- **POST와 폼**: 신청 취소를 `POST /api/enrollments/:id/cancel`로 받고, 내 신청 내역 화면은 `<form method="post">`로 요청을 보냅니다.

```mermaid
flowchart TB
  subgraph a["결함 상태: GET /api/enrollments/:id/cancel"]
    direction TB
    a1["Next.js 서버가<br/>요청을 받음"] --> a2["Origin 헤더와 CSRF token을<br/>확인하지 않음"]
    a2 --> a3["API에 취소 요청을 보냄"]
  end
  subgraph b["수정 상태: DELETE /api/enrollments/:id"]
    direction TB
    b1["Next.js 서버가<br/>요청을 받음"] --> b2{"Origin 헤더가 없거나<br/>Origin 헤더의 host가<br/>Host 헤더와 같은가"}
    b2 -- "아니요" --> b3["403으로 응답함"]
    b2 -- "예" --> b4{"X-CSRF-Token 헤더의 값이<br/>로그인할 때 받은<br/>CSRF token과 같은가"}
    b4 -- "아니요" --> b5["403으로 응답함"]
    b4 -- "예" --> b6["API에 취소 요청을 보냄"]
  end

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class a2 danger
  class b2,b4 safe
  class a1,a3,b1,b3,b5,b6 neutral
  style a fill:none,stroke:#57606a
  style b fill:none,stroke:#57606a
```

- 빨간색 상자는 결함 5 때문에 생기는 단계를 나타냅니다.
- 초록색 상자는 수정 상태에서 추가한 확인을 나타냅니다. 위의 초록색 상자는 방안 2이고, 아래의 초록색 상자는 방안 5(방식 B)입니다.
- "수정 상태" 상자의 요청은 DELETE 요청입니다(방안 1). 수정 상태에서 Next.js 서버는 `GET /api/enrollments/:id/cancel` 요청에 404로 응답합니다.

#### 실제로 바꿔 본 결과

| 확인 | 결함 상태 | 방안 1과 방안 2 | 방안 4 (`SameSite=Strict`) | 방안 5 (방식 B) | 방식 A |
|---|---|---|---|---|---|
| 커밋 | [`183b405`](https://github.com/loquemedalagana/secure-enroll-demo/commit/183b405) | [`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e) | [`2fd3b27`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2fd3b27) (측정 커밋) | [`9749d9a`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9749d9a), [`bc0f5f5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bc0f5f5), [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15) | [`45d5dd0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/45d5dd0) (측정 커밋) |
| Next.js 서버가 신청 취소를 받는 메서드 | GET | DELETE | GET | DELETE | DELETE |
| 재현 스크립트 판정 | 취약 | 양호 | 취약 | 양호 | 실행하지 않음 |
| 웹 테스트 (`npm test`) | 27건 중 3건 실패 | 27건 통과 | 실행하지 않음 | 30건 통과 | 실행하지 않음 |
| API 테스트 (`npm test`) | 바꾸지 않음 | 바꾸지 않음 | 바꾸지 않음 | 166건 통과 | 166건 중 5건 실패 |
| 브라우저에서 링크를 눌러 보낸 요청 | 쿠키가 포함되고 신청이 취소됨 (2절) | 5절에 있음 | 쿠키가 포함되지 않고 신청이 취소되지 않음 (401) | 5절에 있음 | 확인하지 않음 |
| 바꾸는 양 | | 파일 4개, 추가 37행과 삭제 20행 | 파일 1개, 1행 | 커밋 3개, 추가 287행과 삭제 30행 | 파일 2개, 추가 16행과 삭제 3행 |

재현 스크립트 판정과 테스트 건수는 2026-11-30에 로컬에서 실행한 결과이고, 각 커밋의 메시지에 적었습니다.

방안 4는 결함 상태의 코드에 커밋 하나([`2fd3b27`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2fd3b27))로 적용해 측정했습니다. [`apps/web/lib/session.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2fd3b27/apps/web/lib/session.ts#L29)의 `sameSite: 'lax'`를 `sameSite: 'strict'`로 바꿨습니다. 재현 스크립트의 판정은 취약 그대로입니다. 재현 스크립트는 쿠키를 요청에 직접 넣으므로 `SameSite` 속성의 영향을 받지 않습니다. 브라우저에서 확인한 결과(2026-12-20, Chrome 158)는 다릅니다. 공격자가 만든 페이지의 링크를 눌러 보낸 요청에 쿠키가 포함되지 않았고, Next.js 서버는 401로 응답했습니다. 신청 `e1`은 취소되지 않았습니다. 방안 4의 코드는 커밋 [`a7d2d4e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a7d2d4e)에서 되돌렸습니다.

![방안 4를 적용한 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청의 Request Headers에 Cookie 헤더가 없고, 화면에 {"error":"unauthorized"}가 나옴](images/defect-5-link-request-strict.png)

방식 A는 방안 5(방식 B)를 적용한 코드에 커밋 하나([`45d5dd0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/45d5dd0))로 적용해 측정했습니다. API의 `DELETE /enrollments/:id`가 `X-CSRF-Token` 헤더가 없는 요청에 403으로 응답하게 바꿨습니다. API 테스트는 166건 중 5건이 실패했습니다. 실패한 테스트 가운데 3건은 `Authorization` 헤더만 넣어 `DELETE /enrollments/:id` 요청을 보내는 테스트입니다. `Authorization` 헤더만 넣는 요청은 쿠키를 쓰지 않으므로 CSRF가 성립하지 않습니다. 나머지 2건(신청 생성 테스트)이 실패한 이유는 확인하지 않았습니다. 방식 A의 코드는 커밋 [`9fd30f0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9fd30f0)에서 되돌렸습니다.

**고른 것**: 방안 1, 방안 2, 방안 5(방식 B)를 적용합니다. 수정 태그 `v2-fix-5`는 방안 1과 방안 2를 적용한 커밋을 가리킵니다. 방안 5는 수정 태그 뒤의 커밋 세 개로 적용했습니다.

**이유**: 결함의 원인은 Next.js 서버가 신청 취소를 GET 요청으로 받는 것이고, 방안 1은 원인을 없앱니다. 방안 2의 `rejectByOrigin(req)`는 `Origin` 헤더가 없는 요청을 거부하지 않습니다([`apps/web/lib/csrf.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/lib/csrf.ts#L6)의 `if (!origin) return true;`). 방안 5는 `X-CSRF-Token` 헤더가 없는 요청을 거부하므로, `Origin` 헤더가 없는 DELETE 요청도 CSRF token이 없으면 거부합니다.

**채택하지 않은 대안**:

- **방안 3 (`Sec-Fetch-Site` 헤더 확인)**: 적용해 보지 않았습니다. 재현 스크립트와 테스트는 Node.js의 `fetch`로 요청을 보내고, `Sec-Fetch-Site` 헤더를 넣지 않습니다.
- **방안 4 (`SameSite=Strict`)**: 브라우저에서는 링크를 눌러 보낸 요청에 쿠키가 포함되지 않아 신청이 취소되지 않았습니다. 그러나 방안 4는 Next.js 서버가 신청 취소를 GET 요청으로 받는 원인을 그대로 둡니다. 재현 스크립트의 판정도 바뀌지 않았습니다.
- **방식 A**: API가 `Authorization` 헤더만 넣은 요청도 거부합니다. 방식 B는 쿠키를 쓰는 요청을 받는 Next.js 서버에서만 CSRF token을 확인합니다.
- **HMAC으로 서명한 double-submit cookie**: Next.js 서버에 서명 키가 있어야 합니다. 서명 키(`TOKEN_SECRET`)는 API에만 있습니다([`docs/decisions.md`의 "2. 토큰은 API가 발급하고 검증한다"](../decisions.md#2-토큰은-api가-발급하고-검증한다)). 방안 5(방식 B)는 Next.js 서버에 서명 키를 두지 않습니다.
- **POST와 폼**: 결함 태그의 코드에서 바꾸는 양은 가장 적습니다. 그러나 Next.js 서버가 신청 취소를 받는 메서드(POST)가 API의 메서드(`DELETE /enrollments/:id`)와 달라집니다. 공격자가 만든 페이지의 폼이 보낸 `POST /api/enrollments/e1/cancel` 요청은 브라우저에서 확인했습니다(2026-12-25, Chrome 158, 방안 1, 방안 2, 방안 5를 적용한 코드). 요청에 `Cookie` 헤더가 없었고, `Origin` 헤더는 `http://127.0.0.1:4812`, `Sec-Fetch-Site` 헤더는 `cross-site`였습니다. Next.js 서버는 401로 응답했습니다.

![수정 상태의 Network 탭: 공격자가 만든 페이지의 폼이 보낸 POST 요청의 Request Headers에 Cookie 헤더가 없고 Origin 헤더가 있음](images/defect-5-form-post-fix.png)

**감수하는 것**:

- 수정 태그 `v2-fix-5`의 코드는 `Origin` 헤더가 없는 DELETE 요청이 세미나 신청 서비스의 화면에서 시작된 요청인지를 확인하지 않습니다. 방안 5를 적용한 커밋([`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15))부터 확인합니다.
- Next.js 서버는 CSRF token을 `csrf` 쿠키에 둡니다. OWASP CSRF Prevention Cheat Sheet는 synchronizer token pattern에서 CSRF token을 쿠키로 전송하지 말라고 적습니다. 이 설계에서 API는 `csrf` 쿠키의 값을 비교하지 않고, `X-CSRF-Token` 헤더의 값의 해시를 DB의 `csrfTokenHash`와 비교합니다. `csrf` 쿠키는 `HttpOnly`이므로 페이지의 스크립트가 `document.cookie`를 통해 읽을 수 없습니다.
- CSRF token은 로그인 한 번에 한 개이고, refresh token을 교체해도 바뀌지 않습니다.
- 미들웨어는 GET 요청에서도 refresh token을 교체합니다([`apps/web/middleware.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/middleware.ts#L13)). 방안 1은 신청 취소에만 적용했습니다.

### 4.2 적용한 조치

방안 1과 방안 2를 커밋 하나([`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e))로 적용했습니다. 태그 `v2-fix-5`는 `b0e180e`를 가리킵니다.

```diff
+export async function DELETE(req: Request, { params }: { params: { id: string } }) {
+  const rejected = rejectByOrigin(req);
+  if (rejected) return rejected;
+
+  const session = await getSession();
+  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
+
+  // 취소할 수 있는지는 API가 판단한다.
+  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
+  if (cancelled.status === 204) return new NextResponse(null, { status: 204 });
```

| 파일 | 바꾼 것 |
|---|---|
| `apps/web/app/api/enrollments/[id]/cancel/route.ts` | 파일을 지웠습니다. Next.js 서버는 `GET /api/enrollments/:id/cancel` 요청에 404로 응답합니다 |
| [`apps/web/app/api/enrollments/[id]/route.ts` 28\~42행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L28-L42) | `DELETE`를 추가했습니다. 29행의 `rejectByOrigin(req)`를 32행의 `getSession()`보다 먼저 호출합니다 |
| [`apps/web/app/enrollments/cancel-button.tsx` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/app/enrollments/cancel-button.tsx#L6) | 취소 버튼을 추가했습니다. 취소 버튼은 `fetch(..., { method: 'DELETE' })`로 요청을 보냅니다 |
| [`apps/web/app/enrollments/page.tsx` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/app/enrollments/page.tsx#L29) | 취소 링크를 `<CancelButton id={e.id} />`로 바꿨습니다 |

`DELETE`에서는 `rejectByContentType(req)`를 호출하지 않습니다. request body가 없는 DELETE 요청에는 `Content-Type` 헤더가 없습니다.

방안 5(방식 B)는 수정 태그 뒤의 커밋 세 개로 적용했습니다.

| 커밋 | 바꾼 것 |
|---|---|
| [`9749d9a`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9749d9a) | API는 `POST /auth/login`에 응답하면서 CSRF token을 발급하고, DB의 `refresh_tokens` 테이블에는 SHA-256 해시(`csrfTokenHash`)만 저장합니다 |
| [`bc0f5f5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bc0f5f5) | API에 `POST /auth/verify-csrf`를 추가했습니다. API는 `where: { userId, csrfTokenHash: hashCsrfToken(csrfToken), revokedAt: null, expiresAt: { gt: new Date() } }`인 행이 있으면 204로, 없으면 403으로 응답합니다([`apps/api/src/auth/auth.service.ts` 119\~125행](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc0f5f5/apps/api/src/auth/auth.service.ts#L119-L125)) |
| [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15) | Next.js 서버는 CSRF token을 `csrf` 쿠키에 두고([`apps/web/lib/session.ts` 38\~40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/lib/session.ts#L38-L40)), 내 신청 내역 화면의 HTML에 넣습니다([`apps/web/app/enrollments/page.tsx` 24행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/app/enrollments/page.tsx#L24)). 취소 버튼은 `headers: { 'x-csrf-token': csrfToken }`을 넣어 요청을 보냅니다([`apps/web/app/enrollments/cancel-button.tsx` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/app/enrollments/cancel-button.tsx#L6)). `DELETE /api/enrollments/:id`와 `POST /api/enrollments`는 `rejectByCsrfToken(req, session.token)`을 호출합니다([`apps/web/lib/csrf.ts` 33\~41행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/lib/csrf.ts#L33-L41)) |

CI 실행 기록은 5절에 있습니다.

## 5. 조치 뒤 재확인

방안 1, 방안 2, 방안 5(방식 B)를 적용한 코드(브랜치 `v2/09-web-enroll`)로 DB, API, Next.js 서버를 로컬에서 띄우고, 2절에서 실행한 재현 스크립트를 2026-12-20에 다시 실행한 결과입니다. 수정 태그 `v2-fix-5`의 코드로 실행한 결과는 아래 "CI 실행 기록"에 있습니다.

```bash
node .github/scripts/up.mjs
node .github/scripts/defects/defect-5.mjs --expect blocked
```

```
결함 5: 신청 취소를 GET 요청으로 받음
대상: http://127.0.0.1:3000
- POST /enrollments (student3, student4, 강의 c1, API)
    → 상태 코드 201, 201
- GET /courses/c1/enrollments (instructor1, API)
    → 상태 코드 200 · 두 학생의 신청 id를 읽음
- DELETE /enrollments/<student3의 신청 id> (instructor1, API)
    → 상태 코드 403
- GET /api/enrollments/<student3의 신청 id>/cancel (student3의 session 쿠키와 refresh 쿠키)
    → 상태 코드 404
- GET /api/enrollments/<student4의 신청 id>/cancel (student4의 refresh 쿠키만)
    → 상태 코드 404
- GET /enrollments/<신청 id> (student3, student4, API)
    → 상태 코드 200, 200
판정: 양호 (GET 요청으로 신청이 취소되지 않음)
```

Next.js 서버는 `GET /api/enrollments/<신청 id>/cancel` 요청에 404로 응답합니다. student3과 student4가 API에서 자신의 신청을 조회하면 API는 200으로 응답합니다. 신청이 취소되지 않았다는 뜻입니다.

2절의 요청 1\~3도 다시 보냈습니다.

| 요청 | 결함 상태 (2절) | 조치 뒤 |
|---|---|---|
| 요청 1 (`POST /api/login`) | 200. `Set-Cookie` 헤더가 두 개(`session`, `refresh`)입니다 | 200. `Set-Cookie` 헤더가 세 개(`session`, `refresh`, `csrf`)이고, 세 개에 `HttpOnly`와 `SameSite=lax` 속성이 있습니다 |
| 요청 2 (`GET /api/enrollments/e1/cancel`) | 307 | 404 |
| 요청 3 (`GET /api/enrollments/e1`) | 404 | 200 |

`cookies.txt`에 저장한 쿠키를 넣어 Next.js 서버에 `DELETE /api/enrollments/e1` 요청을 보낸 결과입니다. `X-CSRF-Token` 헤더는 넣지 않았습니다.

| 요청에 넣은 `Origin` 헤더 | Next.js 서버가 응답한 상태 코드 | 403으로 응답한 함수 |
|---|---|---|
| 넣지 않음 | 403 | `rejectByCsrfToken` ([`apps/web/lib/csrf.ts` 35행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/lib/csrf.ts#L35)) |
| `Origin: https://evil.example` | 403 | `rejectByOrigin` ([`apps/web/lib/csrf.ts` 26행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/lib/csrf.ts#L26)) |
| `Origin: http://127.0.0.1:3000` | 403 | `rejectByCsrfToken` ([`apps/web/lib/csrf.ts` 35행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/lib/csrf.ts#L35)) |

403으로 응답한 함수는 코드의 호출 순서로 판단했습니다. `DELETE`는 `rejectByOrigin(req)`를 먼저 호출하고([`apps/web/app/api/enrollments/[id]/route.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L29)), 그 뒤에 `rejectByCsrfToken(req, session.token)`을 호출합니다([34행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L34)).

`DELETE` 요청 세 개를 보낸 뒤에 요청 3을 다시 보내면 Next.js 서버는 200으로 응답합니다. 신청 `e1`은 취소되지 않았습니다. `Origin` 헤더를 넣지 않은 요청은 4.1절의 "감수하는 것"에 적은 요청입니다.

브라우저에서 확인:

2절과 같은 순서로 `student1`로 로그인하고 `http://127.0.0.1:4812/`를 열었습니다. 표의 값은 2026-12-20에 로컬 브라우저(Chrome 158)의 시크릿 창에서 확인했습니다.

1. 페이지의 "1. 링크"를 누릅니다.
2. 페이지의 "5. fetch()로 DELETE"를 누릅니다. 페이지의 스크립트가 `fetch('http://localhost:3000/api/enrollments/e1', { method: 'DELETE', credentials: 'include' })`를 호출합니다.
3. 주소창에 `http://localhost:3000/enrollments`를 입력하고, 내 신청 내역 화면의 "취소" 버튼을 누릅니다.

| | 1. 링크를 눌러 보낸 요청 | 2. 페이지의 스크립트가 `fetch()`로 보낸 요청 | 3. "취소" 버튼을 눌러 보낸 요청 |
|---|---|---|---|
| 브라우저가 보낸 요청 | `GET /api/enrollments/e1/cancel` | `OPTIONS /api/enrollments/e1` (preflight 요청) | `DELETE /api/enrollments/e1` |
| `Sec-Fetch-Site` 헤더 | `cross-site` | `cross-site` | `same-origin` |
| `Origin` 헤더 | 없습니다 | `http://127.0.0.1:4812` | `http://localhost:3000` |
| `Cookie` 헤더 | 있습니다 (`session`, `refresh`, `csrf`) | 없습니다 | 있습니다 (`session`, `refresh`, `csrf`) |
| `X-CSRF-Token` 헤더 | 없습니다 | 없습니다 | 있습니다 |
| Next.js 서버가 응답한 상태 코드 | 404 | 401 | 204 |
| 신청 `e1` | 취소되지 않았습니다 | 취소되지 않았습니다 | 취소됐습니다 |

브라우저는 조치 뒤에도 링크를 눌러 보낸 요청에 쿠키를 넣었습니다. 쿠키의 `SameSite` 속성은 `Lax` 그대로입니다. Next.js 서버는 `GET /api/enrollments/:id/cancel`을 받는 코드가 없으므로 404로 응답했습니다.

페이지의 스크립트가 `fetch()`로 DELETE 요청을 보내면, 브라우저는 preflight 요청(브라우저가 일부 cross-origin 요청을 보내기 전에 서버에 먼저 보내는 `OPTIONS` 요청)을 먼저 보냅니다. 브라우저는 preflight 요청에 쿠키를 넣지 않습니다. 미들웨어는 `refresh` 쿠키가 없는 `/api/` 경로의 요청에 401로 응답합니다([`apps/web/middleware.ts` 11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/middleware.ts#L11), [35\~37행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/middleware.ts#L35-L37)). 브라우저는 DELETE 요청을 보내지 않았고, 페이지에는 "TypeError: Failed to fetch"가 나왔습니다.

아래 캡처에서 쿠키의 값과 `X-CSRF-Token` 헤더의 값은 모자이크로 가렸습니다.

![수정 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청에 Cookie 헤더가 있고, 화면에 404가 나옴](images/defect-5-link-request-fix.png)

![수정 상태의 Network 탭: 브라우저가 보낸 OPTIONS 요청에 Next.js 서버가 401로 응답했고, 페이지에 "TypeError: Failed to fetch"가 나옴](images/defect-5-fetch-delete-fix.png)

![수정 상태의 Network 탭: "취소" 버튼을 눌러 보낸 DELETE 요청에 Origin 헤더와 X-Csrf-Token 헤더가 있음](images/defect-5-cancel-button-fix.png)

| 확인 | 결함 상태 (`v2-defect-5`) | 조치 뒤 |
|---|---|---|
| 재현 스크립트 판정 | 취약 (GET 요청으로 신청이 취소됨) | 양호 (GET 요청으로 신청이 취소되지 않음) |
| 쿠키를 넣은 `GET /api/enrollments/e1/cancel` | 307 | 404 |
| 브라우저에서 링크를 눌러 보낸 요청 | 쿠키가 포함되고 신청이 취소됨 | 쿠키가 포함되고 신청이 취소되지 않음 (404) |
| 수정 태그의 웹 테스트 27건 | 3건 실패 | 모두 통과 |
| 브랜치 `v2/09-web-enroll`의 웹 테스트 37건 | 실행하지 않음 | 모두 통과 (2026-12-20, 로컬) |

### CI 실행 기록

[PR 17](https://github.com/loquemedalagana/secure-enroll-demo/pull/17)(브랜치 `v2/09-web-enroll`)의 커밋 [`905e661`](https://github.com/loquemedalagana/secure-enroll-demo/commit/905e661)에서 GitHub Actions가 실행한 결과입니다. `ci` 워크플로는 브랜치의 코드를 검사하고, `defects` 워크플로는 결함 태그와 수정 태그의 코드로 재현 스크립트와 테스트를 실행합니다.

| 워크플로 | 결과 |
|---|---|
| `ci` | 통과. `api`, `web`, `audit` 두 개, `netpol`, `packet-capture` job이 통과했습니다 ([실행 50611981322](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/50611981322)) |
| `defects` | 통과. `defect 5` job은 결함 태그에서 "판정: 취약 (GET 요청으로 신청이 취소됨)", 수정 태그에서 "판정: 양호 (GET 요청으로 신청이 취소되지 않음)"을 출력했습니다. 결함 태그의 코드에 수정 태그의 웹 테스트를 실행하면 27건 중 3건이 실패하고, 수정 태그의 코드에서는 27건이 모두 통과합니다 ([실행 50611981261](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/50611981261)) |

## 6. Burp Suite 진단 기록

작성 전.
