# 결함 7 진단 보고서: 수강생 명단 화면의 저장형 XSS (Next.js 서버가 신청 메모를 HTML sanitization 없이 출력함)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-7`의 코드로 로컬에서 띄운 Next.js 서버(`http://127.0.0.1:3000`)와 API(`http://127.0.0.1:4000`) |
| 경로 | Next.js 서버의 수강생 명단 화면 `GET /courses/:id/enrollments`. 신청 메모는 API의 `POST /enrollments` 요청의 `memo` 필드로 저장됩니다 |
| 분류 | OWASP Top 10 2025 A05 Injection / CWE-79 (Cross-site Scripting, 크로스 사이트 스크립팅) |
| 위험도 | 중간 |
| 해당 구성 요소 | Next.js 서버의 수강생 명단 화면(서버 컴포넌트). 인증과 인가는 API에 있고 정상으로 동작합니다. Next.js 서버가 신청 메모를 HTML sanitization 없이 `dangerouslySetInnerHTML`로 출력하는 것이 결함입니다. 이 결함 때문에, 공격자가 신청 메모에 삽입한 스크립트가 수강생 명단 화면을 조회한 강사나 관리자의 브라우저에서 실행됩니다. 이 취약점이 저장형 XSS(stored XSS)입니다 |
| 상태 | 조치 완료 (`v2-fix-7`) |

## 1. 요약

```mermaid
sequenceDiagram
  autonumber
  participant S as 공격자(student4)
  participant A as API
  participant D as DB
  participant W as Next.js 서버
  participant B as instructor2의 브라우저

  S->>A: POST /enrollments<br/>memo 필드에 스크립트를 삽입한 HTML
  A->>D: 신청과 memo를 저장함
  A-->>S: 201
  Note over B: instructor2가 Next.js 서버에 로그인함<br/>instructor2는 강의 c4의 담당 강사임
  B->>W: GET /courses/c4/enrollments<br/>session 쿠키를 포함함
  W->>A: GET /courses/c4/enrollments<br/>Authorization: Bearer <access token>
  A->>D: 강의 c4의 신청을 조회함
  A-->>W: 200 수강생 명단 (memo 포함)
  rect rgba(207, 34, 46, 0.25)
    W-->>B: 200 수강생 명단 화면의 HTML<br/>memo를 HTML sanitization 없이 포함함
  end
  Note over B: 브라우저가 memo에 있는 스크립트를 실행함
```

- 빨간색 상자는 Next.js 서버가 신청 메모를 HTML sanitization 없이 포함해 보내는 응답을 나타냅니다.

