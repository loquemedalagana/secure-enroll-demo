# 결함 4 진단 보고서: 로그인 응답 쿠키의 `HttpOnly` 누락

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-4` 로컬 Next.js 서버(`http://127.0.0.1:3000`) 및 API(`http://127.0.0.1:4000`) |
| 경로 | Next.js 서버 `POST /api/login` (`Set-Cookie` 헤더) |
| 분류 | OWASP Top 10 2025 A02 Security Misconfiguration / CWE-1004 (민감 쿠키에 `HttpOnly` 없음) |
| 위험도 | 중간 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | 브라우저 쿠키 저장소. API의 PEP·PE는 정상이나, `session` 쿠키에 `httpOnly: true`가 없어 스크립트가 `document.cookie`로 토큰을 읽을 수 있음 |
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
  Note over B: 페이지 스크립트가 document.cookie로 토큰 읽기 가능
```

Next.js 서버가 로그인 응답에서 `session` 쿠키를 설정할 때 `httpOnly: true`를 지정하지 않았습니다. `session` 쿠키에는 API가 발급한 토큰이 그대로 들어 있으므로, XSS와 결합되면(XSS를 통한 HTTP 세션 하이재킹) 공격자가 토큰을 탈취해 Next.js 서버를 거치지 않고 API를 직접 호출할 수 있습니다.

| 위험도 근거 | 내용 |
|---|---|
| 높이는 쪽 | 모든 역할(관리자 포함)에 동일 쿠키 옵션 적용([`route.ts` 50~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/app/api/login/route.ts#L50-L55)). 토큰 조기 폐기 불가, API는 호출자가 웹 서버인지 구분하지 않음 |
| 낮추는 쪽 | 단독으로는 악용 불가(선행 XSS 필요, 결함 7은 별도 브랜치). 토큰 만료 1시간([`token.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/api/src/auth/token.ts#L6)) |

선행 XSS가 필요해 위험도를 중간으로 두었습니다(결함 7이 공존하는 환경이라면 높음).

## 2. 재현 절차

```bash
git checkout v2-defect-4
node .github/scripts/up.mjs
```

1) 로그인 응답의 `Set-Cookie` 확인:

```bash
curl -s -i -X POST -H 'content-type: application/json' \
  -d '{"username":"student1","password":"student1-pass"}' \
  http://127.0.0.1:3000/api/login
```

```http
HTTP/1.1 200 OK
content-type: application/json
set-cookie: session=<토큰>; Path=/; Expires=<만료 시각>; Max-Age=3600; SameSite=lax

{"ok":true,"role":"student"}
```

2) `session` 쿠키 값으로 API 직접 호출:

```bash
curl -s -H 'authorization: Bearer <session 쿠키 값>' http://127.0.0.1:4000/auth/me
# {"id":"u1","role":"student"}
```

3) 재현 스크립트(`main` 기준):

```bash
node .github/scripts/defects/defect-4.mjs
```

```text
결함 4: 로그인 응답의 Set-Cookie 헤더
대상: http://127.0.0.1:3000
- POST /api/login (student1)
    → 상태 200 · Set-Cookie의 속성: Path, Expires, Max-Age, SameSite
- GET /auth/me (session 쿠키의 값을 Authorization 헤더에 넣어 API에 요청)
    → 상태 200
판정: 취약 (Set-Cookie에 HttpOnly 속성 없음)
```

4) 브라우저 확인 (Chrome, 2026-11-29): 로그인 후 DevTools Console에서 `document.cookie`가 `session=<토큰>`을 반환하고, Application 탭의 HttpOnly 열이 비어 있습니다(토큰 값은 검은색으로 가림).

![결함 상태 Console: document.cookie에 토큰 노출](images/defect-4-document-cookie-defect.png)

![결함 상태 Application 탭: HttpOnly 미설정](images/defect-4-cookies-defect.png)

## 3. 원인

### 3.1 원인 코드

