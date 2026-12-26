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

같은 화면에서 개발자 도구의 Console에 `document.cookie`를 입력하면 빈 문자열이 나옵니다. 요청 2의 응답에서 `session`, `refresh`, `csrf` 쿠키에 `HttpOnly` 속성이 있기 때문입니다. `HttpOnly` 속성이 있는 쿠키는 `document.cookie`에 포함되지 않습니다. 그래서 공격자가 삽입한 스크립트는 `document.cookie`로 access token을 읽을 수 없습니다. `session` 쿠키의 `HttpOnly` 속성은 결함 4의 조치입니다([결함 4 보고서 4.2절](defect-4.md#42-적용한-조치)).

```
''
```

![결함 상태의 Console: document.cookie가 빈 문자열을 반환함](images/defect-7-roster-defect-cookie.png)

화면은 2026-12-25에 로컬 브라우저(Chrome 158)의 시크릿 창에서 확인했습니다. `HttpOnly` 속성은 공격자가 삽입한 스크립트의 실행을 막지 않습니다. 위 캡처의 화면에도 "스크립트가 실행됨"이 보입니다. Console의 404 오류는 브라우저가 `<img src="x">`의 이미지를 불러오지 못한 기록입니다. 위 캡처에서 전화번호는 모자이크로 가렸습니다.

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

## 4. 조치

### 4.1 조치 방안 비교

수강생 명단 화면이 신청 메모를 출력하는 방법은 세 가지를 비교했습니다.

- **방안 1 (출력 인코딩)**: 수강생 명단 화면이 메모를 `<td>{e.memo}</td>`로 출력합니다. React가 메모의 `<`를 `&lt;`로 인코딩합니다. 의존성은 추가하지 않습니다.
- **방안 2 (HTML sanitization)**: 수강생 명단 화면이 메모를 허용 목록으로 sanitize한 뒤에 `dangerouslySetInnerHTML` 속성으로 출력합니다. 허용 목록은 `allowedTags: ['b', 'i', 'u', 'div', 'br']`, `allowedAttributes: {}`입니다. `sanitize-html` 2.18.2를 의존성으로 추가합니다.
- **방안 3 (`react/no-danger` lint 규칙)**: oxlint의 `react/no-danger` 규칙을 추가합니다. `dangerouslySetInnerHTML` 속성을 쓴 코드가 있으면 CI의 lint 단계가 실패합니다. 방안 2의 코드 한 행에는 예외 주석을 둡니다. 방안 2와 함께 적용합니다.

```mermaid
flowchart LR
  subgraph d["결함 상태"]
    direction TB
    d1["Next.js 서버가 메모를<br/>HTML sanitization 없이<br/>출력함"] --> d2["브라우저가 메모를<br/>HTML로 읽음"]
    d2 --> d3["굵은 글자가 보임<br/>공격자가 삽입한 스크립트가<br/>실행됨"]
  end
  subgraph p1["방안 1 (출력 인코딩)"]
    direction TB
    a1["React가 메모를<br/>인코딩함"] --> a2["브라우저가 메모를<br/>글자로 보여 줌"]
    a2 --> a3["굵은 글자가 보이지 않음<br/>공격자가 삽입한 스크립트가<br/>실행되지 않음"]
  end
  subgraph p2["방안 2 (HTML sanitization)"]
    direction TB
    b1["Next.js 서버가 메모를<br/>sanitize한 뒤에<br/>출력함"] --> b2["브라우저가 메모를<br/>HTML로 읽음"]
    b2 --> b3["굵은 글자가 보임<br/>공격자가 삽입한 스크립트가<br/>실행되지 않음"]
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

- 빨간색 상자는 결함 7 때문에 생기는 단계를 나타냅니다.
- 초록색 상자는 방안 1과 방안 2에서 결함 상태와 달라지는 단계를 나타냅니다.
- 방안 3은 Next.js 서버의 응답을 변경하지 않으므로 그림에 없습니다.

#### 실제로 바꿔 본 결과

| 확인 | 결함 상태 | 방안 1 (출력 인코딩) | 방안 2 (HTML sanitization) | 방안 2와 방안 3 (`react/no-danger`) |
|---|---|---|---|---|
| 커밋 | [`783071d`](https://github.com/loquemedalagana/secure-enroll-demo/commit/783071d) | [`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0) (측정 커밋) | [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba) | [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13) |
| 응답의 HTML에 `onerror` 속성이 있는 `<img>` 태그가 있는가 | 있음 | 없음 | 없음 | 없음 |
| 응답의 HTML에 `<b>질문</b>`이 있는가 | 있음 | 없음 (`&lt;b&gt;질문&lt;/b&gt;`가 있음) | 있음 | 있음 |
| 재현 스크립트 판정 | 취약 | 판정 없음 (오류로 종료) | 양호 | 양호 |
| `roster.test.mjs`의 테스트 3건 | 첫째와 셋째 실패 (3.4절) | 둘째와 셋째 실패 | 3건 통과 | 3건 통과 |
| 웹 테스트 (`npm test`) | 32건 통과 (`roster.test.mjs`가 없음) | 37건 중 2건 실패 | 35건 통과 | 35건 통과 |
| lint (`npm run lint`) | 통과 (`react/no-danger` 규칙이 없음) | 통과 | 통과 (`react/no-danger` 규칙이 없음) | 통과 |
| 바꾸는 양 | | 파일 1개, 추가 1행과 삭제 8행 | 파일 4개, 추가 223행과 삭제 10행. 의존성 2개 | 방안 3의 커밋은 파일 2개, 추가 37행과 삭제 9행 |

재현 스크립트 판정, 테스트 건수, lint 결과는 2026-12-25에 로컬에서 실행한 결과입니다. DB, API, Next.js 서버는 `node .github/scripts/up.mjs`로 각 커밋의 코드를 띄웠습니다. 재현 스크립트는 브랜치 `v2/09-web-enroll`의 `.github/scripts/defects/defect-7.mjs`를 실행했습니다. 결함 태그에는 `defect-7.mjs`가 없습니다. 결함 상태의 `roster.test.mjs` 결과는 3.4절의 방법으로 실행한 결과입니다. 방안 2의 "바꾸는 양"에는 lock 파일의 추가 205행과 삭제 5행이 포함됩니다. 방안 3의 "바꾸는 양"에는 `apps/web/.oxlintrc.json`에 이미 있던 규칙을 여러 행으로 나눈 변경이 포함됩니다.

방안 1은 브랜치 `v2/09-web-enroll`의 커밋 [`a13bd4d`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a13bd4d)에 커밋 하나([`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0))로 적용해 측정했습니다. `a13bd4d`의 코드에는 방안 2와 방안 3이 적용되어 있습니다. 그래서 방안 1의 "바꾸는 양"에는 방안 2와 방안 3의 코드를 삭제한 행이 포함됩니다. `1cec4a0`의 웹 테스트는 37건입니다. `388cb13` 뒤의 커밋 [`bf6cc77`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bf6cc77)에서 `apps/web/tests/cancel.test.mjs`에 테스트 2건이 추가되었습니다. [`apps/web/app/courses/[id]/enrollments/page.tsx` 34행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1cec4a0/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L34)은 `<td>{e.memo}</td>`입니다. 2절의 요청 1과 같은 `memo`로 신청한 뒤에 Next.js 서버가 응답한 HTML에서 메모가 출력된 `<td>`은 아래와 같습니다.

```html
<td>&lt;b&gt;질문&lt;/b&gt;&lt;img src=&quot;x&quot; onerror=&quot;this.after(&#x27;스크립트가 실행됨&#x27;)&quot;&gt;</td>
```

재현 스크립트는 판정을 출력하지 않고 종료 코드 1로 끝났습니다. 재현 스크립트는 `created.status !== 201 || page.status !== 200 || (!hasOnerror && !hasBold)`이면 `Error`를 throw합니다([`.github/scripts/defects/defect-7.mjs` 38\~39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1cec4a0/.github/scripts/defects/defect-7.mjs#L38-L39)). 방안 1의 응답에서는 `hasOnerror`와 `hasBold`가 모두 `false`입니다. 아래는 Node가 출력한 오류에서 `Error:`로 시작하는 줄입니다.

```
Error: 판정할 수 없습니다: 신청 201, 수강생 명단 화면 200, <b>질문</b> 없음
```

웹 테스트에서 실패한 2건은 3.4절의 둘째 테스트와 셋째 테스트입니다. 둘째 테스트는 응답의 HTML에 `<b>질문</b>`이 없어서 실패했습니다. 셋째 테스트는 응답의 HTML에 `alert(1)`이 없어야 통과합니다(`!rosterHtml.includes('alert(1)')`, [`apps/web/tests/roster.test.mjs` 71행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1cec4a0/apps/web/tests/roster.test.mjs#L71)). 방안 1의 HTML에는 `alert(1)`이 글자로 남아서 실패했습니다. 3.4절의 `memo`로 신청한 뒤에 Next.js 서버가 응답한 HTML에서 메모가 출력된 `<td>`에는 `&lt;script&gt;alert(1)&lt;/script&gt;`가 있고, `<script>alert(1)</script>`는 없습니다. 첫째 테스트는 통과했습니다. 방안 1의 코드는 커밋 [`d0f9173`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d0f9173)으로 revert했고, `main`의 병합 커밋에는 남지 않습니다.

방안 3은 결함 태그의 코드를 오류로 보고합니다. `388cb13`의 코드에서 `apps/web/app/courses/[id]/enrollments/page.tsx`만 결함 태그의 파일로 변경하고 `npm run lint`를 실행하면, oxlint 1.95.0이 아래 오류를 출력하고 종료 코드 1로 끝납니다.

```
app/courses/[id]/enrollments/page.tsx:33:19: error react(no-danger): Do not use `dangerouslySetInnerHTML` prop help: `dangerouslySetInnerHTML` is a way to inject HTML into your React component. This is dangerous because it can easily lead to XSS vulnerabilities.
```

**고른 것**: 방안 2와 방안 3을 함께 적용합니다. 수정 태그 `v2-fix-7`은 방안 2를 적용한 커밋을 가리킵니다. 방안 3은 수정 태그 뒤의 커밋 하나([`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13))로 적용했습니다.

**이유**: 결함의 원인은 Next.js 서버가 sanitize하지 않은 `e.memo`를 `__html`에 넣은 것입니다(3.3절). 방안 2는 `__html`에 `sanitizeHtml(e.memo, MEMO_ALLOWLIST)`를 넣습니다([`apps/web/app/courses/[id]/enrollments/page.tsx` 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38)). 메모 입력 칸에서 굵게 쓴 글자는 방안 2를 적용한 뒤에도 수강생 명단 화면에 굵게 보입니다(5절). [OWASP XSS Prevention Cheat Sheet](https://cheatsheetseries.owasp.org/cheatsheets/Cross_Site_Scripting_Prevention_Cheat_Sheet.html)의 "HTML Sanitization" 절은 사용자가 HTML을 작성하는 기능에는 HTML sanitization을 쓰라고 적습니다. 수강생 명단 화면이 아닌 화면에 `dangerouslySetInnerHTML` 속성을 쓰는 코드가 추가되면 lint 단계가 실패합니다(방안 3).

**채택하지 않은 대안 (방안 1)**: 방안 1을 적용하면 응답의 HTML에 `onerror` 속성이 있는 `<img>` 태그가 생기지 않습니다. 의존성도 추가하지 않습니다. 그런데 `<b>`도 `&lt;b&gt;`로 인코딩되어서, 메모 입력 칸에서 굵게 쓴 글자가 수강생 명단 화면에 굵게 보이지 않습니다. 메모 입력 칸이 서식을 만들지 않는 화면이라면 방안 1이 방안 2보다 낫습니다.

**감수하는 것**:

- `sanitize-html`과 `sanitize-html`이 의존하는 패키지에 취약점이 공개되면 lock 파일의 버전을 변경해야 합니다. 수정 태그의 lock 파일에는 `domutils` 4.0.2가 있습니다. `domutils`는 `sanitize-html`이 의존하는 `htmlparser2`의 의존 패키지입니다. 수정 태그 뒤에 `domutils` 4.0.2가 영향 범위에 포함된 권고가 공개되었고, 그 가운데 두 건([GHSA-42h4-gpjh-8xhf](https://github.com/advisories/GHSA-42h4-gpjh-8xhf), [GHSA-67qx-9g9r-35qr](https://github.com/advisories/GHSA-67qx-9g9r-35qr))의 심각도가 High입니다. 커밋 [`69362f4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/69362f4)에서 CI의 `audit (web)` job이 두 권고를 "예외 목록에 없는 high 권고"로 출력하고 실패했습니다([실행 51611249815](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51611249815)). lock 파일의 `domutils`는 커밋 [`1db453e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1db453e)에서 4.1.2로 변경했습니다. 두 권고가 가리키는 코드가 수강생 명단 화면에서 실행되는지는 확인하지 않았습니다.
- `sanitizeHtml`은 허용 목록에 없는 태그를 제거하고, 태그 안의 글자는 남깁니다. `sanitizeHtml('<i>기울임</i><u>밑줄</u><s>취소선</s>', MEMO_ALLOWLIST)`는 `<i>기울임</i><u>밑줄</u>취소선`을 반환합니다. 메모 입력 칸이 만드는 서식이 늘어나면 `MEMO_ALLOWLIST`에 태그를 추가해야 합니다.
- 예외 주석이 있는 행은 lint가 보고하지 않습니다. `388cb13`의 코드에서 예외 주석을 그대로 두고 `sanitizeHtml(e.memo, MEMO_ALLOWLIST)`를 `e.memo`로 변경해도 `npm run lint`는 종료 코드 0으로 끝납니다. 이 변경은 3.4절의 테스트와 재현 스크립트로 확인합니다.
- API는 메모를 sanitize하지 않고 저장합니다. 메모를 HTML로 출력하는 화면을 추가하면 그 화면에서도 메모를 sanitize해야 합니다.

**채택하지 않은 대안 (입력값 검증)**: API가 `memo` 필드에 `<`나 `>`가 포함된 요청에 400으로 응답하는 방법입니다. 이 방법을 쓰면 메모 입력 칸에서 굵게 쓴 메모(`<b>질문</b>`)도 API가 거부합니다. 규칙을 추가하기 전에 DB에 저장된 메모에는 이 규칙이 적용되지 않습니다. `memo` 필드가 문자열이고 500자 이하인지 확인하는 입력값 검증은 그대로 둡니다([`apps/api/src/enrollments/create-enrollment.dto.ts` 17\~19행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/api/src/enrollments/create-enrollment.dto.ts#L17-L19)).

**채택하지 않은 대안 (스크립트 태그만 지우는 필터)**: Next.js 서버가 메모에서 `<script>` 태그만 제거한 뒤에 출력하는 방법입니다. 2절의 요청 1에 포함된 `memo`에는 `<script>` 태그가 없습니다. 공격자가 삽입한 스크립트는 `<img>` 태그의 `onerror` 속성에 있습니다. `<script>` 태그만 제거하는 필터는 `onerror` 속성을 제거하지 않습니다. 방안 2의 `MEMO_ALLOWLIST`에는 제거할 태그가 아니라 남길 태그를 적습니다.

**채택하지 않은 대안 (DOMPurify와 jsdom)**: OWASP XSS Prevention Cheat Sheet의 "HTML Sanitization" 절은 DOMPurify를 권합니다. DOMPurify는 DOM이 있어야 동작합니다. 수강생 명단 화면은 Next.js 서버(Node.js)에서 실행되는 서버 컴포넌트이므로, DOMPurify를 쓰려면 DOM을 만드는 jsdom을 함께 추가해야 합니다([DOMPurify README](https://github.com/cure53/DOMPurify#running-dompurify-on-the-server)). 결함 태그의 `apps/web`에 `dompurify` 3.5.0과 `jsdom` 31.0.1을 추가하면 lock 파일에 패키지 30개가 추가됩니다(2026-12-25에 `npm install --package-lock-only --ignore-scripts`로 확인). `sanitize-html` 2.18.2를 추가한 수정 커밋([`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba))에서는 `sanitize-html` 1개와 `sanitize-html`이 의존하는 패키지 12개가 추가되었습니다. 두 수에는 타입 패키지(`@types/jsdom`, `@types/sanitize-html`)를 포함하지 않았습니다. `sanitize-html`이 의존하는 패키지 12개에는 jsdom이 없습니다.

**채택하지 않은 대안 (rich text editor 라이브러리)**: 메모 입력 칸을 만들 때 rich text editor 라이브러리(예: Quill)를 이용하는 방법입니다. rich text editor 라이브러리는 브라우저에서 메모로 보낼 HTML을 생성합니다.

API(`apps/api`, Nest.js)의 `POST /enrollments`는 rich text editor를 거치지 않고 `curl`이나 스크립트로 보낸 메모에도 201로 응답합니다. API는 메모를 sanitize하지 않고 `enrollments` 테이블의 `memo` 컬럼에 저장합니다. 그래서 rich text editor 라이브러리를 써도, 메모는 sanitize된 뒤에 Next.js 서버의 수강생 명단 화면에 출력되어야 합니다.

Quill에는 patched 버전(취약점을 고친 버전)이 없는 공개 권고가 두 건 있습니다. 출처는 GitHub Advisory Database입니다.

| 권고 | 영향 범위 | 심각도 | patched 버전 | 비고 |
|---|---|---|---|---|
| [GHSA-4943-9vgg-gr5r](https://github.com/advisories/GHSA-4943-9vgg-gr5r) (CVE-2021-3163) | `quill` 1.3.7 이하 | Moderate | 없음 | 권고 본문은 이 CVE에 다툼이 있다고(disputed) 적습니다 |
| [GHSA-v3m3-f69x-jf25](https://github.com/advisories/GHSA-v3m3-f69x-jf25) (CVE-2025-15056) | `quill` 2.0.3 | Low | 없음 | HTML export 기능의 XSS입니다 |

신청하는 화면(Next.js 서버의 `GET /enrollments/new`)의 메모 입력 칸은 `contenteditable` 속성으로 만들었습니다. `apps/web`에는 rich text editor 라이브러리를 추가하지 않았습니다.

이전 직장에서 rich text editor 라이브러리를 써 본 경험이 있습니다.

**이 PR에서 하지 않는 것 (CSP)**: CSP(Content Security Policy, 콘텐츠 보안 정책)는 Next.js 서버가 `Content-Security-Policy` 헤더로 브라우저에 실행을 허용할 스크립트를 알리는 방법입니다. `apps/web`의 코드는 `Content-Security-Policy` 헤더를 설정하지 않습니다. CSP를 적용해도 결함 7은 코드에 남습니다. 결함 7이 있는 Next.js 서버는 CSP를 적용한 뒤에도 공격자가 삽입한 스크립트가 포함된 HTML을 응답으로 보냅니다. CSP를 적용한 코드는 만들지 않았습니다. CSP를 적용한 상태에서 브라우저가 `onerror` 속성의 스크립트를 실행하는지는 확인하지 않았습니다.

### 4.2 적용한 조치

방안 2를 커밋 하나([`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba))로 적용했습니다. 태그 `v2-fix-7`은 `a1c67ba`를 가리킵니다. 고친 소스 파일은 `apps/web/app/courses/[id]/enrollments/page.tsx` 하나이고, 변경은 추가 7행과 삭제 2행입니다.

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

| 파일 | 바꾼 것 |
|---|---|
| [`apps/web/app/courses/[id]/enrollments/page.tsx` 1행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L1) | `sanitize-html`의 `sanitizeHtml`을 가져옵니다 |
| [같은 파일 11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L11) | 허용 목록 `MEMO_ALLOWLIST`를 추가했습니다. `allowedTags`는 `['b', 'i', 'u', 'div', 'br']`이고 `allowedAttributes`는 `{}`입니다 |
| [같은 파일 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38) | `__html`에 넣는 값을 `e.memo`에서 `sanitizeHtml(e.memo, MEMO_ALLOWLIST)`로 변경했습니다 |
| [`apps/web/package.json` 17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/package.json#L17), [23행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/package.json#L23) | `sanitize-html` 2.18.2를 `dependencies`에, `@types/sanitize-html` 2.16.2를 `devDependencies`에 추가했습니다 |
| `apps/web/package-lock.json` | 패키지 14개를 추가했습니다(`sanitize-html` 1개, `sanitize-html`이 의존하는 패키지 12개, `@types/sanitize-html` 1개). `source-map-js`는 1.2.2에서 1.3.0으로 변경했습니다. 설치 스크립트가 있는 패키지는 없습니다 |
| [`apps/web/tests/roster.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs) | 테스트가 보내는 `memo`에 `<script>` 태그와 `<a>` 태그를 추가하고, 3.4절의 셋째 테스트를 추가했습니다 |

수정 태그의 lock 파일로 설치한 `sanitize-html` 2.18.2로 `sanitizeHtml(memo, MEMO_ALLOWLIST)`를 실행한 결과입니다.

| `memo` | `sanitizeHtml(memo, MEMO_ALLOWLIST)`가 반환한 값 |
|---|---|
| `<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')">` | `<b>질문</b>` |
| `<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"><script>alert(1)</script><a href="javascript:alert(1)">링크</a>` | `<b>질문</b>링크` |
| `<b onclick="alert(1)" style="color:red">굵게</b>` | `<b>굵게</b>` |
| `<div>첫 줄</div><div>둘째 줄<br></div>` | `<div>첫 줄</div><div>둘째 줄<br /></div>` |
| `1 < 2 & 3 > 2` | `1 &lt; 2 &amp; 3 &gt; 2` |

첫째 항목은 2절의 요청 1에 포함된 `memo`이고, 둘째 항목은 3.4절의 테스트가 보내는 `memo`입니다.

수정 태그 뒤에 결함 7의 조치로 추가한 커밋입니다.

| 커밋 | 바꾼 것 |
|---|---|
| [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13) | 방안 3을 적용했습니다. [`apps/web/.oxlintrc.json` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/.oxlintrc.json#L40)에 `"react/no-danger": "error"`를, [42\~44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/.oxlintrc.json#L42-L44)에 `plugins`와 `"react"`를 추가했습니다. [`apps/web/app/courses/[id]/enrollments/page.tsx` 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38)에 예외 주석을 추가했습니다 |
| [`1db453e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1db453e) | lock 파일의 `domutils`를 4.0.2에서 4.1.2로, `dom-serializer`를 3.1.1에서 3.2.0으로 변경했습니다. `dom-serializer` 3.2.0이 의존하는 `entities` 9.0.0이 lock 파일에 추가되었습니다. `package.json`은 변경하지 않았습니다 |

예외 주석은 아래와 같습니다.

```tsx
{/* oxlint-disable-next-line react/no-danger -- 수강생 명단 화면은 메모를 sanitizeHtml(e.memo, MEMO_ALLOWLIST)로 sanitize한 뒤에 출력한다. sanitizeHtml을 지우지 않는다. */}
<td dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.memo, MEMO_ALLOWLIST) }} />
```

`388cb13`의 코드에서 예외 주석을 삭제하고 `npm run lint`를 실행하면 oxlint가 `page.tsx:38:19`에 `react(no-danger)` 오류를 보고하고 종료 코드 1로 끝납니다. `388cb13`의 코드에서 `.oxlintrc.json`의 `plugins`(42\~44행)와 예외 주석을 함께 삭제하고 `npm run lint`를 실행하면 oxlint는 `react(no-danger)` 오류를 보고하지 않고 종료 코드 0으로 끝납니다. oxlint 1.95.0에서는 `plugins`에 `react`가 있어야 `react/no-danger` 규칙이 적용됩니다. lint는 `web` job의 `npm run lint` 단계에서 실행됩니다([`.github/workflows/ci.yml` 74행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/.github/workflows/ci.yml#L74)). CI 실행 기록은 5절에 있습니다.

## 5. 조치 뒤 재확인

수정 태그 `v2-fix-7`의 코드로 DB, API, Next.js 서버를 로컬에서 띄우고, 2절에서 실행한 재현 스크립트를 2026-12-25에 다시 실행한 결과입니다. 방안 3을 적용한 코드(브랜치 `v2/09-web-enroll`)로 실행한 결과는 아래 "CI 실행 기록"에 있습니다.

준비와 재현 스크립트 (2절의 준비와 같은 방법으로 수정 태그 `v2-fix-7`의 코드를 `../fix7-check` 폴더에 꺼내고, 그 코드로 DB, API, Next.js 서버를 함께 띄웁니다):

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

Next.js 서버가 응답한 수강생 명단 화면의 HTML에 `<b>질문</b>`은 있고, `onerror` 속성이 있는 `<img>` 태그는 없습니다.

2절의 요청 1\~3도 다시 보냈습니다.

| 요청 | 결함 상태 (2절) | 조치 뒤 |
|---|---|---|
| 요청 1 (API에 `POST /enrollments`) | 201 | 201 |
| 요청 2 (Next.js 서버에 `POST /api/login`) | 200 | 200 |
| 요청 3 (Next.js 서버에 `GET /courses/c4/enrollments`) | 메모가 출력된 `<td>`에 `onerror` 속성이 있는 `<img>` 태그가 있습니다 | 메모가 출력된 `<td>`에 `onerror` 속성이 있는 `<img>` 태그가 없습니다 |

2절의 요청 3에 쓴 `grep`은 `<img>` 태그가 있는 `<td>`를 찾습니다. 조치 뒤에는 이 `grep`이 아무것도 출력하지 않고 종료 코드 1로 끝납니다. 아래는 `<b>질문</b>`으로 시작하는 `<td>`를 찾은 결과입니다.

```bash
curl -s -b cookies.txt http://127.0.0.1:3000/courses/c4/enrollments \
  | grep -o '<td><b>질문</b>[^<]*</td>'
```

```
<td><b>질문</b></td>
```

API의 응답에는 조치 뒤에도 요청 1에서 보낸 `memo`가 그대로 있습니다. 아래는 `instructor2`로 API에 로그인하고, access token을 `Authorization` 헤더에 넣어 API에 `GET /courses/c4/enrollments` 요청을 보낸 결과입니다.

```bash
TOKEN=$(curl -s -X POST -H 'content-type: application/json' \
  -d '{"username":"instructor2","password":"instructor2-pass"}' \
  http://127.0.0.1:4000/auth/login | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).token')
curl -s -H "authorization: Bearer $TOKEN" http://127.0.0.1:4000/courses/c4/enrollments \
  | node -pe 'JSON.parse(require("fs").readFileSync(0,"utf8")).map((e) => e.memo).join("\n")'
```

```
<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')">
```

API는 메모를 sanitize하지 않고 저장합니다(4.1절의 "감수하는 것"). 수강생 명단 화면은 이 `memo`를 `sanitizeHtml(e.memo, MEMO_ALLOWLIST)`로 sanitize한 뒤에 출력합니다([`apps/web/app/courses/[id]/enrollments/page.tsx` 38행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38)).

브라우저에서 확인:

2절과 같은 순서로 확인했습니다. 요청 1을 실행한 뒤에 브라우저에서 `instructor2`로 로그인하고 `http://localhost:3000/courses/c4/enrollments`를 열었습니다. 메모가 출력된 칸에 굵은 글자 "질문"만 보입니다. 불러오지 못한 이미지와 "스크립트가 실행됨"이라는 글자는 보이지 않습니다. 화면은 2026-12-25에 로컬 브라우저(Chrome 158)의 시크릿 창에서 확인했습니다. 아래 캡처에서 전화번호는 모자이크로 가렸습니다.

![수정 상태의 수강생 명단 화면: 메모가 출력된 칸에 굵은 글자 "질문"만 보임](images/defect-7-roster-fix.png)

| 확인 | 결함 상태 (`v2-defect-7`) | 조치 뒤 (`v2-fix-7`) |
|---|---|---|
| 재현 스크립트 판정 | 취약 (수강생 명단 화면의 HTML에 onerror 속성이 남음) | 양호 (수강생 명단 화면의 HTML에 onerror 속성이 없음) |
| 요청 3의 응답에서 메모가 출력된 `<td>` | `<td><b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"></td>` | `<td><b>질문</b></td>` |
| 브라우저의 수강생 명단 화면에서 메모가 출력된 칸 | 굵은 글자 "질문", 불러오지 못한 이미지, "스크립트가 실행됨"이 보임 | 굵은 글자 "질문"만 보임 |
| 수정 태그의 웹 테스트 35건 | 2건 실패 (3.4절의 첫째 테스트와 셋째 테스트) | 모두 통과 |
| 브랜치 `v2/09-web-enroll`의 웹 테스트 37건 | 실행하지 않음 | 모두 통과 |

결함 상태의 웹 테스트 결과는 CI의 `defect 7` job이 결함 태그의 코드에 수정 태그의 웹 테스트를 실행한 결과입니다. 수정 태그의 웹 테스트 35건이 조치 뒤에 모두 통과한 결과는 2026-12-25에 로컬에서 실행한 결과입니다. 브랜치의 웹 테스트 37건이 모두 통과한 결과는 CI의 `web` job이 커밋 `d0f9173`에서 실행한 결과입니다.

### CI 실행 기록

[PR 17](https://github.com/loquemedalagana/secure-enroll-demo/pull/17)(브랜치 `v2/09-web-enroll`)의 커밋 `1cec4a0`과 `d0f9173`에서 GitHub Actions가 실행한 결과입니다. `ci` 워크플로는 브랜치의 코드를 검사하고, `defects` 워크플로는 결함 태그와 수정 태그의 코드로 재현 스크립트와 테스트를 실행합니다.

| 커밋 | `ci` 워크플로 | `defects` 워크플로 |
|---|---|---|
| [`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0) 방안 1을 측정용으로 적용 | 실패. `web` job의 `npm run lint` 단계와 `npm run build` 단계는 통과하고, `npm test` 단계에서 37건 중 2건이 실패했습니다. 실패한 테스트는 3.4절의 둘째 테스트와 셋째 테스트입니다. `api`, `audit` 두 개, `netpol`, `packet-capture` job은 통과했습니다 ([실행 51724928255](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724928255)) | 통과. 태그의 코드로 실행하므로 결과가 `d0f9173`과 같습니다 ([실행 51724928140](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724928140)) |
| [`d0f9173`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d0f9173) `1cec4a0`을 revert | 통과. `web` job의 `npm run lint` 단계가 "Found 0 warnings and 0 errors."를 출력하고, `npm test` 단계에서 37건이 모두 통과했습니다 ([실행 51724962018](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724962018)) | 통과. `defect 7` job은 결함 태그에서 "판정: 취약 (수강생 명단 화면의 HTML에 onerror 속성이 남음)", 수정 태그에서 "판정: 양호 (수강생 명단 화면의 HTML에 onerror 속성이 없음)"을 출력했습니다. 결함 태그의 코드에 수정 태그의 웹 테스트를 실행하면 35건 중 2건이 실패하고, 수정 태그의 코드에서는 35건이 모두 통과합니다 ([실행 51724961960](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/51724961960)) |

`1cec4a0`의 `ci` 실행과 `defects` 실행은 처음에 취소되었습니다. 표에 적은 결과는 취소된 실행을 다시 실행한 결과입니다. `ci` 워크플로와 `defects` 워크플로에는 `concurrency`의 `cancel-in-progress: true`가 있습니다([`.github/workflows/ci.yml` 15\~17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/d0f9173/.github/workflows/ci.yml#L15-L17), [`.github/workflows/defects.yml` 21\~23행](https://github.com/loquemedalagana/secure-enroll-demo/blob/d0f9173/.github/workflows/defects.yml#L21-L23)). `d0f9173`은 `1cec4a0`의 `ci` 실행과 `defects` 실행이 끝나기 전에 푸시되었습니다.

## 6. Burp Suite 진단 기록

작성 전.
