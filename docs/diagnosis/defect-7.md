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