[`apps/web/app/api/login/route.ts` 50~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/app/api/login/route.ts#L50-L55)에 `httpOnly: true`가 누락되었습니다. `sameSite: 'lax'`는 cross-site 요청 시 쿠키 전송 여부만 제어하며, `document.cookie` 접근 차단은 `httpOnly`만 담당합니다.

```ts
  res.cookies.set(SESSION_COOKIE, token, {
    sameSite: 'lax',
    secure: process.env.COOKIE_SECURE === 'true',
    path: '/',
    maxAge: 60 * 60,
  });
```

서버에 세션 저장소를 두지 않고 API가 요청마다 토큰의 서명·만료를 검증하므로([`decisions.md`](../decisions.md) 2번, [`auth.guard.ts` 25~28행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/api/src/auth/auth.guard.ts#L25-L28)), 탈취된 쿠키 값만으로 해당 계정을 사칭할 수 있습니다.

### 3.2 XSS(결함 4+7)와 CSRF(결함 5)의 차이

```mermaid
flowchart TB
  subgraph xss["XSS를 통한 토큰 탈취 (결함 7 + 결함 4)"]
    direction TB
    x1["공격자가 신청 메모에 스크립트 삽입"] --> x2["강사가 명단 화면을 열면 브라우저에서 실행"]
    x2 --> x3["document.cookie로 토큰 탈취"]
    x3 --> x4["공격자가 토큰으로 강사 사칭"]
  end
  subgraph csrf["CSRF (결함 5)"]
    direction TB
    c1["공격자가 외부 사이트에 링크 배치"] --> c2["로그인한 학생이 링크 클릭"]
    c2 --> c3["브라우저가 session 쿠키 자동 포함"]
    c3 --> c4["학생 권한으로 신청 취소 (토큰 미열람)"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class x3 danger
  class x1,x2,x4,c1,c2,c3,c4 neutral
  style xss fill:none,stroke:#57606a
  style csrf fill:none,stroke:#57606a
```

`HttpOnly`는 XSS에서 토큰을 읽는 단계만 막을 뿐 CSRF에는 영향이 없습니다. CSRF는 `SameSite`와 HTTP 메서드(`POST`/`DELETE` 제한, [결함 5 보고서](defect-5.md))로 방어합니다.

### 3.3 회귀 테스트

`v2-defect-4`에서는 기존 웹 테스트 13건이 모두 통과했습니다. [`matrix.test.mjs` 28·32행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/tests/matrix.test.mjs#L28)이 `Set-Cookie` 헤더에서 `session=<토큰>`만 잘라 다음 요청에 넘기기 때문에 `HttpOnly` 유무와 무관하게 통과했기 때문입니다.

커밋 [`a0fceb5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a0fceb5)에서 `apps/web/tests/login.test.mjs`에 `Set-Cookie` 속성 이름에 `HttpOnly`가 포함되는지 확인하는 테스트를 추가했습니다(실패 출력에 토큰이 남지 않도록 속성 이름만 검사).

## 4. 조치

### 4.1 조치 방안 비교

| 기준 | 결함 상태 | 방안 1: `httpOnly: true` (채택) | 방안 2: `localStorage` | 방안 3: oxlint 금지 규칙 (병행 채택) |
|---|---|---|---|---|
| 저장 위치 | 쿠키 | 쿠키 | `localStorage` | 방안 1과 동일 |
| 스크립트 토큰 읽기 | 가능 (`document.cookie`) | **불가** | 가능 (`localStorage.getItem`) | **불가** |
| 요청 시 자동 전송 | 자동 (`Cookie`) | 자동 (`Cookie`) | 스크립트가 헤더에 수동 삽입 | 방안 1과 동일 |
| 재현 스크립트 / 회귀 테스트 | 취약 / 실패 | 양호 / 통과 | 양호 / 통과 (`session` 쿠키 유지 시) | 양호 / 통과 |
| CI lint | 없음 | 없음 | **실패** (`no-restricted-globals`) | 통과 |

- **채택(방안 1 + 방안 3)**: `httpOnly: true` 한 줄로 결함을 고치고, oxlint(`no-restricted-globals`, `no-restricted-properties`)로 클라이언트 코드에서 `document.cookie`·`localStorage`·`sessionStorage` 사용이 다시 들어오는 것을 CI에서 차단합니다.
- **방안 2 검증**: oxlint 도입 후 커밋 [`db04f6b`](https://github.com/loquemedalagana/secure-enroll-demo/commit/db04f6b)으로 `localStorage.setItem` 코드를 잠시 넣어 CI lint 단계가 실제로 실패하는 것을 확인한 뒤 [`66c5f1f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/66c5f1f)로 revert했습니다.
- **한계**: `HttpOnly`는 XSS 시 토큰 탈취만 막을 뿐, 피해자 브라우저에서 쿠키가 실린 요청을 대신 보내는 것 자체나 XSS 취약점을 없애지는 못합니다(XSS 자체는 [결함 7](defect-7.md)에서 수정).

### 4.2 적용 내역

- **방안 1 ([`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f), `v2-fix-4`)**: [`apps/web/app/api/login/route.ts` 51행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/web/app/api/login/route.ts#L51)에 `httpOnly: true` 추가.

```diff
   res.cookies.set(SESSION_COOKIE, token, {
+    httpOnly: true,
     sameSite: 'lax',
     secure: process.env.COOKIE_SECURE === 'true',
     path: '/',
     maxAge: 60 * 60,
   });
```

- **방안 3 ([`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3))**: [`apps/web/.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json)에 `localStorage`, `sessionStorage`, `document.cookie` 금지 규칙을 추가하고 `ci.yml`의 `web` job에 `npm run lint` 단계를 넣었습니다(lock 파일 추가 패키지 20개, 설치 스크립트 0개).

## 5. 조치 뒤 재확인

```bash
node .github/scripts/defects/defect-4.mjs --expect blocked
```

```text
결함 4: 로그인 응답의 Set-Cookie 헤더
대상: http://127.0.0.1:3000
- POST /api/login (student1)
    → 상태 200 · Set-Cookie의 속성: Path, Expires, Max-Age, HttpOnly, SameSite
- GET /auth/me (session 쿠키의 값을 Authorization 헤더에 넣어 API에 요청)
    → 상태 200
판정: 양호 (Set-Cookie에 HttpOnly 속성 있음)
```

수정 후 브라우저 DevTools Console에서 `document.cookie`는 빈 문자열(`''`)을 반환하고, Application 탭의 HttpOnly 열에 체크 표시가 나타납니다.

![수정 상태 Console: document.cookie 빈 문자열](images/defect-4-document-cookie-fix.png)

![수정 상태 Application 탭: HttpOnly 설정 완료](images/defect-4-cookies-fix.png)

| 확인 항목 | 결함 상태 (`v2-defect-4`) | 조치 후 (`v2-fix-4`) |
|---|---|---|
| `Set-Cookie` 속성 | `Path`, `Expires`, `Max-Age`, `SameSite` | `HttpOnly` 추가 |
| `document.cookie` | `session=<토큰>` | `''` |
| DevTools HttpOnly 열 | 빈칸 | ✓ |
| 웹 테스트 14건 | 1건 실패 (`HttpOnly` 속성 테스트) | 14건 전체 통과 |

### CI 실행 기록 ([PR 16](https://github.com/loquemedalagana/secure-enroll-demo/pull/16))

| 커밋 | `ci` 워크플로 | `defects` 워크플로 |
|---|---|---|
| [`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3) oxlint 추가 | 통과 ([46267173001](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46267173001)) | 통과 — `defect 4` 취약/양호·회귀 확인 ([46267172976](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46267172976)) |
| [`db04f6b`](https://github.com/loquemedalagana/secure-enroll-demo/commit/db04f6b) `localStorage` 테스트 | 실패 — `no-restricted-globals` 1건 ([46268370395](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268370395)) | 통과 ([46268367858](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268367858)) |
| [`66c5f1f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/66c5f1f) revert | 통과 ([46268955095](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268955095)) | 통과 ([46268954847](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/46268954847)) |
