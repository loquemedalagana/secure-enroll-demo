# 결함 7 진단 보고서: 수강생 명단 저장형 XSS (신청 메모를 sanitize 없이 출력)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-7` 로컬 환경 — Next.js(`http://127.0.0.1:3000`), API(`http://127.0.0.1:4000`) |
| 경로 | Next.js `GET /courses/:id/enrollments` (메모 저장: API `POST /enrollments` `memo` 필드) |
| 분류 | OWASP Top 10 2025 A05 Injection / CWE-79 (Stored XSS) |
| 위험도 | 중간 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | Next.js 수강생 명단 서버 컴포넌트. API의 인증·인가는 정상 동작하지만, `memo`를 HTML sanitization 없이 `dangerouslySetInnerHTML`로 출력해 강사·관리자 브라우저에서 스크립트가 실행됨 |
| 상태 | 조치 완료 (`v2-fix-7`) |

## 1. 요약

```mermaid
sequenceDiagram
  autonumber
  participant S as 공격자(student4)
  participant A as API
  participant D as DB
  participant W as Next.js 서버
  participant B as instructor2 브라우저

  S->>A: POST /enrollments<br/>memo에 스크립트 포함 HTML
  A->>D: 신청 및 memo 저장
  A-->>S: 201
  Note over B: instructor2 로그인 (강의 c4 담당 강사)
  B->>W: GET /courses/c4/enrollments (session 쿠키)
  W->>A: GET /courses/c4/enrollments (Bearer 토큰)
  A->>D: 강의 c4 수강생 명단 조회
  A-->>W: 200 수강생 명단 (memo 포함)
  rect rgba(207, 34, 46, 0.25)
    W-->>B: 200 HTML 응답<br/>memo를 sanitization 없이 포함
  end
  Note over B: 브라우저가 memo 내 스크립트 실행
```

