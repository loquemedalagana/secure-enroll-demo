# 결함 4 진단 보고서: 로그인 응답 쿠키의 HttpOnly 속성 없음 (Next.js 서버가 토큰이 포함된 쿠키를 `httpOnly` 없이 설정)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-4`의 코드로 로컬에서 띄운 Next.js 서버(`http://127.0.0.1:3000`)와 API(`http://127.0.0.1:4000`) |
| 경로 | Next.js 서버의 `POST /api/login`. 로그인 요청에 대한 응답의 `Set-Cookie` 헤더에서 토큰이 포함된 쿠키가 설정됩니다 |
| 분류 | OWASP Top 10 2025 A02 Security Misconfiguration / CWE-1004 (민감 정보가 포함된 쿠키에 `HttpOnly` 속성이 없음) |
| 위험도 | 중간 |
| 해당 구성 요소 | 주체의 자격 증명(토큰)을 저장하는 곳(브라우저의 쿠키). 시행 지점(PEP)과 판단(PE)은 API에 있고 정상으로 동작합니다. Next.js 서버가 쿠키 옵션에 `httpOnly: true`를 지정하지 않아서, 페이지의 스크립트가 토큰을 읽을 수 있습니다 |
| 상태 | 조치 완료 (`v2-fix-4`) |

## 1. 요약

```mermaid
sequenceDiagram
  autonumber
  participant B as 브라우저
  participant W as Next.js 서버
  participant A as API

  B->>W: POST /api/login<br/>아이디, 비밀번호
  W->>A: POST /auth/login<br/>아이디, 비밀번호
  A-->>W: 200 토큰
  W->>A: GET /auth/me<br/>Authorization: Bearer <토큰>
  A-->>W: 200 사용자의 id와 역할
  rect rgb(252, 235, 235)
    W-->>B: 200 Set-Cookie: session=<토큰>; Path=/; Expires=<만료 시각>; Max-Age=3600; SameSite=lax<br/>HttpOnly 없음 (결함 4)
  end
  Note over B: 페이지의 스크립트가 document.cookie를 통해<br/>토큰을 읽을 수 있음
```

- 빨간색 상자는 Next.js 서버가 `HttpOnly` 속성 없이 쿠키를 설정하는 응답을 나타냅니다.

Next.js 서버는 로그인 요청(`POST /api/login`)에 응답할 때 토큰이 포함된 쿠키(`session`)를 설정합니다. `session` 쿠키의 옵션에는 `httpOnly: true`가 없습니다. 세미나 신청 서비스의 페이지(예: `/enrollments`)에서 실행되는 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 있습니다. `session` 쿠키의 값은 API가 발급한 토큰이므로, 토큰을 읽은 공격자는 만료 전까지 Next.js 서버를 거치지 않고 API에 직접 요청할 수 있습니다. 결함 7(저장형 XSS)과 이어지는 전체 흐름의 이름은 XSS를 통한 HTTP 세션 하이재킹이고, 이 보고서는 페이지의 스크립트가 토큰을 읽을 수 있다는 것까지만 다룹니다.

위험도를 중간으로 본 근거입니다.

