# 결함 5 진단 보고서: 신청 취소 CSRF (GET 요청으로 상태 변경)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-5` 로컬 환경 — Next.js(`http://127.0.0.1:3000`), API(`http://127.0.0.1:4000`) |
| 경로 | Next.js `GET /api/enrollments/:id/cancel` → API `DELETE /enrollments/:id` |
| 분류 | OWASP Top 10 2025 A01 Broken Access Control / CWE-352 (CSRF) |
| 위험도 | 중간 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | 시행 지점(PEP)인 Next.js Route Handler. API의 인증·인가(PE)는 정상 동작하지만, Next.js가 신청 취소를 GET으로 받아 외부 사이트 링크 클릭만으로 취소가 실행됨 |
| 상태 | 조치 완료 (`v2-fix-5`) |

## 1. 요약

```mermaid
sequenceDiagram
  autonumber
  participant P as 공격자 사이트 페이지
  participant B as student1 브라우저
  participant W as Next.js 서버
  participant A as API

  Note over B: 세미나 신청 서비스 로그인 상태<br/>session·refresh 쿠키 보유 (SameSite=Lax)
  P-->>B: student1이 링크 클릭<br/>…/api/enrollments/e1/cancel
  rect rgba(207, 34, 46, 0.25)
    B->>W: GET /api/enrollments/e1/cancel<br/>session·refresh 쿠키 자동 포함
  end
  W->>A: GET /auth/me<br/>Authorization: Bearer <access token>
  A-->>W: 200 student1의 id와 역할
  W->>A: DELETE /enrollments/e1<br/>Authorization: Bearer <access token>
  A-->>W: 204 (신청 e1 취소됨)
  W-->>B: 307 Location: /enrollments
```