API는 `POST /enrollments`의 `memo`가 500자 이하 문자열인지만 검사해([`create-enrollment.dto.ts` 17~19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L17-L19)) DB에 그대로 저장하고([`enrollments.service.ts` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/enrollments.service.ts#L40)), 수강생 명단 응답에 포함합니다([`courses.service.ts` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.service.ts#L33)). Next.js 수강생 명단 화면이 이를 `<td dangerouslySetInnerHTML={{ __html: e.memo }} />`로 출력하므로([`apps/web/app/courses/[id]/enrollments/page.tsx` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L33)), `student4`가 `<img src="x" onerror="…">`를 넣어 신청하면 담당 강사(`instructor2`)가 명단을 열 때 스크립트가 실행됩니다.

위험도를 **중간**으로 판단한 근거입니다(강사·관리자가 명단 화면을 열어야 실행되므로 높음 대신 중간으로 분류).

| 구분 | 근거 |
|---|---|
| 상향 요인 | 일반 학생 계정 1개만으로 공격 가능(`enrollment:create` 정책, [`policy.ts` 43~45행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L43-L45)) |
| 상향 요인 | DB에 저장되므로 별도 링크 유도 없이 명단을 조회할 때마다 실행됨 |
| 상향 요인 | 명단 조회 권한이 담당 강사·관리자(`roster:read`, [`policy.ts` 51~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L51-L55))여서 상위 권한 세션에서 스크립트 실행 |
| 하향 요인 | `session`·`refresh` 쿠키에 `httpOnly: true` 적용([`apps/web/lib/session.ts` 31행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/session.ts#L31)) → `document.cookie`로 토큰 탈취 불가 |
| 하향 요인 | 강사·관리자의 명단 조회가 선행되어야 실행됨 |
| 하향 요인 | `memo` 최대 길이 500자 제한([`create-enrollment.dto.ts` 19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L19)) |

## 2. 재현 절차

```bash
git worktree add --detach ../defect7-check v2-defect-7
node .github/scripts/up.mjs ../defect7-check
```

### curl 확인

1. `student4`로 로그인 후 `memo`에 서식(`<b>질문</b>`)과 `onerror` 스크립트를 함께 담아 강의 `c4` 신청 → `201 Created`:

```bash
cat > enroll.json <<'JSON'
{"courseId":"c4","phone":"010-0000-0004","memo":"<b>질문</b><img src=\"x\" onerror=\"this.after('스크립트가 실행됨')\">"}
JSON
TOKEN=$(curl -s -X POST -H 'content-type: application/json' \
  -d '{"username":"student4","password":"student4-pass"}' \
  http://127.0.0.1:4000/auth/login | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).token')
curl -s -i -X POST -H "authorization: Bearer $TOKEN" -H 'content-type: application/json' \
  -d @enroll.json http://127.0.0.1:4000/enrollments
```

2. 담당 강사 `instructor2`로 Next.js 로그인(`session`, `refresh`, `csrf` 모두 `HttpOnly; SameSite=lax`):

```bash
curl -s -i -c cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"username":"instructor2","password":"instructor2-pass"}' \
  http://127.0.0.1:3000/api/login
```

3. 수강생 명단 HTML 조회 → `onerror` 속성이 그대로 포함됨:

```bash
curl -s -b cookies.txt http://127.0.0.1:3000/courses/c4/enrollments \
  | grep -o '<td><b>질문</b><img[^>]*>[^<]*</td>'
```

```html
<td><b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"></td>
```

### 재현 스크립트

```bash
node .github/scripts/defects/defect-7.mjs
```

```
결함 7: 수강생 명단 화면이 신청 메모를 sanitize하지 않고 출력함 (저장형 XSS)
대상: http://127.0.0.1:3000
- POST /enrollments (student3, 강의 c4, 신청 메모 56자, API)
    → 상태 코드 201
- POST /api/login (instructor2, Next.js 서버)
    → session 쿠키를 받음
- GET /courses/c4/enrollments (instructor2의 session 쿠키, Next.js 서버)
    → 상태 코드 200 · <b>질문</b> 있음 · onerror 속성이 있는 <img> 있음
- DELETE /enrollments/<신청 id> (student3, API)
    → 정리
판정: 취약 (수강생 명단 화면의 HTML에 onerror 속성이 남음)
```

### 브라우저 검증

2026-12-25 Chrome 158 시크릿 창에서 `instructor2`로 `http://localhost:3000/courses/c4/enrollments`를 열자 굵은 글자 "질문", 깨진 이미지 아이콘 뒤에 `onerror` 스크립트가 삽입한 "스크립트가 실행됨" 문자열이 표시됐습니다(전화번호는 검은색으로 가림).

![결함 상태의 수강생 명단 화면: 메모가 출력된 칸의 <img> 뒤에 "스크립트가 실행됨"이 보임](images/defect-7-roster-defect.png)

같은 화면 Console에서 `document.cookie`를 실행하면 결함 4에서 적용한 `HttpOnly` 속성([결함 4 보고서 4.2절](defect-4.md#42-적용-내역)) 덕분에 빈 문자열(`''`)이 반환됩니다. `HttpOnly`가 쿠키 탈취는 막아주지만 스크립트 실행 자체는 막지 못합니다(Console의 404는 `<img src="x">` 로드 실패 기록).

![결함 상태의 Console: document.cookie가 빈 문자열을 반환함](images/defect-7-roster-defect-cookie.png)

## 3. 원인

### 3.1 원인 코드

[`apps/web/app/courses/[id]/enrollments/page.tsx` 27~35행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L27-L35):

```tsx
          {(roster.body ?? []).map((e) => (
            <tr key={e.id}>
              <td>{e.id}</td>
              <td>{e.userId}</td>
              <td>{e.phone}</td>
              {/* 메모 입력 칸(contenteditable)이 만드는 HTML의 서식(<b>, <div>)을 보여 주려고 HTML로 출력한다. */}
              <td dangerouslySetInnerHTML={{ __html: e.memo }} />
            </tr>
          ))}
```

신청 화면의 메모 입력 칸은 `contentEditable` `<div>`의 `innerHTML`을 전송하지만([`enroll-form.tsx` 17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/enrollments/new/enroll-form.tsx#L17), [44~50행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/enrollments/new/enroll-form.tsx#L44-L50)), API는 UI를 거치지 않은 직접 요청도 그대로 저장합니다.

### 3.2 데이터 흐름

| 단계 | 위치 | 검증·가공 여부 |
|---|---|---|
| 요청 수신 | `POST /api/enrollments`([`route.ts` 31행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/api/enrollments/route.ts#L31)) / API DTO([`create-enrollment.dto.ts` 17~19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L17-L19)) | `@IsString()`, `@MaxLength(500)`만 확인 |
| DB 저장 | `EnrollmentsService.create()`([`enrollments.service.ts` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/enrollments.service.ts#L40)) | 원본 그대로 저장 |
| 명단 조회 | `CoursesService.roster()`([`courses.service.ts` 9행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.service.ts#L9), [33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.service.ts#L33)) | `RosterView`에만 `memo` 포함(다른 응답 [`enrollments.service.ts` 10행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/enrollments.service.ts#L10)에는 없음) |
| 화면 출력 | `page.tsx` 33행 | sanitization 없이 HTML 삽입 |

API의 `roster:read` 인가([`courses.controller.ts` 20행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.controller.ts#L20), [`policy.ts` 51~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L51-L55))는 정상 동작합니다.

### 3.3 출력 인코딩과 `dangerouslySetInnerHTML` 차이

```mermaid
flowchart TB
  subgraph jsx["텍스트 출력 (29~31행)"]
    direction TB
    a1["API 응답 수신"] --> a2["React 출력 인코딩"]
    a2 --> a3["브라우저가 텍스트로 표시"]
  end
  subgraph raw["HTML 출력 (33행)"]
    direction TB
    b1["API 응답 수신"] --> b2["HTML sanitization 누락"]
    b2 --> b3["React 인코딩 생략"]
    b3 --> b4["브라우저가 HTML로 해석"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class b2 danger
  class a1,a2,a3,b1,b3,b4 neutral
  style jsx fill:none,stroke:#57606a
  style raw fill:none,stroke:#57606a
```

React 18.3.1 `renderToStaticMarkup()` 비교:

| 코드 | 생성된 HTML |
|---|---|
| `<td>{e.memo}</td>` | `<td>&lt;b&gt;질문&lt;/b&gt;&lt;img src=&quot;x&quot; onerror=&quot;this.after(&#x27;스크립트가 실행됨&#x27;)&quot;&gt;</td>` |
| `<td dangerouslySetInnerHTML={{ __html: e.memo }} />` | `<td><b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"></td>` |

텍스트 출력은 `<b>` 서식까지 깨뜨리므로, 서식을 유지하면서 XSS를 막으려면 허용 목록 기반 sanitization을 거친 HTML만 `__html`에 넘겨야 합니다([`v2-fix-7` `page.tsx` 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38)).

### 3.4 회귀 테스트

[`apps/web/tests/roster.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/commit/8fd8692)(커밋 `8fd8692`, 셋째 테스트는 [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba))를 추가했습니다. `v2-defect-7` 기존 웹 테스트 32건은 명단 화면의 접근 권한과 제목("수강생 명단")만 확인해([`matrix.test.mjs` 89행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/tests/matrix.test.mjs#L89)) 모두 통과했습니다.

테스트 입력 `memo`:

```html
<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"><script>alert(1)</script><a href="javascript:alert(1)">링크</a>
```

| 테스트 | 확인 내용 | 결함 태그 결과 |
|---|---|---|
| 1. `onerror` 속성 제거 | `/<img\b[^>]*\sonerror=/i` 미일치 | **실패** |
| 2. 허용 태그 `<b>` 유지 | `<b>질문</b>` 포함(가용성) | 통과 |
| 3. `<script>`·`javascript:` 제거 | `alert(1)` 및 `/javascript:/i` 미포함 | **실패** |

`v2-defect-7`에 수정 태그의 테스트를 복사해 실행한 결과(전화번호 포함 HTML 덤프는 생략):

```
✖ 저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 onerror 속성을 HTML sanitization으로 제거한 HTML을 응답으로 보냄
    The input was expected to not match the regular expression /<img\b[^>]*\sonerror=/i.
✔ HTML sanitization: Next.js 서버는 담당 강사의 요청이 있으면 허용 목록에 있는 <b> 태그를 수정 없이 포함한 HTML을 응답으로 보냄
✖ 저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 <script> 태그와 href가 javascript:인 <a> 태그를 HTML sanitization으로 제거한 HTML을 응답으로 보냄
    수강생 명단 화면의 HTML에 메모의 스크립트(alert(1))가 남음
```

### 3.5 접근통제 구성 요소 관점

| 구성 요소 | 상태 | 근거 코드 |
|---|---|---|
| 주체 | 정상 (`session` 쿠키 → `Authorization` → `req.user`) | [`apps/web/lib/auth.ts` 13~15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/auth.ts#L13-L15), [`apps/web/lib/api.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/api.ts#L27), [`auth.guard.ts` 26~29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/auth/auth.guard.ts#L26-L29) |
| 객체 | **결함**: 학생이 입력한 `memo`를 sanitize 없이 HTML로 출력해 저장형 XSS 발생 | [`apps/web/app/courses/[id]/enrollments/page.tsx` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L33) |
| 시행 (PEP) | 정상 (401/403) | [`auth.guard.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/auth/auth.guard.ts#L27), [`authz.guard.ts` 62행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/authz.guard.ts#L62) |
| 판단 (PE) | 정상 (`roster:read` 정책 일치) | [`policy.ts` 51~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L51-L55) |

결함 6이 DB 계층의 Injection이었다면, 결함 7은 브라우저 렌더링 계층의 Injection입니다. API에서 받은 데이터라도 출처가 사용자 입력인 만큼 출력 시점에 검증해야 합니다.

## 4. 조치

### 4.1 조치 방안 비교

1. **방안 1 (출력 인코딩)**: `<td>{e.memo}</td>`로 변경(의존성 추가 없음)
2. **방안 2 (HTML sanitization)**: `sanitize-html@2.18.2`로 허용 목록(`b`, `i`, `u`, `div`, `br`, 속성 없음)만 남긴 뒤 출력
3. **방안 3 (`react/no-danger` lint 규칙)**: oxlint 규칙을 추가해 다른 화면의 `dangerouslySetInnerHTML` 사용을 CI에서 차단(방안 2 행에만 예외 주석)

```mermaid
flowchart LR
  subgraph d["결함 상태"]
    direction TB
    d1["sanitization 없이 출력"] --> d2["HTML 해석"]
    d2 --> d3["서식 유지 / 스크립트 실행"]
  end
  subgraph p1["방안 1 (출력 인코딩)"]
    direction TB
    a1["React 인코딩"] --> a2["텍스트 표시"]
    a2 --> a3["서식 깨짐 / 스크립트 차단"]
  end
  subgraph p2["방안 2 (HTML sanitization)"]
    direction TB
    b1["허용 목록 sanitize"] --> b2["HTML 해석"]
    b2 --> b3["서식 유지 / 스크립트 차단"]
  end
  d ~~~ p1
  p1 ~~~ p2

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class d1 danger
  class a1,b1 safe
  class d2,d3,a2,a3,b2,b3 neutral
  style d fill:none,stroke:#57606a
  style p1 fill:none,stroke:#57606a
  style p2 fill:none,stroke:#57606a
```

#### 실측 비교

2026-12-25 로컬 측정 기준:

| 항목 | 결함 상태 | 방안 1 (출력 인코딩) | 방안 2 (sanitization) | 방안 2 + 방안 3 |
|---|---|---|---|---|
| 커밋 | [`783071d`](https://github.com/loquemedalagana/secure-enroll-demo/commit/783071d) | [`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0) (측정 후 revert) | [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba) | [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13) |
| `onerror` `<img>` | 있음 | 없음 | 없음 | 없음 |
| `<b>질문</b>` 서식 | 유지 | 깨짐 (`&lt;b&gt;`) | 유지 | 유지 |
| 재현 스크립트 | 취약 | 오류 종료 (`<b>질문</b>` 없음) | 양호 | 양호 |
| `roster.test.mjs` 3건 | 1·3번 실패 | 2·3번 실패 | 3건 통과 | 3건 통과 |
| 웹 테스트 | 32건 통과 | 37건 중 2건 실패 | 35건 통과 | 35건 통과 |
| lint | 통과 (규칙 없음) | 통과 | 통과 (규칙 없음) | 통과 |
| 변경량 | - | 1파일 (+1/-8) | 4파일 (+223/-10, lock 포함), 의존성 2개 | 2파일 (+37/-9) |

- **방안 1 측정**([`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0) → [`d0f9173`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d0f9173)에서 revert): `a13bd4d`(방안 2+3 적용, `bf6cc77`에서 취소 테스트 2건 추가돼 총 37건) 위에 적용했습니다. `<b>질문</b>`이 인코딩되면서 재현 스크립트가 오류로 종료됐고([`defect-7.mjs` 38~39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1cec4a0/.github/scripts/defects/defect-7.mjs#L38-L39)), `roster.test.mjs` 2번(`<b>` 누락)과 3번(`alert(1)` 문자열이 인코딩된 채 남아 [`roster.test.mjs` 71행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1cec4a0/apps/web/tests/roster.test.mjs#L71) 실패)이 실패했습니다.
- **방안 3 검증**: `388cb13`에서 `page.tsx`만 결함 버전으로 되돌리고 `npm run lint`를 돌리면 oxlint 1.95.0이 `error react(no-danger)`로 실패합니다.

**채택**: **방안 2(`v2-fix-7`) + 방안 3([`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13))**.
[OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)의 HTML Sanitization 권고에 따라 서식을 유지하면서 스크립트를 제거하고, `react/no-danger` 규칙으로 다른 화면의 무분별한 `dangerouslySetInnerHTML` 사용을 CI에서 차단합니다.

**채택하지 않은 대안**:
- **방안 1 (출력 인코딩)**: 서식이 불필요한 일반 텍스트 화면이라면 최선이지만, `contenteditable` 서식 요구사항을 깨뜨림.
- **입력값 검증(`<`, `>` 차단)**: `<b>질문</b>` 같은 정상 서식도 거부되고 기존 DB 데이터에 소급 적용 불가.
- **`<script>`만 제거하는 블랙리스트**: `<img>`의 `onerror` 속성을 막지 못함.
- **DOMPurify + jsdom**: Next.js 서버 컴포넌트(Node.js)에서 DOMPurify를 쓰려면 `jsdom`이 추가로 필요함([DOMPurify README](https://github.com/cure53/DOMPurify#running-dompurify-on-the-server)). 2026-12-25 실측 기준 `dompurify@3.5.0`+`jsdom@31.0.1`은 lock 패키지가 30개 늘어나는 반면 `sanitize-html@2.18.2`는 13개(본체 1 + 의존성 12, 타입 패키지 제외)로 더 가벼움.
- **Rich Text Editor 라이브러리(예: Quill)**: UI 에디터를 써도 API 직접 호출을 막을 수 없어 서버 측 sanitization은 여전히 필요함. 또한 Quill은 패치 없는 공개 권고가 존재해 `contenteditable`을 유지함(이전 직장에서 rich text editor 라이브러리를 써 본 경험이 있습니다).

| 권고 | 영향 범위 | 심각도 | patched 버전 | 비고 |
|---|---|---|---|---|
| [GHSA-4943-9vgg-gr5r](https://github.com/advisories/GHSA-4943-9vgg-gr5r) (CVE-2021-3163) | `quill` <= 1.3.7 | Moderate | 없음 | disputed |
| [GHSA-v3m3-f69x-jf25](https://github.com/advisories/GHSA-v3m3-f69x-jf25) (CVE-2025-15056) | `quill` 2.0.3 | Low | 없음 | HTML export XSS |

- **CSP(이번 PR 제외)**: 방어 심층화에는 유용하지만 HTML에 스크립트가 삽입되는 결함 자체는 남음.

**트레이드오프(감수하는 점)**:
- **의존성 취약점 관리 부담**: 실제로 `sanitize-html`의 간접 의존성인 `domutils@4.0.2`에서 High 권고 2건([GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr))이 공개되어 커밋 [`69362f4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/69362f4)의 `audit (web)` job이 실패했고([실행 51611249815](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51611249815)), [`1db453e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1db453e)에서 `domutils@4.1.2`로 올렸습니다.
- 허용 목록에 없는 태그(`<s>` 등)는 태그만 제거되고 텍스트는 남습니다. 서식이 늘어나면 `MEMO_ALLOWLIST` 갱신이 필요합니다.
- 예외 주석이 있는 행에서 `sanitizeHtml`을 실수로 지워도 lint는 통과하므로, 회귀 테스트와 재현 스크립트로 방어합니다.
- API는 `memo`를 원본 그대로 저장하므로, 향후 메모를 HTML로 출력하는 새 화면을 만들면 해당 화면에서도 반드시 sanitize해야 합니다.

### 4.2 적용한 조치

커밋 [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba)(태그 `v2-fix-7`)에서 [`apps/web/app/courses/[id]/enrollments/page.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx)를 수정하고(`+7/-2`), `sanitize-html@2.18.2`·`@types/sanitize-html@2.16.2`를 추가했습니다([`package.json` 17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/package.json#L17), [23행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/package.json#L23); lock 파일 +14패키지, `source-map-js` 1.2.2→1.3.0, 설치 스크립트 없음).

```diff
+import sanitizeHtml from 'sanitize-html';
 import { redirect } from 'next/navigation';

+// 신청 메모를 출력하기 전에 허용 목록(allowlist)으로 sanitize한다. 허용한 태그만 남기고, 모든 속성(onerror 등)과
+// 허용하지 않은 태그(script, a 등)를 제거한다. 허용 목록에 둔 태그는 메모 입력 칸이 만드는 서식이다.
+const MEMO_ALLOWLIST = { allowedTags: ['b', 'i', 'u', 'div', 'br'], allowedAttributes: {} };
+
 // 수강생 명단 화면. 강의 하나의 신청과 신청 메모를 보여 준다.

               <td>{e.phone}</td>
-              {/* 메모 입력 칸(contenteditable)이 만드는 HTML의 서식(<b>, <div>)을 보여 주려고 HTML로 출력한다. */}
-              <td dangerouslySetInnerHTML={{ __html: e.memo }} />
+              {/* 메모 입력 칸(contenteditable)이 만드는 HTML의 서식(<b>, <div>)을 보여 준다. 출력하기 전에 허용 목록으로 sanitize한다. */}
+              <td dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.memo, MEMO_ALLOWLIST) }} />
             </tr>
```

`sanitizeHtml(memo, MEMO_ALLOWLIST)` 변환 결과:

| 입력 `memo` | 반환값 |
|---|---|
| `<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')">` | `<b>질문</b>` |
| `<b>질문</b><img src="x" onerror="..."><script>alert(1)</script><a href="javascript:alert(1)">링크</a>` | `<b>질문</b>링크` |
| `<b onclick="alert(1)" style="color:red">굵게</b>` | `<b>굵게</b>` |
| `<div>첫 줄</div><div>둘째 줄<br></div>` | `<div>첫 줄</div><div>둘째 줄<br /></div>` |
| `1 < 2 & 3 > 2` | `1 &lt; 2 &amp; 3 &gt; 2` |

후속 커밋:

| 커밋 | 변경 내용 |
|---|---|
| [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13) | [`apps/web/.oxlintrc.json` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/.oxlintrc.json#L40)에 `"react/no-danger": "error"`, [42~44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/.oxlintrc.json#L42-L44)에 `plugins: ["react"]` 추가(oxlint 1.95.0은 `plugins`에 `react`가 있어야 규칙 작동, CI `web` job [`ci.yml` 74행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/.github/workflows/ci.yml#L74) 실행). [`page.tsx` 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38)에 `oxlint-disable-next-line react/no-danger` 주석 추가 |
| [`1db453e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1db453e) | 보안 권고 대응으로 lock 파일 `domutils` 4.0.2→4.1.2, `dom-serializer` 3.1.1→3.2.0 갱신(`entities@9.0.0` 추가, `package.json` 변경 없음) |

## 5. 조치 뒤 재확인

태그 `v2-fix-7`에서 재현 스크립트와 `curl`, 브라우저를 다시 검증했습니다(2026-12-25 로컬).

```bash
git worktree add --detach ../fix7-check v2-fix-7
node .github/scripts/up.mjs ../fix7-check
node .github/scripts/defects/defect-7.mjs --expect blocked
```

```
결함 7: 수강생 명단 화면이 신청 메모를 sanitize하지 않고 출력함 (저장형 XSS)
대상: http://127.0.0.1:3000
- POST /enrollments (student3, 강의 c4, 신청 메모 56자, API)
    → 상태 코드 201
- POST /api/login (instructor2, Next.js 서버)
    → session 쿠키를 받음
- GET /courses/c4/enrollments (instructor2의 session 쿠키, Next.js 서버)
    → 상태 코드 200 · <b>질문</b> 있음 · onerror 속성이 있는 <img> 없음
- DELETE /enrollments/<신청 id> (student3, API)
    → 정리
판정: 양호 (수강생 명단 화면의 HTML에 onerror 속성이 없음)
```

Next.js 응답의 `<td>`는 `<td><b>질문</b></td>`만 남고 `<img>`·`onerror`는 제거됩니다. API(`GET /courses/c4/enrollments`)는 설계대로 원본 `memo`를 그대로 반환하고, 렌더링 지점인 Next.js 서버 컴포넌트에서 sanitize합니다.

2026-12-25 Chrome 158 시크릿 창에서도 굵은 글자 "질문"만 정상 표시되고 스크립트는 실행되지 않았습니다(전화번호는 검은색으로 가림).

![수정 상태의 수강생 명단 화면: 메모가 출력된 칸에 굵은 글자 "질문"만 보임](images/defect-7-roster-fix.png)

| 확인 항목 | 결함 상태 (`v2-defect-7`) | 조치 뒤 (`v2-fix-7`) |
|---|---|---|
| 재현 스크립트 | 취약 (`onerror` 잔존) | 양호 (`onerror` 제거) |
| 수강생 명단 `<td>` | `<td><b>질문</b><img src="x" onerror="..."></td>` | `<td><b>질문</b></td>` |
| 브라우저 화면 | 굵은 "질문" + 깨진 이미지 + "스크립트가 실행됨" | 굵은 "질문"만 표시 |
| 수정 태그 웹 테스트 35건 | 2건 실패 (1·3번) | 35건 통과 |
| 브랜치 `v2/09-web-enroll` 웹 테스트 37건 | 미실행 | 37건 통과 |

### CI 실행 기록

[PR 17](https://github.com/loquemedalagana/secure-enroll-demo/pull/17)(브랜치 `v2/09-web-enroll`) 기준입니다. `concurrency.cancel-in-progress: true`([`ci.yml` 15~17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/d0f9173/.github/workflows/ci.yml#L15-L17), [`defects.yml` 21~23행](https://github.com/loquemedalagana/secure-enroll-demo/blob/d0f9173/.github/workflows/defects.yml#L21-L23))로 취소된 `1cec4a0` 실행은 재실행해 결과를 확보했습니다.

| 커밋 | `ci` 워크플로 | `defects` 워크플로 |
|---|---|---|
| [`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0) (방안 1 측정) | 실패 — `web` lint·build 통과, `npm test` 37건 중 2건 실패(`roster.test.mjs` 2·3번). 나머지 job 통과 ([실행 51724928255](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724928255)) | 통과 — 태그 기준 실행 ([실행 51724928140](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724928140)) |
| [`d0f9173`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d0f9173) (`1cec4a0` revert) | 통과 — `web` lint 0 errors, `npm test` 37건 통과 ([실행 51724962018](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724962018)) | 통과 — `defect 7` 결함 태그 `취약`(35건 중 2건 실패) → 수정 태그 `양호`(35건 통과) ([실행 51724961960](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724961960)) |

## 6. Burp Suite 진단 기록

2026-12-30 로컬에서 태그 `v2-defect-7`의 API(`http://127.0.0.1:4000`)와 Next.js 서버(`http://127.0.0.1:3000`), 태그 `v2-fix-7`의 Next.js 서버(`http://127.0.0.1:3001`)를 함께 실행했습니다. Next.js 서버 2개는 태그 `v2-defect-7`의 API를 함께 사용합니다.

Burp Suite Repeater에서 `student4`(`u4`)의 토큰으로 `memo`에 서식과 `onerror` 스크립트를 넣은 `POST /enrollments` 요청을 보내면 API는 `201`로 응답합니다(토큰은 `eyJ` 뒤를, 전화번호는 전체를 검은색으로 가림). Repeater에서 한글이 깨진 채 전송되어 2절의 메모에서 `질문`을 `Question`으로 바꿨고, 스크립트는 실행 여부가 대화상자로 보이도록 `alert('stored XSS')`로 바꿨습니다.

![Burp Suite Repeater: memo에 <b>Question</b>과 onerror 속성이 있는 <img>를 넣은 POST /enrollments 요청에 API가 201로 응답함](images/defect-7-burp-memo-post.png)

조치는 API가 아니라 메모를 출력하는 Next.js 서버 컴포넌트에 적용했으므로([4.2절](#42-적용한-조치)), 저장 요청은 결함 상태와 조치 뒤에 따로 보내지 않았습니다. DB에 저장된 `memo`는 하나이고, Next.js 서버가 응답하는 HTML만 다릅니다.

Burp Suite의 브라우저에서 강의 `c4` 담당 강사 `instructor2`(`i2`)로 로그인해 결함 상태의 수강생 명단 화면(`http://127.0.0.1:3000/courses/c4/enrollments`)을 열면, `student4`가 저장한 메모가 `instructor2`의 브라우저에서 실행되어 `alert` 대화상자가 표시됩니다.

![결함 상태의 수강생 명단 화면: "stored XSS" 대화상자가 표시됨](images/defect-7-burp-alert-defect.png)

조치 뒤의 수강생 명단 화면(`http://127.0.0.1:3001/courses/c4/enrollments`)에는 위 요청으로 만든 신청(`a966a2ea-…`)의 메모가 굵은 글자 "Question"으로만 표시되고 대화상자는 표시되지 않습니다.

![수정 상태의 수강생 명단 화면: 메모가 출력된 칸에 굵은 글자 "Question"만 보임](images/defect-7-burp-roster-fix.png)