학생은 신청할 때 메모를 함께 보낼 수 있습니다. API는 `POST /enrollments` 요청의 `memo` 필드가 문자열이고 500자 이하인지만 확인합니다([`apps/api/src/enrollments/create-enrollment.dto.ts` 17\~19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L17-L19)). API는 `memo` 필드의 값을 수정 없이 DB에 저장하고([`apps/api/src/enrollments/enrollments.service.ts` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/enrollments.service.ts#L40)), 수강생 명단의 응답에 `memo`를 포함합니다([`apps/api/src/courses/courses.service.ts` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.service.ts#L33)).

Next.js 서버의 수강생 명단 화면은 API에서 받은 `memo`를 `<td dangerouslySetInnerHTML={{ __html: e.memo }} />`로 출력합니다([`apps/web/app/courses/[id]/enrollments/page.tsx` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L33)). React는 `dangerouslySetInnerHTML` 속성으로 받은 문자열에 출력 인코딩(output encoding, React 문서의 말로는 escape)을 적용하지 않고 HTML로 출력합니다. 그래서 공격자인 student4가 `memo` 필드에 `<img src="x" onerror="…">`를 넣어 강의 `c4`를 신청하면, 강의 `c4`의 담당 강사인 instructor2가 받는 수강생 명단 화면의 HTML에 `onerror` 속성이 그대로 포함됩니다. instructor2의 브라우저는 이 HTML을 읽으면서 `onerror` 속성에 적힌 스크립트를 실행합니다.

API의 인증 Guard와 인가 Guard는 정상으로 동작합니다. student4는 신청할 권한이 있는 학생이고, instructor2는 강의 `c4`의 수강생 명단을 조회할 권한이 있는 담당 강사입니다. 공격자가 삽입한 스크립트는 instructor2가 로그인한 브라우저에서, 세미나 신청 서비스의 페이지 안에서 실행됩니다.

위험도를 중간으로 본 근거입니다.

| | 근거 |
|---|---|
| 높이는 쪽 | 공격자에게 필요한 것은 학생 계정 하나입니다. API의 `enrollment:create` 규칙([`apps/api/src/authz/policy.ts` 43\~45행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L43-L45))은 역할이 `student`인 사용자의 신청을 허용합니다 |
| 높이는 쪽 | 신청 메모는 DB에 저장됩니다. 강사나 관리자가 수강생 명단 화면을 조회할 때마다 공격자가 삽입한 스크립트가 실행됩니다. 강사나 관리자는 공격자가 만든 사이트의 링크를 누르지 않아도 됩니다 |
| 높이는 쪽 | 수강생 명단 화면을 조회할 수 있는 사용자는 그 강의의 담당 강사와 관리자입니다([`apps/api/src/authz/policy.ts` 51\~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L51-L55)의 `roster:read` 규칙). 공격자가 삽입한 스크립트는 학생보다 권한이 높은 사용자의 브라우저에서 실행됩니다 |
| 낮추는 쪽 | Next.js 서버는 `session` 쿠키와 `refresh` 쿠키를 `httpOnly: true`로 설정합니다([`apps/web/lib/session.ts` 31행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/session.ts#L31)). 공격자가 삽입한 스크립트는 `document.cookie`를 통해 access token과 refresh token을 읽을 수 없습니다 |
| 낮추는 쪽 | 강사나 관리자가 수강생 명단 화면을 조회해야 스크립트가 실행됩니다 |
| 낮추는 쪽 | 신청 메모는 500자 이하입니다([`apps/api/src/enrollments/create-enrollment.dto.ts` 19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L19)의 `@MaxLength(500)`) |

위험도를 높음이 아니라 중간으로 둔 이유는, 강사나 관리자가 수강생 명단 화면을 조회해야 공격자가 삽입한 스크립트가 실행되기 때문입니다.

## 2. 재현 절차

준비 (결함 태그 `v2-defect-7`의 코드를 `../defect7-check` 폴더에 꺼내고, 그 코드로 DB, API, Next.js 서버를 함께 띄웁니다. 재현 스크립트는 `main`에 있으므로 명령은 `main`에서 실행합니다):

```bash
git worktree add --detach ../defect7-check v2-defect-7
node .github/scripts/up.mjs ../defect7-check
```

요청 1 (`student4`로 API에 로그인하고, `memo` 필드에 `onerror` 속성이 있는 `<img>` 태그를 넣어 강의 `c4`를 신청):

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

API는 201로 응답합니다. `memo` 필드의 `<b>질문</b>`은 메모 입력 칸에서 굵게 쓴 글자가 만드는 HTML이고, `<img src="x" onerror="…">`가 공격자가 삽입한 스크립트입니다. `onerror` 속성의 스크립트는 `<img>` 태그의 뒤에 "스크립트가 실행됨"이라는 글자를 추가합니다. 아래 출력에서 신청 id와 전화번호는 가렸습니다.

```
HTTP/1.1 201 Created
Cache-Control: no-store
Content-Type: application/json; charset=utf-8

{"id":"<신청 id>","userId":"u4","courseId":"c4","phone":"<전화번호>"}
```

요청 2 (강의 `c4`의 담당 강사인 `instructor2`로 Next.js 서버에 로그인하고, 응답의 쿠키를 `cookies.txt` 파일에 저장):

```bash
curl -s -i -c cookies.txt -X POST -H 'content-type: application/json' \
  -d '{"username":"instructor2","password":"instructor2-pass"}' \
  http://127.0.0.1:3000/api/login
```

Next.js 서버는 200으로 응답합니다. 응답의 `Set-Cookie` 헤더 세 개에 `HttpOnly` 속성이 있습니다. 아래 출력에서 쿠키의 값과 만료 시각은 가렸습니다.

```
HTTP/1.1 200 OK
content-type: application/json
set-cookie: session=<access token>; Path=/; Expires=<만료 시각>; Max-Age=870; HttpOnly; SameSite=lax
set-cookie: refresh=<refresh token>; Path=/; Expires=<만료 시각>; Max-Age=604800; HttpOnly; SameSite=lax
set-cookie: csrf=<CSRF token>; Path=/; Expires=<만료 시각>; Max-Age=604800; HttpOnly; SameSite=lax

{"ok":true,"role":"instructor"}
```

요청 3 (`cookies.txt`에 저장한 쿠키를 넣어 Next.js 서버에 `GET /courses/c4/enrollments` 요청을 보내고, 응답의 HTML에서 메모가 출력된 `<td>`를 찾음):

```bash
curl -s -b cookies.txt http://127.0.0.1:3000/courses/c4/enrollments \
  | grep -o '<td><b>질문</b><img[^>]*>[^<]*</td>'
```

Next.js 서버가 응답한 수강생 명단 화면의 HTML에 `onerror` 속성이 요청 1에서 보낸 그대로 있습니다.

```
<td><b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"></td>
```

재현 스크립트 (`main`의 스크립트를 결함 상태의 Next.js 서버와 API에 실행):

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

재현 스크립트는 student3이 API에서 같은 메모로 강의 `c4`를 신청한 뒤에 확인을 시작합니다. 출력에서 읽을 수 있는 것은 다음과 같습니다.

- student3이 `memo` 필드에 56자인 HTML을 넣어 API에 `POST /enrollments` 요청을 보내면 API는 201로 응답합니다.
- 재현 스크립트가 instructor2의 `session` 쿠키를 넣어 Next.js 서버에 `GET /courses/c4/enrollments` 요청을 보내면 Next.js 서버는 200으로 응답합니다. 응답의 HTML에 `<b>질문</b>`과, `onerror` 속성이 있는 `<img>` 태그가 있습니다.
- 재현 스크립트는 확인이 끝나면 student3의 신청을 API에서 취소합니다.

재현 스크립트는 쿠키와 access token의 값, 전화번호를 출력하지 않습니다. 재현 스크립트는 응답의 HTML만 읽으므로, 브라우저가 `onerror` 속성의 스크립트를 실행하는지는 확인하지 않습니다.

브라우저에서 확인:

요청 3과 재현 스크립트는 응답의 HTML에 `onerror` 속성이 있는지만 확인합니다. 브라우저가 이 HTML을 읽고 스크립트를 실행하는지는 브라우저에서 확인합니다. 요청 1을 실행한 뒤에 아래 순서로 확인합니다.

1. 브라우저에서 `http://localhost:3000/login`을 열고 `instructor2`로 로그인합니다.
2. 같은 브라우저에서 `http://localhost:3000/courses/c4/enrollments`를 엽니다.

수강생 명단 화면에서 메모가 출력된 칸에 굵은 글자 "질문"과 불러오지 못한 이미지가 보이고, 그 뒤에 "스크립트가 실행됨"이라는 글자가 보입니다. 이 글자는 요청 1의 `memo` 필드에 없고, `onerror` 속성의 스크립트가 실행되어 화면에 추가한 것입니다. 화면은 2026-12-25에 로컬 브라우저(Chrome 158)의 시크릿 창에서 확인했습니다. 수정 상태의 결과는 5절에 있습니다. 아래 캡처에서 전화번호는 모자이크로 가렸습니다.

![결함 상태의 수강생 명단 화면: 메모가 출력된 칸의 <img> 뒤에 "스크립트가 실행됨"이 보임](images/defect-7-roster-defect.png)

## 3. 원인

### 3.1 원인 코드

Next.js 서버의 수강생 명단 화면은 API에서 받은 `memo`를 `dangerouslySetInnerHTML` 속성으로 출력합니다([`apps/web/app/courses/[id]/enrollments/page.tsx` 27\~35행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L27-L35)).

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

33행은 `e.memo`를 `__html`에 그대로 넣습니다. 수강생 명단 화면이 14행에서 API의 응답을 받은 뒤부터 33행까지, `e.memo`를 sanitize하거나 인코딩하는 코드는 없습니다. 32행의 주석에는 `dangerouslySetInnerHTML` 속성을 쓴 이유가 적혀 있습니다. 신청하는 화면의 메모 입력 칸이 만드는 서식(`<b>`, `<div>`)을 수강생 명단 화면에 보여 주기 위해서입니다.

메모 입력 칸은 `contentEditable` 속성이 있는 `<div>`입니다([`apps/web/app/enrollments/new/enroll-form.tsx` 44\~50행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/enrollments/new/enroll-form.tsx#L44-L50)). 신청하는 화면은 이 `<div>`의 `innerHTML`을 `memo` 필드로 보냅니다([`apps/web/app/enrollments/new/enroll-form.tsx` 17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/enrollments/new/enroll-form.tsx#L17)의 `const memo = memoRef.current?.textContent ? memoRef.current.innerHTML : undefined;`). 수강생 명단 화면의 32행 주석은 `e.memo`를 메모 입력 칸이 만드는 HTML이라고 적습니다. 그런데 API는 메모 입력 칸을 거치지 않은 요청도 받습니다. 2절의 요청 1에서 student4는 API에 `POST /enrollments` 요청을 직접 보냈습니다.

### 3.2 값이 어디에서 오는가

| 값 | 어디에서 오는가 | 공격자가 정할 수 있는가 |
|---|---|---|
| `memo` 필드 | 학생이 보낸 `POST /enrollments` 요청의 request body. 신청하는 화면에서 보낸 요청이면 Next.js 서버의 `POST /api/enrollments`가 `memo: body?.memo`를 API에 전달합니다([`apps/web/app/api/enrollments/route.ts` 31행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/api/enrollments/route.ts#L31)) | 정할 수 있습니다. 공격자는 학생 계정으로 `memo` 필드에 원하는 문자열을 넣습니다. API는 `@IsString()`과 `@MaxLength(500)`만 확인합니다([`apps/api/src/enrollments/create-enrollment.dto.ts` 17\~19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L17-L19)) |
| DB의 `memo` 컬럼 | API. `EnrollmentsService.create()`가 `data: { userId, courseId, phone, memo }`로 저장합니다([`apps/api/src/enrollments/enrollments.service.ts` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/enrollments.service.ts#L40)) | 정할 수 있습니다. API는 `memo` 필드의 값을 수정 없이 저장합니다 |
| 수강생 명단 응답의 `memo` | API. `roster()`가 `select`에 `memo: true`를 넣어 DB에서 조회합니다([`apps/api/src/courses/courses.service.ts` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.service.ts#L33)) | 정할 수 있습니다. DB에 저장된 값이 수정 없이 응답에 포함됩니다 |
| 수강생 명단 화면을 조회하는 사용자 | API. API는 access token으로 사용자를 정합니다. `getSession()`은 [`apps/web/lib/auth.ts` 15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/auth.ts#L15)에서 API에 `GET /auth/me` 요청을 보냅니다 | 정할 수 없습니다. 조회할 수 있는 사용자는 강의의 담당 강사와 관리자입니다 |

공격자는 `memo` 필드의 값을 정합니다. 그 값은 API, DB, API의 응답을 거쳐 수강생 명단 화면의 33행까지 수정 없이 전달됩니다. 이 흐름에는 `memo`에 들어 있는 태그와 속성을 확인하는 코드가 없습니다.

`memo`가 포함되는 API의 응답은 수강생 명단 하나입니다([`apps/api/src/courses/courses.service.ts` 9행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.service.ts#L9)의 `RosterView`). 신청 생성, 내 신청 목록, 신청 한 건, 전체 신청 목록의 응답에는 `memo`가 없습니다([`apps/api/src/enrollments/enrollments.service.ts` 10행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/enrollments.service.ts#L10)의 `VIEW`). Next.js 서버에서 `memo`를 브라우저에 출력하는 코드는 수강생 명단 화면의 33행 하나입니다.

API의 판단에는 결함이 없습니다. 수강생 명단 핸들러에는 `@Authorize('roster:read', { resource: 'course' })`가 붙어 있고([`apps/api/src/courses/courses.controller.ts` 20행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/courses/courses.controller.ts#L20)), `can()`은 관리자와 강의의 담당 강사만 허용합니다([`apps/api/src/authz/policy.ts` 51\~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L51-L55)).

```ts
    case 'roster:read':
      // 명단에는 그 강의 수강생 전원의 전화번호가 들어 있다. 그래서 학생의 요청은 허용하지 않는다.
      if (user.role === 'admin') return true;
      if (!resource) return false;
      return user.role === 'instructor' && resource.instructorId === user.id;
```

### 3.3 출력 인코딩과 `dangerouslySetInnerHTML`의 차이

수강생 명단 화면은 값을 두 가지 방법으로 출력합니다. 29\~31행은 신청 id, 사용자 id, 전화번호를 텍스트로 출력합니다(`{e.id}`, `{e.userId}`, `{e.phone}`). 33행은 `memo`를 `dangerouslySetInnerHTML` 속성을 써서 HTML로 출력합니다.

```mermaid
flowchart TB
  subgraph jsx["텍스트로 출력 (29~31행)"]
    direction TB
    a1["Next.js 서버가<br/>API에서 값을 받음"] --> a2["React가 값을<br/>인코딩함"]
    a2 --> a3["브라우저가 값을<br/>글자로 보여 줌"]
  end
  subgraph raw["HTML로 출력 (33행)"]
    direction TB
    b1["Next.js 서버가<br/>API에서 값을 받음"] --> b2["Next.js 서버가 값을<br/>HTML sanitization 없이 출력함"]
    b2 --> b3["React가 값을<br/>인코딩하지 않음"]
    b3 --> b4["브라우저가 값을<br/>HTML로 읽음"]
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class b2 danger
  class a1,a2,a3,b1,b3,b4 neutral
  style jsx fill:none,stroke:#57606a
  style raw fill:none,stroke:#57606a
```

- 빨간색 상자는 결함 7 때문에 생기는 단계를 나타냅니다.

2절의 요청 1에서 보낸 `memo`를 두 가지 방법으로 출력한 HTML입니다.

| 출력하는 코드 | React가 만든 HTML |
|---|---|
| `<td>{e.memo}</td>` | `<td>&lt;b&gt;질문&lt;/b&gt;&lt;img src=&quot;x&quot; onerror=&quot;this.after(&#x27;스크립트가 실행됨&#x27;)&quot;&gt;</td>` |
| `<td dangerouslySetInnerHTML={{ __html: e.memo }} />` | `<td><b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"></td>` |

표의 HTML은 결함 태그의 `apps/web`에 설치된 React 18.3.1의 `renderToStaticMarkup()`으로 두 코드를 실행한 결과입니다. 둘째 항목의 HTML은 2절의 요청 3에서 Next.js 서버가 응답한 HTML과 같습니다.

텍스트로 출력하면 `<`가 `&lt;`로 바뀌어서 `<img>` 태그와 `onerror` 속성이 생기지 않습니다. 다만 `<b>`도 `&lt;b&gt;`로 바뀌어서, 메모 입력 칸에서 굵게 쓴 글자가 수강생 명단 화면에 굵게 보이지 않습니다. 서식을 보여 주려면 `memo`를 HTML로 출력해야 합니다.

원인은 `dangerouslySetInnerHTML` 속성을 쓴 것이 아니라, sanitize하지 않은 `e.memo`를 `__html`에 넣은 것입니다. 수정 태그의 코드도 `dangerouslySetInnerHTML` 속성을 쓰고, `__html`에는 `sanitizeHtml(e.memo, MEMO_ALLOWLIST)`를 넣습니다([`apps/web/app/courses/[id]/enrollments/page.tsx` 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38)).

### 3.4 결함이 있으면 실패하는 테스트

`apps/web/tests/roster.test.mjs`를 추가했습니다([`8fd8692`](https://github.com/loquemedalagana/secure-enroll-demo/commit/8fd8692), 셋째 테스트는 수정 커밋 [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba)). 테스트는 student3으로 API에서 `memo` 필드에 아래 HTML을 넣어 강의 `c4`를 신청한 뒤에, instructor2로 Next.js 서버에 로그인해 수강생 명단 화면의 HTML을 받습니다. 셋째 테스트는 허용 목록(allow-list, 화이트리스트)에 없는 태그가 수강생 명단 화면의 HTML에 남지 않는지를 확인합니다.

```html
<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"><script>alert(1)</script><a href="javascript:alert(1)">링크</a>
```

| 테스트 | 보내는 요청 | 개발 관점: 무엇을 확인하나 | 보안 관점: 무엇을 지키나 |
|---|---|---|---|
| 저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 onerror 속성을 HTML sanitization으로 제거한 HTML을 응답으로 보냄 | instructor2의 쿠키를 넣은 `GET /courses/c4/enrollments` | 응답의 HTML이 `/<img\b[^>]*\sonerror=/i`에 일치하지 않는지 | 수강생 명단 화면의 무결성. 공격자가 삽입한 `onerror` 속성이 강사의 브라우저에 전달되지 않는가 |
| HTML sanitization: Next.js 서버는 담당 강사의 요청이 있으면 허용 목록에 있는 \<b\> 태그를 수정 없이 포함한 HTML을 응답으로 보냄 | instructor2의 쿠키를 넣은 `GET /courses/c4/enrollments` | 응답의 HTML에 `<b>질문</b>`이 있는지 | 가용성. 결함을 고친 뒤에도 메모의 굵은 글자가 수강생 명단 화면에 보이는가 |
| 저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 \<script\> 태그와 href가 javascript:인 \<a\> 태그를 HTML sanitization으로 제거한 HTML을 응답으로 보냄 | instructor2의 쿠키를 넣은 `GET /courses/c4/enrollments` | 응답의 HTML에 `alert(1)`이 없고, HTML이 `/javascript:/i`에 일치하지 않는지 | 수강생 명단 화면의 무결성. 허용 목록에 없는 `<script>` 태그와 `javascript:` 주소가 강사의 브라우저에 전달되지 않는가 |

수정 태그의 `apps/web/tests/roster.test.mjs`와 `helpers.mjs`를 결함 태그(`v2-defect-7`) 코드의 `apps/web/tests-at-fix` 폴더에 복사하고 `node --test tests-at-fix/roster.test.mjs`를 실행하면 3건 중 2건이 실패합니다.

```
✖ 저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 onerror 속성을 HTML sanitization으로 제거한 HTML을 응답으로 보냄
    The input was expected to not match the regular expression /<img\b[^>]*\sonerror=/i.
✔ HTML sanitization: Next.js 서버는 담당 강사의 요청이 있으면 허용 목록에 있는 <b> 태그를 수정 없이 포함한 HTML을 응답으로 보냄
✖ 저장형 XSS 방어: Next.js 서버는 담당 강사의 요청이 있으면 학생이 memo 필드에 삽입한 <script> 태그와 href가 javascript:인 <a> 태그를 HTML sanitization으로 제거한 HTML을 응답으로 보냄
    수강생 명단 화면의 HTML에 메모의 스크립트(alert(1))가 남음
```

첫째 테스트와 셋째 테스트는 결함 7이 있어서 실패합니다. 결함 태그의 수강생 명단 화면은 `memo`의 `<img>` 태그, `<script>` 태그, `<a>` 태그를 그대로 출력합니다. 둘째 테스트는 통과합니다. 결함 태그의 수강생 명단 화면도 `<b>질문</b>`을 그대로 출력하기 때문입니다. 첫째 테스트의 오류 메시지 뒤에는 Node가 출력한 수강생 명단 화면의 HTML이 이어집니다. 그 HTML에는 전화번호가 있어서 위 출력에 옮기지 않았습니다.

결함 태그(`v2-defect-7`)의 코드에서 기존 웹 테스트 32건은 모두 통과합니다. 결함 7이 있는 코드에서 실패하는 테스트가 없었다는 뜻입니다. 기존 테스트 가운데 수강생 명단 화면에 요청을 보내는 테스트는 하나입니다. 이 테스트는 Next.js 서버가 로그인하지 않은 사용자, 학생, 강의를 담당하지 않는 강사의 요청을 거부하는지와, 담당 강사가 받은 화면에 "수강생 명단"이라는 글자가 있는지를 확인합니다([`apps/web/tests/matrix.test.mjs` 89행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/tests/matrix.test.mjs#L89)). 신청 메모가 수강생 명단 화면에 어떤 HTML로 출력되는지는 확인하지 않습니다.

### 3.5 보안 관점: 접근통제 구성 요소로 본 결함

| 구성 요소 | 이 결함에서 | 코드에서 확인하는 곳 |
|---|---|---|
| 주체 | 정상으로 동작합니다. Next.js 서버는 `session` 쿠키의 access token을 `Authorization` 헤더에 넣어 API에 보내고, 인증 Guard가 access token을 검증하고 `req.user = user`를 실행합니다 | [`apps/web/lib/auth.ts` 13\~15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/auth.ts#L13-L15), [`apps/web/lib/api.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/lib/api.ts#L27), [`apps/api/src/auth/auth.guard.ts` 26\~29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/auth/auth.guard.ts#L26-L29) |
| 객체 | 강의 `c4`의 수강생 명단(신청 id, 사용자 id, 전화번호, 신청 메모). 신청 메모는 신청자인 학생이 쓴 값입니다. **Next.js 서버가 신청 메모를 HTML sanitization 없이 `dangerouslySetInnerHTML` 속성으로 출력합니다. 이 부분이 결함이고, 그 결과 공격자가 삽입한 스크립트가 수강생 명단 화면을 조회한 강사나 관리자의 브라우저에서 실행되는 취약점(저장형 XSS)이 생깁니다** | [`apps/web/app/courses/[id]/enrollments/page.tsx` 33행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L33) |
| 시행 (PEP) | 정상으로 동작합니다. API는 access token이 없는 요청에 401로, `can()`이 `false`를 반환한 요청에 403으로 응답합니다 | [`apps/api/src/auth/auth.guard.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/auth/auth.guard.ts#L27), [`apps/api/src/authz/authz.guard.ts` 62행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/authz.guard.ts#L62) |
| 판단 (PE) | 정상으로 동작합니다. `can()`은 `roster:read`를 `user.role === 'admin'`이거나 `user.role === 'instructor' && resource.instructorId === user.id`인 요청에 허용합니다 | [`apps/api/src/authz/policy.ts` 51\~55행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/authz/policy.ts#L51-L55) |

결함 6에서는 API가 검색어를 SQL 문자열에 이어 붙였고, DB가 검색어의 일부를 SQL로 실행했습니다. 결함 7에서는 Next.js 서버가 신청 메모를 HTML에 그대로 포함하고, 브라우저가 신청 메모를 HTML로 읽습니다. 결함 7에서는 주체, 시행, 판단이 모두 정상으로 동작합니다. 판단은 instructor2가 강의 `c4`의 수강생 명단을 조회해도 되는지를 정합니다. 수강생 명단에 들어 있는 신청 메모를 누가 썼는지는 주체, 시행, 판단의 입력에 없습니다.

제로 트러스트의 원칙으로 보면, 결함 상태의 Next.js 서버는 주체를 요청마다 검증하지만, API에서 받은 신청 메모는 메모 입력 칸이 만든 HTML이라고 확인하지 않고 신뢰합니다.