Next.js 서버는 신청 취소를 `GET /api/enrollments/:id/cancel`로 받고([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8)), `session`·`refresh` 쿠키에 `SameSite=Lax`를 설정합니다([`apps/web/lib/session.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/session.ts#L29)). `SameSite=Lax` 쿠키는 일반 cross-site 요청에는 붙지 않지만, 주소창이 이동하는 GET 요청(top-level navigation)에는 포함됩니다. 로그인한 `student1`이 외부 사이트의 취소 링크를 클릭하면 브라우저가 쿠키를 함께 전송하고, Next.js 서버는 이를 받아 API에 `DELETE /enrollments/e1`을 전달합니다([`cancel/route.ts` 12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L12)). API 입장에서는 유효한 `student1` 토큰으로 온 본인 취소 요청이므로 정상 처리됩니다.

위험도를 **중간**으로 판단한 근거는 다음과 같습니다(로그인 상태에서 외부 링크를 클릭해야 성립하므로 높음 대신 중간으로 분류).

| 구분 | 근거 |
|---|---|
| 상향 요인 | 공격자는 `student1`의 access token을 읽지 않고도 신청 `e1`을 취소할 수 있음. API의 `enrollment:cancel` 정책([`apps/api/src/authz/policy.ts` 44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44))은 신청자와 관리자만 허용하므로 담당 강사(`instructor1`)는 직접 취소 불가 |
| 상향 요인 | 담당 강사는 API `GET /courses/c1/enrollments` 응답에서 강의 `c1`(웹 보안 입문)의 신청 id를 알 수 있음 |
| 상향 요인 | `session` 쿠키가 만료돼도 `refresh` 쿠키(유효기간 7일, [`apps/api/src/auth/refresh-token.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/refresh-token.ts#L6))만 있으면 미들웨어가 토큰을 자동 갱신한 뒤 취소 핸들러로 넘김([`apps/web/middleware.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/middleware.ts#L13)) |
| 상향 요인 | 취소 후 다른 학생이 신청해 정원이 차면 `student1`은 재신청 불가(정원 초과 시 409, [`apps/api/src/enrollments/enrollments.service.ts` 39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/enrollments/enrollments.service.ts#L39), 테스트 [`enrollments-write.test.mjs` 127행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/test/enrollments-write.test.mjs#L127)) |
| 하향 요인 | 영향 범위가 신청 취소 1건으로 제한됨. 응답은 `/enrollments` 리다이렉트뿐이며([`cancel/route.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L13)) 전화번호나 토큰 노출 없음 |
| 하향 요인 | 피해자가 로그인된 브라우저에서 외부 사이트 링크를 클릭해야 함 |

## 2. 재현 절차

결함 태그 `v2-defect-5`를 worktree로 꺼내 DB·API·Next.js를 띄웁니다(재현 스크립트는 `main` 기준).

```bash
git worktree add --detach ../defect5-check v2-defect-5
node .github/scripts/up.mjs ../defect5-check
```

### curl 확인

1. `student1` 로그인 후 쿠키 저장(`Set-Cookie` 두 개 모두 `SameSite=lax`):

```bash
curl -s -i -c cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"username":"student1","password":"student1-pass"}' \
  http://127.0.0.1:3000/api/login
```

```
HTTP/1.1 200 OK
content-type: application/json
set-cookie: session=<access token>; Path=/; Expires=<만료 시각>; Max-Age=870; HttpOnly; SameSite=lax
set-cookie: refresh=<refresh token>; Path=/; Expires=<만료 시각>; Max-Age=604800; HttpOnly; SameSite=lax

{"ok":true,"role":"student"}
```

2. 저장한 쿠키로 `GET /api/enrollments/e1/cancel` 호출 → `307 Temporary Redirect` (`location: http://localhost:3000/enrollments`):

```bash
curl -s -i -b cookies.txt http://127.0.0.1:3000/api/enrollments/e1/cancel
```

3. `GET /api/enrollments/e1` 조회 → `404 Not Found` (`{"error":"not found"}`, 신청 `e1` 삭제 확인):

```bash
curl -s -i -b cookies.txt http://127.0.0.1:3000/api/enrollments/e1
```

### 재현 스크립트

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

`session`+`refresh` 조합뿐 아니라 `refresh` 쿠키만 보낸 경우도 307로 취소됩니다. 스크립트는 쿠키·토큰·전화번호를 출력하지 않습니다.

### 브라우저 검증

`curl`과 스크립트는 쿠키를 수동 첨부하므로, 실제 브라우저의 `SameSite=Lax` 동작은 별도 공격자 페이지(`http://127.0.0.1:4812/`)에서 확인했습니다(`localhost`와 `127.0.0.1`은 브라우저에서 cross-site로 취급).

```bash
node .github/scripts/defects/defect-5-attacker.mjs e1
```

1. `http://localhost:3000/login`에서 `student1`로 로그인
2. 개발자 도구 Network 탭을 연 상태로 `http://127.0.0.1:4812/` 접속(페이지의 `<img>`가 `GET /api/enrollments/e1/cancel` 자동 요청)
3. 페이지의 "1. 링크" 클릭 → `http://localhost:3000/enrollments`로 이동

| 항목 | `<img>` 요청 | 링크 클릭 요청 |
|---|---|---|
| `Sec-Fetch-Site` | `cross-site` | `cross-site` |
| `Sec-Fetch-Dest` | `image` | `document` |
| `Cookie` 헤더 | 없음 | 포함 (`session`, `refresh`) |
| 응답 상태 코드 | 401 | 307 |
| 신청 `e1` | 유지 | **취소됨** |

2026-12-08 Chrome 158 시크릿 창에서 확인했습니다(쿠키 값은 검은색으로 가림).

![결함 상태의 Network 탭: <img>가 보낸 cancel 요청의 Request Headers에 Cookie 헤더가 없음](images/defect-5-image-request-defect.png)

![결함 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청의 Request Headers에 Cookie 헤더가 있음](images/defect-5-link-request-defect.png)

## 3. 원인

### 3.1 원인 코드

[`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8~13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8-L13)이 `GET` 핸들러로 API의 `DELETE`를 호출하며, `Origin`이나 `Content-Type`을 검사하지 않습니다.

```ts
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
  if (cancelled.status === 204) return NextResponse.redirect(new URL('/enrollments', req.url));
```

내 신청 내역 화면도 취소를 일반 링크로 렌더링합니다([`apps/web/app/enrollments/page.tsx` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/enrollments/page.tsx#L29)):

```tsx
            <a href={`/api/enrollments/${e.id}/cancel`}>취소</a>
```

### 3.2 입력 출처와 API 인가

| 값 | 출처 | 공격자 제어 여부 |
|---|---|---|
| HTTP 메서드 | 링크 클릭 시 브라우저가 GET 전송 | 가능 (외부 페이지에 링크 배치) |
| 신청 id | URL `params.id` | 가능 (강사 계정으로 `GET /courses/c1/enrollments`에서 조회 가능) |
| access token | `session` 쿠키([`apps/web/lib/auth.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/auth.ts#L13)) | 불가 (브라우저가 자동 첨부) |
| 요청자 | API `GET /auth/me`([`apps/web/lib/auth.ts` 15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/auth.ts#L15)) | 불가 (`student1`) |

API의 `DELETE /enrollments/:id` 인가 규칙([`apps/api/src/enrollments/enrollments.controller.ts` 45행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/enrollments/enrollments.controller.ts#L45), [`apps/api/src/authz/policy.ts` 44~48행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44-L48)) 자체에는 문제가 없습니다.

```ts
    case 'enrollment:cancel':
      // 취소는 신청자와 관리자만 한다. 담당 강사는 조회만 할 수 있다.
      if (user.role === 'admin') return true;
      if (!resource) return false;
      return user.role === 'student' && resource.ownerId === user.id;
```

### 3.3 신청(`POST`)과 취소(`GET`)의 방어 차이

같은 상태 변경 요청이지만 신청([`apps/web/app/api/enrollments/route.ts` 17~18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/route.ts#L17-L18), [`apps/web/lib/csrf.ts` 16~27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/csrf.ts#L16-L27))과 취소는 CSRF 방어 적용 여부가 다릅니다.

```mermaid
flowchart TB
  subgraph post["신청: POST /api/enrollments"]
    direction TB
    p1["Next.js 서버 수신"] --> p2{"Content-Type이<br/>application/json인가"}
    p2 -- "아니요" --> p3["415 응답"]
    p2 -- "예" --> p4{"Origin이 없거나<br/>Origin host == Host인가"}
    p4 -- "아니요" --> p5["403 응답"]
    p4 -- "예" --> p6["API에 신청 요청"]
  end
  subgraph get["취소: GET /api/enrollments/:id/cancel"]
    direction TB
    g1["Next.js 서버 수신"] --> g2["Content-Type·Origin 미확인"]
    g2 --> g3["API에 취소 요청"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class g2 danger
  class p1,p2,p3,p4,p5,p6,g1,g3 neutral
  style post fill:none,stroke:#57606a
  style get fill:none,stroke:#57606a
```

| CSRF 방어 | 신청 (`POST /api/enrollments`) | 취소 (`GET /api/enrollments/:id/cancel`) |
|---|---|---|
| `SameSite=Lax` | cross-site POST에 쿠키 미포함 | 링크 클릭 GET에 쿠키 포함 |
| `Content-Type` 검사 | `rejectByContentType` (미일치 시 415) | 없음 |
| `Origin` 검사 | `rejectByOrigin` (불일치 시 403) | 없음 |

링크 클릭으로 발생하는 GET 요청에는 `Origin` 헤더가 아예 붙지 않으며, `rejectByOrigin`은 `Origin`이 없으면 통과시킵니다([`apps/web/lib/csrf.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/csrf.ts#L6)). 따라서 GET 메서드를 유지한 채 `Origin` 검사만 추가해도 막을 수 없습니다.

### 3.4 회귀 테스트

[`apps/web/tests/cancel.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/commit/468de85)(커밋 `468de85`)를 추가했습니다. 실패 로그에 쿠키 값이 남지 않도록 assert 메시지에는 쿠키를 넣지 않습니다.

| 테스트 | 요청 | 확인 내용 |
|---|---|---|
| GET 취소 차단 | 쿠키 포함 `GET /api/enrollments/:id/cancel` | 404 또는 405 응답, 신청 유지(200) |
| 본인 DELETE 취소 | 쿠키 + `Origin: http://127.0.0.1:3196` `DELETE /api/enrollments/:id` | 204 응답, 신청 삭제(404) |
| 타 출처 DELETE 차단 | 쿠키 + `Origin: https://evil.example` `DELETE /api/enrollments/:id` | 403 응답, 신청 유지(200) |

`v2-defect-5`에서 실행하면 3건 모두 실패합니다(첫째는 307 반환으로 실패, 둘째·셋째는 `DELETE` 핸들러 부재로 405 반환).

```
✖ 신청 취소 CSRF 방어: Next.js 서버는 GET /api/enrollments/:id/cancel 요청만으로 신청을 취소하지 않음
    GET 취소 요청의 상태 코드가 307임
✖ 신청 취소: Next.js 서버는 본인의 DELETE /api/enrollments/:id 요청에 204로 응답하고 신청을 취소함
    405 !== 204
✖ 신청 취소 CSRF 방어: Next.js 서버는 Origin 헤더의 주소(https://evil.example)가 Host 헤더의 주소와 다른 곳에서 온 DELETE 요청에 403으로 응답하고 신청을 취소하지 않음
    405 !== 403
```

### 3.5 접근통제 구성 요소 관점

| 구성 요소 | 상태 | 근거 코드 |
|---|---|---|
| 주체 | 정상 (`session` 쿠키 → `Authorization` → `req.user`) | [`apps/web/lib/auth.ts` 13~15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/auth.ts#L13-L15), [`apps/api/src/auth/auth.guard.ts` 26~29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/auth.guard.ts#L26-L29) |
| 시행 (PEP) | API 정상 (401/403) | [`auth.guard.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/auth.guard.ts#L27), [`authz.guard.ts` 62행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/authz.guard.ts#L62) |
| 판단 (PE) | 정상 (`enrollment:cancel` 정책 일치) | [`apps/api/src/authz/policy.ts` 44~48행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44-L48) |
| 요청 출처 | **결함**: GET으로 상태 변경을 허용하고 요청 출처를 검증하지 않아 CSRF 성립 | [`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8~12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8-L12) |

주체·시행·판단이 모두 정상이어도, 쿠키가 자동으로 붙는 브라우저 환경에서 요청 출처를 검증하지 않으면 제로 트러스트 원칙에 어긋납니다.

## 4. 조치

### 4.1 조치 방안 비교

다섯 가지 방안과 두 가지 추가 대안을 검토했습니다.

1. **방안 1 (`DELETE` 전환)**: `GET /api/enrollments/:id/cancel`을 제거하고 `DELETE /api/enrollments/:id`로 변경
2. **방안 2 (`Origin` 검사)**: `DELETE` 핸들러에서 `rejectByOrigin(req)` 호출(방안 1과 병행)
3. **방안 3 (`Sec-Fetch-Site` 검사)**: `Sec-Fetch-Site: cross-site` 요청 거부
4. **방안 4 (`SameSite=Strict`)**: `session`·`refresh` 쿠키를 `SameSite=Strict`로 변경(GET 유지)
5. **방안 5 (CSRF 토큰)**: 로그인 시 API가 발급한 토큰을 `X-CSRF-Token` 헤더로 검증
   - **방식 A**: API `DELETE /enrollments/:id`가 직접 검증
   - **방식 B**: Next.js가 API `POST /auth/verify-csrf`로 검증 후 취소 전달(API `DELETE` 변경 없음)
- **미적용 대안**: HMAC 서명 double-submit cookie, `<form method="post">` 기반 POST 취소

```mermaid
flowchart TB
  subgraph a["결함 상태: GET /api/enrollments/:id/cancel"]
    direction TB
    a1["Next.js 서버 수신"] --> a2["Origin·CSRF 토큰 미확인"]
    a2 --> a3["API에 취소 요청"]
  end
  subgraph b["수정 상태: DELETE /api/enrollments/:id"]
    direction TB
    b1["Next.js 서버 수신"] --> b2{"Origin 없거나<br/>Origin host == Host인가"}
    b2 -- "아니요" --> b3["403 응답"]
    b2 -- "예" --> b4{"X-CSRF-Token이<br/>로그인 시 발급값과 같은가"}
    b4 -- "아니요" --> b5["403 응답"]
    b4 -- "예" --> b6["API에 취소 요청"]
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

#### 실측 비교

2026-11-30 로컬 측정 기준(브라우저 확인은 별도 표기):

| 항목 | 결함 상태 | 방안 1+2 | 방안 4 (`SameSite=Strict`) | 방안 5 (방식 B) | 방식 A |
|---|---|---|---|---|---|
| 커밋 | [`183b405`](https://github.com/loquemedalagana/secure-enroll-demo/commit/183b405) | [`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e) | [`2fd3b27`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2fd3b27) (측정 후 revert) | [`9749d9a`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9749d9a), [`bc0f5f5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bc0f5f5), [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15) | [`45d5dd0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/45d5dd0) (측정 후 revert) |
| 취소 메서드 | GET | DELETE | GET | DELETE | DELETE |
| 재현 스크립트 | 취약 | 양호 | 취약 | 양호 | 미실행 |
| 웹 테스트 | 27건 중 3건 실패 | 27건 통과 | 미실행 | 30건 통과 | 미실행 |
| API 테스트 | 변경 없음 | 변경 없음 | 변경 없음 | 166건 통과 | 166건 중 5건 실패 |
| 브라우저 링크 클릭 | 쿠키 포함·취소됨 | 5절 참조 | 쿠키 미포함·401 차단 | 5절 참조 | 미확인 |
| 변경 규모 | - | 4파일 (+37/-20) | 1파일 (1행) | 3커밋 (+287/-30) | 2파일 (+16/-3) |

- **방안 4 측정**([`2fd3b27`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2fd3b27) → [`a7d2d4e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a7d2d4e)에서 revert): [`apps/web/lib/session.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2fd3b27/apps/web/lib/session.ts#L29)을 `sameSite: 'strict'`로 바꾸자 브라우저 링크 클릭에서는 쿠키가 빠지며 401로 막혔습니다(2026-12-20 Chrome 158). 다만 쿠키를 직접 넣는 재현 스크립트에서는 여전히 취약 판정이 나왔고, GET 상태 변경 원인도 남습니다.

![방안 4를 적용한 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청의 Request Headers에 Cookie 헤더가 없고, 화면에 {"error":"unauthorized"}가 나옴](images/defect-5-link-request-strict.png)

- **방식 A 측정**([`45d5dd0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/45d5dd0) → [`9fd30f0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9fd30f0)에서 revert): API `DELETE /enrollments/:id`가 `X-CSRF-Token`을 요구하도록 바꾸자 API 테스트 166건 중 5건이 실패했습니다. 이 중 3건은 쿠키가 아니라 `Authorization` 헤더만 쓰는 직접 API 호출(CSRF 비대상)이었고, 나머지 2건(신청 생성)의 실패 원인은 별도 확인하지 않았습니다.

**채택**: **방안 1 + 방안 2(`v2-fix-5`) + 방안 5 방식 B(후속 커밋 3건)**.
방안 1이 근본 원인(GET 상태 변경)을 제거하고, 방안 2가 타 출처 `Origin`을 차단합니다. `rejectByOrigin`이 `Origin` 누락 요청을 허용하는 한계([`apps/web/lib/csrf.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/lib/csrf.ts#L6))는 방안 5의 `X-CSRF-Token` 필수 검증으로 보완합니다.

**채택하지 않은 대안**:
- **방안 3 (`Sec-Fetch-Site`)**: Node.js `fetch` 기반 테스트와 스크립트가 해당 헤더를 보내지 않아 미적용.
- **방안 4 (`SameSite=Strict`)**: GET 상태 변경 원인이 그대로 남음.
- **방식 A**: 쿠키를 쓰지 않는 `Authorization` 직접 호출까지 거부함. 방식 B는 쿠키를 다루는 Next.js에서만 검증함.
- **HMAC double-submit cookie**: 서명 키(`TOKEN_SECRET`)를 API에만 둔다는 설계 원칙([`docs/decisions.md`](../decisions.md#2-토큰은-api가-직접-발급하고-검증한다))에 어긋남.
- **POST + 폼**: 변경량은 최소지만 Next.js(POST)와 API(DELETE) 메서드가 불일치함. 참고로 방안 1·2·5 적용 상태에서 공격자 폼 POST를 브라우저로 확인했을 때(2026-12-25 Chrome 158) `Cookie` 없이 `Origin: http://127.0.0.1:4812`, `Sec-Fetch-Site: cross-site`로 전송되어 401로 차단됐습니다.

![수정 상태의 Network 탭: 공격자가 만든 페이지의 폼이 보낸 POST 요청의 Request Headers에 Cookie 헤더가 없고 Origin 헤더가 있음](images/defect-5-form-post-fix.png)

**트레이드오프(감수하는 점)**:
- `v2-fix-5` 태그 시점에는 `Origin` 없는 DELETE 요청을 막지 못하며, 방안 5 커밋([`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15))부터 차단됩니다.
- CSRF 토큰을 `HttpOnly` `csrf` 쿠키에 보관합니다. OWASP는 synchronizer token을 쿠키로 보내지 말라고 권고하지만, 여기서는 API가 `csrf` 쿠키가 아니라 `X-CSRF-Token` 헤더의 SHA-256 해시를 DB의 `csrfTokenHash`와 비교하므로 `document.cookie`로 읽히지 않습니다.
- CSRF 토큰은 로그인당 1개이며 refresh 토큰 교체 시 회전하지 않습니다.
- 미들웨어의 GET 요청 중 refresh 토큰 교체([`apps/web/middleware.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/middleware.ts#L13))는 이번 조치 범위에서 제외했습니다.

### 4.2 적용한 조치

커밋 [`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e)(태그 `v2-fix-5`)에서 방안 1과 2를 적용했습니다. 본문이 없는 DELETE 요청에는 `Content-Type`이 없으므로 `rejectByContentType`은 호출하지 않습니다.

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

| 파일 | 변경 내용 |
|---|---|
| `apps/web/app/api/enrollments/[id]/cancel/route.ts` | 삭제 (`GET .../cancel` 요청 시 404 응답) |
| [`apps/web/app/api/enrollments/[id]/route.ts` 28~42행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L28-L42) | `DELETE` 핸들러 추가 (`rejectByOrigin`을 `getSession`보다 먼저 호출) |
| [`apps/web/app/enrollments/cancel-button.tsx` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/app/enrollments/cancel-button.tsx#L6) | `fetch(..., { method: 'DELETE' })`를 호출하는 취소 버튼 추가 |
| [`apps/web/app/enrollments/page.tsx` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/app/enrollments/page.tsx#L29) | 취소 링크를 `<CancelButton id={e.id} />`로 교체 |

이어서 커밋 3건으로 방안 5(방식 B)를 적용했습니다.

| 커밋 | 변경 내용 |
|---|---|
| [`9749d9a`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9749d9a) | `POST /auth/login`에서 CSRF 토큰 발급, `refresh_tokens` 테이블에는 SHA-256 해시(`csrfTokenHash`)만 저장 |
| [`bc0f5f5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bc0f5f5) | API `POST /auth/verify-csrf` 추가(`userId`, `csrfTokenHash`, `revokedAt: null`, 미만료 조건 일치 시 204, 불일치 시 403, [`apps/api/src/auth/auth.service.ts` 119~125행](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc0f5f5/apps/api/src/auth/auth.service.ts#L119-L125)) |
| [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15) | Next.js가 `csrf` 쿠키 저장([`session.ts` 38~40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/lib/session.ts#L38-L40)) 후 화면에 전달([`page.tsx` 24행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/app/enrollments/page.tsx#L24)). 취소 버튼이 `x-csrf-token` 헤더 전송([`cancel-button.tsx` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/app/enrollments/cancel-button.tsx#L6)), `DELETE /api/enrollments/:id`·`POST /api/enrollments`에서 `rejectByCsrfToken` 호출([`csrf.ts` 33~41행](https://github.com/loquemedalagana/secure-enroll-demo/blob/b7c8e15/apps/web/lib/csrf.ts#L33-L41)) |

## 5. 조치 뒤 재확인

방안 1·2·5가 적용된 브랜치(`v2/09-web-enroll`, 2026-12-20 로컬)에서 재현 스크립트와 `curl`, 브라우저를 다시 검증했습니다.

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

### curl 재확인

| 요청 | 결함 상태 | 조치 뒤 |
|---|---|---|
| `POST /api/login` | 200 (`session`, `refresh` 쿠키 2개) | 200 (`session`, `refresh`, `csrf` 쿠키 3개, 모두 `HttpOnly; SameSite=lax`) |
| `GET /api/enrollments/e1/cancel` | 307 | 404 |
| `GET /api/enrollments/e1` | 404 | 200 |

`X-CSRF-Token` 없이 `DELETE /api/enrollments/e1`을 보낸 결과(호출 순서상 [`route.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L29)의 `rejectByOrigin` 후 [34행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L34)의 `rejectByCsrfToken` 실행):

| `Origin` 헤더 | 상태 코드 | 차단 함수 |
|---|---|---|
| 없음 | 403 | `rejectByCsrfToken` ([`apps/web/lib/csrf.ts` 35행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/lib/csrf.ts#L35)) |
| `https://evil.example` | 403 | `rejectByOrigin` ([`apps/web/lib/csrf.ts` 26행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/lib/csrf.ts#L26)) |
| `http://127.0.0.1:3000` | 403 | `rejectByCsrfToken` ([`apps/web/lib/csrf.ts` 35행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/lib/csrf.ts#L35)) |

세 요청 모두 신청 `e1`은 취소되지 않았습니다(`GET /api/enrollments/e1` 200 유지).

### 브라우저 재확인

2026-12-20 Chrome 158 시크릿 창에서 `student1` 로그인 후 공격자 페이지(`http://127.0.0.1:4812/`)와 정상 화면(`http://localhost:3000/enrollments`)을 비교했습니다.

| 항목 | 1. 공격자 링크 클릭 | 2. 공격자 `fetch()` DELETE | 3. 정상 "취소" 버튼 |
|---|---|---|---|
| 전송 요청 | `GET /api/enrollments/e1/cancel` | `OPTIONS /api/enrollments/e1` (preflight) | `DELETE /api/enrollments/e1` |
| `Sec-Fetch-Site` | `cross-site` | `cross-site` | `same-origin` |
| `Origin` | 없음 | `http://127.0.0.1:4812` | `http://localhost:3000` |
| `Cookie` | 포함 (`session`, `refresh`, `csrf`) | 없음 | 포함 (`session`, `refresh`, `csrf`) |
| `X-CSRF-Token` | 없음 | 없음 | 포함 |
| 응답 상태 코드 | 404 | 401 | 204 |
| 신청 `e1` | 유지 | 유지 | 취소됨 |

`fetch()` DELETE는 브라우저가 쿠키 없는 preflight `OPTIONS`를 먼저 보내고, 미들웨어가 `refresh` 쿠키 부재로 401을 반환해([`apps/web/middleware.ts` 11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/middleware.ts#L11), [35~37행](https://github.com/loquemedalagana/secure-enroll-demo/blob/905e661/apps/web/middleware.ts#L35-L37)) 실제 DELETE 요청 자체가 나가지 않았습니다(화면 출력 `TypeError: Failed to fetch`).

![수정 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청에 Cookie 헤더가 있고, 화면에 404가 나옴](images/defect-5-link-request-fix.png)

![수정 상태의 Network 탭: 브라우저가 보낸 OPTIONS 요청에 Next.js 서버가 401로 응답했고, 페이지에 "TypeError: Failed to fetch"가 나옴](images/defect-5-fetch-delete-fix.png)

![수정 상태의 Network 탭: "취소" 버튼을 눌러 보낸 DELETE 요청에 Origin 헤더와 X-Csrf-Token 헤더가 있음](images/defect-5-cancel-button-fix.png)

### 전후 비교 요약

| 확인 항목 | 결함 상태 (`v2-defect-5`) | 조치 뒤 |
|---|---|---|
| 재현 스크립트 | 취약 (GET 취소됨) | 양호 (GET 취소 안 됨) |
| 쿠키 포함 `GET /api/enrollments/e1/cancel` | 307 | 404 |
| 브라우저 링크 클릭 | 쿠키 포함·취소됨 | 쿠키 포함·404 차단 |
| 수정 태그 웹 테스트 27건 | 3건 실패 | 27건 통과 |
| 브랜치 `v2/09-web-enroll` 웹 테스트 37건 | 미실행 | 37건 통과 (2026-12-20 로컬) |

### CI 실행 기록

[PR 17](https://github.com/loquemedalagana/secure-enroll-demo/pull/17)(브랜치 `v2/09-web-enroll`, 커밋 [`905e661`](https://github.com/loquemedalagana/secure-enroll-demo/commit/905e661)) 기준입니다.

| 워크플로 | 결과 |
|---|---|
| `ci` | 통과 — `api`, `web`, `audit`(2건), `netpol`, `packet-capture` job 모두 통과 ([실행 50611981322](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/50611981322)) |
| `defects` | 통과 — `defect 5` job에서 결함 태그 `취약` / 수정 태그 `양호` 확인, 수정 태그 웹 테스트 27건 중 결함 태그 3건 실패 → 수정 태그 27건 통과 ([실행 50611981261](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/50611981261)) |