| | 근거 |
|---|---|
| 높이는 쪽 | `session` 쿠키의 값은 API가 발급한 토큰이고, API는 호출한 쪽이 Next.js 서버인지 확인하지 않습니다. 토큰을 읽은 공격자는 만료 전까지 토큰의 사용자를 사칭해 API에 직접 요청할 수 있습니다 |
| 높이는 쪽 | 로그인 경로([`apps/web/app/api/login/route.ts` 50~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/app/api/login/route.ts#L50-L55))는 로그인한 사용자의 역할을 읽지 않고 모든 로그인에 같은 쿠키 옵션을 씁니다. 그래서 관리자가 로그인하면 관리자의 토큰이 포함된 `session` 쿠키에도 `HttpOnly` 속성이 없습니다. 관리자가 로그인한 브라우저에서 공격자가 삽입한 스크립트가 실행되면, 공격자는 관리자의 토큰으로 관리자만 볼 수 있는 전체 신청 목록(전화번호 포함)을 조회할 수 있습니다 |
| 높이는 쪽 | 만료 전에 토큰을 무효로 만드는 기능이 없습니다 |
| 낮추는 쪽 | 결함 4만으로는 토큰이 노출되지 않습니다. 공격자가 먼저 이 서비스의 페이지에 스크립트를 삽입해야 합니다(XSS). `v2/08-web-to-api` 브랜치의 코드에는 스크립트를 삽입할 수 있는 결함이 없고, 스크립트 삽입(결함 7)은 `v2/09-web-enroll` 브랜치에서 다룹니다 |
| 낮추는 쪽 | 토큰은 발급 1시간 뒤에 만료됩니다([`apps/api/src/auth/token.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/api/src/auth/token.ts#L6)의 `TOKEN_TTL_SECONDS = 60 * 60`) |

위험도를 높음이 아니라 중간으로 둔 이유는, 공격하려면 공격자가 먼저 이 서비스의 페이지에 스크립트를 삽입해야 하기 때문입니다. 결함 7이 있는 코드에서는 높음으로 봐야 합니다.

## 2. 재현 절차

준비 (결함 태그의 코드로 DB, API, Next.js 서버를 함께 띄웁니다):

```bash
git checkout v2-defect-4
node .github/scripts/up.mjs
```

요청 1 (`student1`로 로그인):

```bash
curl -s -i -X POST -H 'content-type: application/json' \
  -d '{"username":"student1","password":"student1-pass"}' \
  http://127.0.0.1:3000/api/login
```

Next.js 서버는 200으로 응답합니다. 응답의 `Set-Cookie` 헤더에 `HttpOnly` 속성이 없습니다. 아래 출력에서 토큰과 만료 시각은 가렸습니다.

```
HTTP/1.1 200 OK
content-type: application/json
set-cookie: session=<토큰>; Path=/; Expires=<만료 시각>; Max-Age=3600; SameSite=lax

{"ok":true,"role":"student"}
```

요청 2 (`session` 쿠키의 값을 `Authorization` 헤더에 넣어 API에 요청):

```bash
curl -s -H 'authorization: Bearer <session 쿠키의 값>' http://127.0.0.1:4000/auth/me
```

API는 200으로 응답합니다. `session` 쿠키의 값이 API가 발급한 토큰이라는 뜻입니다.

```json
{"id":"u1","role":"student"}
```

재현 스크립트 (`main`의 스크립트를 결함 상태의 Next.js 서버와 API에 실행):

```bash
node .github/scripts/defects/defect-4.mjs
```

```
결함 4: 로그인 응답의 Set-Cookie 헤더
대상: http://127.0.0.1:3000
- POST /api/login (student1)
    → 상태 200 · Set-Cookie의 속성: Path, Expires, Max-Age, SameSite
- GET /auth/me (session 쿠키의 값을 Authorization 헤더에 넣어 API에 요청)
    → 상태 200
판정: 취약 (Set-Cookie에 HttpOnly 속성 없음)
```

재현 스크립트는 토큰의 값을 출력하지 않고 `Set-Cookie` 헤더의 속성 이름만 출력합니다.

브라우저에서 확인 (`http://127.0.0.1:3000/login`에서 `student1`로 로그인한 뒤, 개발자 도구의 Console에 입력):

```js
document.cookie
```

```
"session=<토큰>"
```

결함 상태에서는 `document.cookie`가 `session=<토큰>`을 반환합니다. 페이지의 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 있다는 뜻입니다. `document.cookie`의 반환값은 2026-11-29에 로컬 브라우저(Chrome)에서 확인했습니다. 수정 상태의 결과는 5절에 있습니다. 아래 캡처에서 토큰은 모자이크로 가렸습니다.

![결함 상태의 Console: document.cookie가 session= 뒤에 토큰을 반환함](images/defect-4-document-cookie-defect.png)

개발자 도구의 Application 탭에서도 `document.cookie`를 통해 토큰을 읽을 수 있다는 것을 확인할 수 있습니다. Cookies 아래의 `http://127.0.0.1:3000`을 누르면 `session` 쿠키의 HttpOnly 열이 빈칸입니다.

![결함 상태의 Application 탭: session 쿠키의 HttpOnly 열이 빈칸](images/defect-4-cookies-defect.png)

## 3. 원인

### 3.1 원인 코드

로그인 경로는 API가 발급한 토큰을 `session` 쿠키로 설정합니다. 쿠키 옵션은 [`apps/web/app/api/login/route.ts` 50~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/app/api/login/route.ts#L50-L55)에 있고, `httpOnly: true`가 없습니다.

```ts
  res.cookies.set(SESSION_COOKIE, token, {
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 60 * 60,
  });
```

`sameSite: 'lax'`는 세미나 신청 서비스가 아닌 사이트의 페이지에서 시작된 요청에 브라우저가 쿠키를 포함할지를 정하는 옵션입니다. 세미나 신청 서비스의 페이지에서 실행되는 스크립트가 `document.cookie`를 통해 쿠키를 읽을 수 있는지 여부는 `httpOnly` 옵션만이 정합니다.

### 3.2 값이 어디에서 오는가

| 값 | 어디에서 오는가 | 어디에 저장되는가 | 누가 읽을 수 있는가 |
|---|---|---|---|
| 토큰 | API의 `POST /auth/login` 응답 | 브라우저의 쿠키(`session`). 서버에는 세션 저장소를 두지 않고, API가 요청마다 토큰의 서명과 만료를 확인합니다 | Next.js 서버(브라우저가 요청에 포함한 `Cookie` 헤더를 [`apps/web/lib/auth.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/lib/auth.ts#L13)의 `cookies().get(SESSION_COOKIE)`로 읽음). **결함 상태에서는 세미나 신청 서비스의 페이지(예: `/enrollments`)에서 실행되는 스크립트도 `document.cookie`를 통해 읽을 수 있음** |
| 쿠키 옵션 | `route.ts` 50~55행에 적힌 값 | 브라우저의 쿠키. 브라우저는 `Set-Cookie` 헤더의 속성을 `session` 쿠키의 값과 함께 저장합니다. 개발자 도구 Application 탭의 Cookies에서 `session` 쿠키의 Path, Expires, SameSite, HttpOnly 열로 볼 수 있습니다 | 브라우저. 브라우저는 `HttpOnly` 속성이 있는 쿠키를 `document.cookie`에 포함하지 않습니다 |

`session` 쿠키의 값은 API가 발급한 토큰이고, 브라우저가 쿠키에 저장합니다. 세미나 신청 서비스는 토큰 방식이라 서버에 세션 저장소를 두지 않고, API가 요청마다 토큰의 서명과 만료를 확인합니다([결정 기록](../decisions.md) 2번). 그래서 쿠키의 값을 읽은 공격자는 쿠키의 값을 `Authorization` 헤더에 넣어 API에 요청할 수 있습니다. 인증 Guard([`apps/api/src/auth/auth.guard.ts` 25~28행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/api/src/auth/auth.guard.ts#L25-L28))는 토큰이 유효한지만 확인하고 `req.user = user`를 실행하므로, 공격자가 보낸 요청과 토큰의 사용자가 보낸 요청을 구분하지 못합니다. 인가 Guard([`apps/api/src/authz/authz.guard.ts` 59행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/api/src/authz/authz.guard.ts#L59))는 `req.user`의 역할로 `can(user, rule.action, resource)`를 판단하므로(RBAC), 공격자는 토큰의 사용자를 사칭해 토큰의 사용자가 할 수 있는 일을 할 수 있습니다.

### 3.3 XSS와 CSRF의 차이

```mermaid
flowchart TB
  subgraph xss["XSS를 통한 토큰 탈취 (결함 7 + 결함 4)"]
    direction TB
    x1["공격자가 신청 메모에<br/>스크립트를 삽입함"] --> x2["강사가 수강생 명단 화면을 열면<br/>공격자가 삽입한 스크립트가<br/>강사의 브라우저에서 실행됨"]
    x2 --> x3["스크립트가 document.cookie를 통해<br/>토큰을 읽음"]
    x3 --> x4["공격자가 토큰을 받아<br/>강사를 사칭함"]
  end
  subgraph csrf["CSRF (결함 5)"]
    direction TB
    c1["공격자가 본인이 만든 사이트에<br/>링크를 둠"] --> c2["로그인한 학생이 링크를 누르면<br/>브라우저가 이 서비스에 요청을 보냄"]
    c2 --> c3["브라우저가 요청에<br/>session 쿠키를 포함함"]
    c3 --> c4["학생의 권한으로 신청이 취소됨<br/>공격자는 토큰을 읽지 않음"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class x3 danger
  class x1,x2,x4,c1,c2,c3,c4 neutral
  style xss fill:none,stroke:#57606a
  style csrf fill:none,stroke:#57606a
```

- 빨간색 상자는 결함 4 때문에 생기는 단계를 나타냅니다. `HttpOnly` 속성이 없어서 공격자가 삽입한 스크립트가 토큰을 읽을 수 있습니다.
- 왼쪽은 결함 7과 결함 4가 이어지는 흐름이고, 이름은 XSS를 통한 HTTP 세션 하이재킹입니다.
- 오른쪽은 결함 5의 흐름입니다. 경로 `GET /api/enrollments/e1/cancel`은 결함 5의 계획([v2-defects.md](../v2-defects.md))에 있는 경로이고, `v2/09-web-enroll` 브랜치에서 정한 경로로 맞춥니다.

XSS에서는 공격자가 신청 메모에 삽입한 스크립트가 이 서비스의 페이지에서 실행됩니다. 그래서 `HttpOnly` 속성이 없으면 공격자가 삽입한 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 있습니다(결함 4). CSRF에서 공격자는 이 서비스의 페이지에 스크립트를 삽입하지 않습니다. 공격자는 본인이 만든 사이트에 링크를 두고, 로그인한 학생이 그 링크를 누르게 합니다. 학생의 브라우저는 `GET /api/enrollments/e1/cancel`을 보내면서 요청에 `session` 쿠키를 포함합니다(결함 5). 공격자는 토큰을 읽지 않습니다.

`HttpOnly` 속성은 XSS에서 토큰을 읽는 단계를 없앱니다. CSRF에는 `HttpOnly` 속성이 아무 영향을 주지 않습니다. CSRF를 막는 것은 `SameSite` 속성과 HTTP 메서드입니다. `session` 쿠키는 `SameSite=Lax`입니다. 브라우저는 세미나 신청 서비스가 아닌 사이트의 페이지에서 링크를 눌러 세미나 신청 서비스로 이동하는 GET 요청에는 `session` 쿠키를 포함합니다. 세미나 신청 서비스가 아닌 사이트의 페이지가 보내는 POST와 DELETE 요청에는 `session` 쿠키를 포함하지 않습니다. 그래서 결함 5의 수정은 웹이 상태를 바꾸는 요청을 POST와 DELETE로만 받게 하는 것입니다.

### 3.4 결함이 있으면 실패하는 테스트

`apps/web/tests/login.test.mjs`에 "쿠키 보안 속성: Next.js 서버는 로그인 응답의 Set-Cookie 헤더에 HttpOnly 속성을 포함함"을 추가했습니다([`a0fceb5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a0fceb5)). 테스트는 `Set-Cookie` 헤더의 값을 비교하지 않고 속성의 이름만 확인합니다. 실패한 테스트의 출력에 토큰이 포함되지 않게 하기 위해서입니다.

| 테스트 | 보내는 요청 | 개발 관점: 무엇을 확인하나 | 보안 관점: 무엇을 지키나 |
|---|---|---|---|
| 쿠키 보안 속성: Next.js 서버는 로그인 응답의 Set-Cookie 헤더에 HttpOnly 속성을 포함함 | `student1`로 `POST /api/login` | 응답이 200이고, `Set-Cookie` 헤더의 속성 이름에 `HttpOnly`가 있는지 | 토큰의 기밀성. 페이지의 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 없는가 |

테스트를 추가한 커밋에서 웹 테스트는 14건 중 13건이 통과하고 1건이 실패합니다.

```
✖ 쿠키 보안 속성: Next.js 서버는 로그인 응답의 Set-Cookie 헤더에 HttpOnly 속성을 포함함
    Set-Cookie 헤더에 HttpOnly 속성이 없음
```

결함 태그(`v2-defect-4`)의 코드에서는 기존 웹 테스트 13건이 모두 통과합니다. 결함 4가 있는 코드에서 실패하는 테스트가 없었다는 뜻입니다. 권한 매트릭스 테스트(`apps/web/tests/matrix.test.mjs`)는 브라우저 환경이 아닌 곳에서 요청을 보내므로, 로그인 응답의 `Set-Cookie` 헤더를 받은 뒤에 하는 일이 브라우저와 다릅니다.

```mermaid
flowchart TB
  subgraph t["권한 매트릭스 테스트"]
    direction TB
    t1["로그인 응답의<br/>Set-Cookie 헤더를 받음"] --> t2["Set-Cookie 헤더에서<br/>session=<토큰>만 남김<br/>속성(HttpOnly 포함)은 쓰지 않음"]
    t2 --> t3["다음 요청에<br/>Cookie: session=<토큰>을 포함함"]
    t2 -. "document.cookie를 읽지 않음" .-> t4["HttpOnly 설정 유무와 상관없이<br/>테스트의 결과가 같음"]
  end
  subgraph b["브라우저"]
    direction TB
    b1["로그인 응답의<br/>Set-Cookie 헤더를 받음"] --> b2["session 쿠키를<br/>속성과 함께 저장함"]
    b2 --> b3["다음 요청에<br/>Cookie: session=<토큰>을 포함함"]
    b2 -. "HttpOnly가 없을 때만" .-> b4["document.cookie에<br/>session 쿠키를 포함함"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class b4 danger
  class b1,b2,b3,t1,t2,t3,t4 neutral
  style b fill:none,stroke:#57606a
  style t fill:none,stroke:#57606a
```

- 빨간색 상자는 브라우저가 `HttpOnly` 속성이 없는 `session` 쿠키를 `document.cookie`에 포함하는 단계를 나타냅니다.
- "권한 매트릭스 테스트" 상자는 테스트 코드가 하는 일입니다. [`matrix.test.mjs` 28행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/tests/matrix.test.mjs#L28)의 `res.headers.get('set-cookie').split(';')[0]`은 로그인 응답의 `Set-Cookie` 헤더에서 첫 번째 `;` 앞의 `session=<토큰>`만 반환합니다. [32행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/tests/matrix.test.mjs#L32)의 `fetch(..., { headers: cookie ? { cookie } : {} })`는 28행이 반환한 `session=<토큰>`을 다음 요청의 `Cookie` 헤더에 넣습니다. 권한 매트릭스 테스트는 `document.cookie`를 읽지 않으므로, `HttpOnly` 설정 유무와 상관없이 결과가 같습니다.
- "브라우저" 상자는 브라우저가 하는 일입니다. 브라우저는 `HttpOnly` 속성이 없을 때만 `session` 쿠키를 `document.cookie`에 포함합니다.

## 4. 조치

### 4.1 조치 방안 비교

토큰을 저장하는 곳과 방식은 세 가지를 비교했습니다.

- **방안 1 (쿠키에 `HttpOnly` 속성)**: 쿠키 옵션에 `httpOnly: true`를 추가합니다. 브라우저는 `session` 쿠키를 요청에 포함합니다. 페이지의 스크립트는 `document.cookie`를 통해 `session` 쿠키를 읽을 수 없습니다.
- **방안 2 (`localStorage`에 저장)**: Next.js 서버가 토큰을 response body로 보내고, 페이지의 스크립트가 `localStorage.setItem`으로 저장한 뒤 요청마다 헤더에 넣어 보냅니다. 토큰을 쿠키가 아닌 곳에 저장하는 방식을 비교하려고 넣은 방안이고, 고르지 않을 방안입니다(CWE-922, 민감 정보의 안전하지 않은 저장).
- **방안 3 (린트 규칙으로 금지)**: oxlint의 `no-restricted-globals`(`localStorage`, `sessionStorage`)와 `no-restricted-properties`(`document.cookie`, `window.localStorage`)로, 브라우저에서 실행되는 코드가 토큰을 읽거나 저장하는 코드를 CI에서 거부합니다. 방안 1과 함께 적용합니다.

```mermaid
flowchart TB
  subgraph a["쿠키에 HttpOnly 없음 (결함 4)"]
    direction TB
    a1["페이지의 스크립트"] -- "토큰을 읽을 수 있음" --> a2["브라우저의 쿠키"]
    a2 -- "브라우저가 요청에 쿠키를 포함함" --> a3["Next.js 서버"]
  end
  subgraph b["쿠키에 HttpOnly 있음 (방안 1, 수정)"]
    direction TB
    b1["페이지의 스크립트"] -. "토큰을 읽을 수 없음" .-> b2["브라우저의 쿠키"]
    b2 -- "브라우저가 요청에 쿠키를 포함함" --> b3["Next.js 서버"]
  end
  subgraph c["localStorage (방안 2)"]
    direction TB
    c1["페이지의 스크립트"] -- "토큰을 읽을 수 있음" --> c2["브라우저의 localStorage"]
    c1 -- "스크립트가 토큰을 헤더에 넣어 보냄" --> c3["Next.js 서버"]
  end

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class a2,c2 danger
  class b2 safe
  class a1,a3,b1,b3,c1,c3 neutral
  style a fill:none,stroke:#57606a
  style b fill:none,stroke:#57606a
  style c fill:none,stroke:#57606a
  linkStyle 0,4 stroke:#A32D2D,stroke-width:3px
```

- 빨간색 상자는 토큰을 저장하는 곳 가운데 페이지의 스크립트가 토큰을 읽을 수 있는 곳을 나타냅니다. 빨간색 화살표는 페이지의 스크립트가 토큰을 읽는 것을 나타냅니다.
- 초록색 상자는 토큰을 저장하는 곳 가운데 페이지의 스크립트가 토큰을 읽을 수 없는 곳을 나타냅니다. 점선 화살표는 읽을 수 없다는 뜻입니다.
- 회색 상자는 페이지의 스크립트와 Next.js 서버를 나타냅니다.

#### 실제로 바꿔 본 결과

| 확인 | 결함 상태 | 방안 1 (쿠키에 `HttpOnly`) | 방안 2 (`localStorage`) | 방안 3 (린트 규칙) |
|---|---|---|---|---|
| 토큰을 저장하는 곳 | 브라우저의 쿠키 | 브라우저의 쿠키 | 브라우저의 `localStorage` | 방안 1과 같음 |
| 페이지의 스크립트가 토큰을 읽을 수 있는가 | 있음 (`document.cookie`) | 없음 | 있음 (`localStorage.getItem`) | 없음 |
| 브라우저가 요청에 토큰을 자동으로 포함하는가 | 포함함 (`Cookie` 헤더) | 포함함 (`Cookie` 헤더) | 포함하지 않음. 스크립트가 헤더에 넣어야 함 | 방안 1과 같음 |
| 재현 스크립트 판정 | 취약 | 양호 | 양호 (`session` 쿠키는 그대로 설정하므로) | 양호 |
| 결함이 있으면 실패하는 테스트 | 실패 | 통과 | 통과 (`session` 쿠키는 그대로 설정하므로) | 통과 |
| CI의 린트 단계 | 린트 없음 | 린트 없음 | 실패 (`app/login/page.tsx` 20행, `no-restricted-globals`) | 통과 |
| 바꾸는 양 | | 1행 | 파일 두 개, 추가 2줄과 삭제 1줄 | 의존성 1개(oxlint), 설정 파일 1개, CI 단계 1개 |

방안 2는 oxlint를 추가한 뒤에 커밋 하나([`db04f6b`](https://github.com/loquemedalagana/secure-enroll-demo/commit/db04f6b))로 적용해 측정했습니다. [`apps/web/app/api/login/route.ts` 49행](https://github.com/loquemedalagana/secure-enroll-demo/blob/db04f6b/apps/web/app/api/login/route.ts#L49)의 `NextResponse.json({ ok: true, role, token })`이 response body에 토큰을 넣고, [`apps/web/app/login/page.tsx` 20행](https://github.com/loquemedalagana/secure-enroll-demo/blob/db04f6b/apps/web/app/login/page.tsx#L20)의 `localStorage.setItem('token', data.token)`이 토큰을 `localStorage`에 저장합니다. `session` 쿠키는 그대로 설정하므로, 재현 스크립트 판정과 결함이 있으면 실패하는 테스트는 방안 1과 같습니다. CI에서는 린트 단계만 실패합니다. 방안 2의 코드는 커밋 [`66c5f1f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/66c5f1f)로 revert했고, `main`의 병합 커밋에는 남지 않습니다. CI 실행 기록은 5절에 있습니다.

**고른 것**: 방안 1과 방안 3을 함께 적용합니다.

**이유**: 결함의 원인은 쿠키 옵션에 `httpOnly: true`가 없는 것이고, 방안 1은 `httpOnly: true` 한 행을 추가합니다. 토큰을 읽을 수 있는 코드가 다시 들어오는 것은 린트로 거부합니다(방안 3).

**채택하지 않은 대안 (방안 2)**: 공격자가 삽입한 스크립트를 통해 토큰을 읽을 수 있다는 점은 결함 상태와 같습니다. 브라우저가 요청에 토큰을 자동으로 포함하지 않으므로 CSRF(결함 5)에는 영향을 받지 않지만, 토큰을 헤더에 넣는 코드를 브라우저에서 실행되는 코드에 두어야 합니다.

**감수하는 것**:

- `HttpOnly` 속성이 있으면 공격자가 삽입한 스크립트는 `document.cookie`를 통해 토큰을 읽을 수 없습니다. 그래서 공격자는 토큰을 외부로 보내 강사를 사칭할 수 없습니다.
- 공격자가 삽입한 스크립트는 수강생 명단 화면을 연 강사의 브라우저에서 이 서비스에 요청을 보낼 수 있습니다. 브라우저는 이 스크립트가 보낸 요청에도 `session` 쿠키를 포함합니다.
- `HttpOnly` 속성이 있으면 XSS가 일어나도 토큰의 기밀성은 유지됩니다. 하지만 `HttpOnly` 속성은 XSS 취약점 자체를 없애지는 않습니다. XSS 취약점은 결함 7을 고쳐야 없어집니다.
- 공격자가 삽입한 스크립트가 강사의 권한으로 요청을 보내 기밀성과 무결성을 침해할 수 있는지는 확인하지 않았습니다. [결함 7 보고서](defect-7.md) 2절에서는 태그 `v2-defect-7`의 코드로 띄운 Next.js 서버의 수강생 명단 화면에서 공격자가 삽입한 스크립트가 실행되는 것과, 개발자 도구의 Console에 `document.cookie`를 입력하면 빈 문자열이 나오는 것을 확인했습니다.

### 4.2 적용한 조치

방안 1을 커밋 하나([`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f))로 적용했습니다. 태그 `v2-fix-4`는 `829407f`를 가리킵니다. 고친 소스 파일은 하나이고, 변경은 한 행입니다.

```diff
   res.cookies.set(SESSION_COOKIE, token, {
+    httpOnly: true,
     sameSite: 'lax',
     secure: process.env.COOKIE_SECURE === 'true',
     path: '/',
     maxAge: 60 * 60,
   });
```

| 파일 | 바꾼 것 |
|---|---|
| [`apps/web/app/api/login/route.ts` 51행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/web/app/api/login/route.ts#L51) | 쿠키 옵션에 `httpOnly: true`를 추가했습니다. 브라우저는 `session` 쿠키를 `document.cookie`에 포함하지 않습니다 |

방안 3(oxlint)은 커밋 하나([`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3))로 적용했습니다. [`apps/web/.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json)에 규칙 두 개를 두었습니다. `no-restricted-globals`는 `localStorage`와 `sessionStorage`를, `no-restricted-properties`는 `document.cookie`, `window.localStorage`, `window.sessionStorage`를 오류로 보고합니다. [`.github/workflows/ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/.github/workflows/ci.yml)의 `web` job에는 `npm run lint` 단계를 `build` 단계 앞에 추가했습니다. lock 파일에 추가된 패키지는 20개(oxlint 1개, 플랫폼별 실행 파일 19개)이고, 설치 스크립트가 있는 패키지는 없습니다. CI 실행 기록은 5절에 있습니다.

## 5. 조치 뒤 재확인

태그 `v2-fix-4`의 코드로 Next.js 서버와 API를 로컬에서 띄우고, 2절에서 실행한 재현 스크립트를 다시 실행한 결과입니다.

```bash
node .github/scripts/defects/defect-4.mjs --expect blocked
```

```
결함 4: 로그인 응답의 Set-Cookie 헤더
대상: http://127.0.0.1:3000
- POST /api/login (student1)
    → 상태 200 · Set-Cookie의 속성: Path, Expires, Max-Age, HttpOnly, SameSite
- GET /auth/me (session 쿠키의 값을 Authorization 헤더에 넣어 API에 요청)
    → 상태 200
판정: 양호 (Set-Cookie에 HttpOnly 속성 있음)
```

브라우저에서 `student1`로 로그인한 뒤 Console에 `document.cookie`를 입력하면 빈 문자열이 나옵니다. Next.js 서버는 로그인한 뒤의 `/enrollments` 요청에 신청 화면으로 응답합니다. 브라우저가 요청에 `Cookie: session=<토큰>`을 포함하기 때문입니다. `HttpOnly` 속성이 있는 쿠키는 `document.cookie`에 포함되지 않으므로, 페이지의 스크립트는 토큰을 읽을 수 없습니다.

```
''
```

![수정 상태의 Console: document.cookie가 빈 문자열을 반환함](images/defect-4-document-cookie-fix.png)

![수정 상태의 Application 탭: session 쿠키의 HttpOnly 열에 체크 표시가 있음](images/defect-4-cookies-fix.png)

| 확인 | 결함 상태 (`v2-defect-4`) | 조치 뒤 (`v2-fix-4`) |
|---|---|---|
| 로그인 응답의 `Set-Cookie` 속성 | `Path`, `Expires`, `Max-Age`, `SameSite` | `Path`, `Expires`, `Max-Age`, `HttpOnly`, `SameSite` |
| Console의 `document.cookie` | `session=<토큰>` | `''` |
| Application 탭의 HttpOnly 열 | 빈칸 | ✓ |
| `session` 쿠키의 값을 `Authorization` 헤더에 넣은 `GET /auth/me` | 200 | 200 |
| 수정 태그의 웹 테스트 14건 | 1건 실패 ("쿠키 보안 속성: Next.js 서버는 로그인 응답의 Set-Cookie 헤더에 HttpOnly 속성을 포함함") | 모두 통과 |

### CI 실행 기록

[PR 16](https://github.com/loquemedalagana/secure-enroll-demo/pull/16)(브랜치 `v2/08c-defect4-report`)에서 GitHub Actions가 커밋마다 실행한 결과입니다. `ci` 워크플로는 브랜치의 코드를 검사하고, `defects` 워크플로는 결함 태그와 수정 태그의 코드로 재현 스크립트와 테스트를 실행합니다.

| 커밋 | `ci` 워크플로 | `defects` 워크플로 |
|---|---|---|
| [`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3) oxlint 추가 (방안 3) | 통과. `web` job의 `npm run lint` 단계가 통과하고, `build`와 `test` 단계가 통과했습니다 ([실행 46267173001](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46267173001)) | 통과. GitHub Actions가 `defect 4` job을 처음 실행했습니다. 결함 태그에서 "판정: 취약 (Set-Cookie에 HttpOnly 속성 없음)", 수정 태그에서 "판정: 양호 (Set-Cookie에 HttpOnly 속성 있음)"을 출력했습니다. 결함 태그의 코드에 수정 태그의 웹 테스트를 실행하면 14건 중 1건이 실패하고, 수정 태그의 코드에서는 14건이 모두 통과합니다 ([실행 46267172976](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46267172976)) |
| [`db04f6b`](https://github.com/loquemedalagana/secure-enroll-demo/commit/db04f6b) 방안 2 적용 | 실패. `npm run lint` 단계가 `app/login/page.tsx` 20행 5열의 `localStorage`를 `no-restricted-globals` 오류로 보고했습니다("Found 0 warnings and 1 error"). GitHub Actions는 `build`와 `test` 단계를 실행하지 않았습니다 ([실행 46268370395](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268370395)) | 통과. 태그의 코드로 실행하므로 결과가 `34781a3`과 같습니다 ([실행 46268367858](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268367858)) |
| [`66c5f1f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/66c5f1f) `db04f6b`를 revert | 통과. `npm run lint` 단계가 "Found 0 warnings and 0 errors"를 출력하고, `build`와 `test` 단계가 통과했습니다 ([실행 46268955095](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268955095)) | 통과 ([실행 46268954847](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268954847)) |

## 6. Burp Suite 진단 기록

작성 전.
