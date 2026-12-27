# v2의 의도된 결함

> v2에서 다루는 결함의 목록과, 결함 하나를 저장소에 남기는 방법을 적습니다. v1 README의 "의도된 결함 (vulnerable)" 절이 하던 역할을 v2에서는 이 문서가 맡습니다. 이 문서는 계획이고, 진행 상태는 4절의 표에 적습니다.

## 1. 범위

- v1은 인가 결함 두 가지(역할 확인 누락, 조회할 때 소유자 확인 누락)를 다뤘습니다. v2는 그 둘을 반복하지 않고, API를 분리하면서 새로 추가한 코드의 결함을 다룹니다.
  - 인증 계층: Guard의 적용 범위, 요청 로그, 토큰을 저장하는 곳, HTTP 메서드 (결함 1~5)
  - 입력 처리: SQL 인젝션, 저장형 XSS, request body의 사용자 id 신뢰 (결함 6~8)
- 역할과 소유자 확인은 v1 `fixed` 브랜치의 정책 함수 방식을 API로 옮기고 테스트로 검증합니다.
- 결함 코드는 결함을 다루는 PR 브랜치의 커밋과 태그로만 남습니다. `main`의 병합 지점은 항상 수정된 상태입니다.
- 결함 커밋에서 쓰는 계정, 토큰, 전화번호는 모두 더미 값입니다.
- 공개된 CVE를 재현하는 코드나 취약한 버전의 의존성은 쓰지 않습니다. 결함은 모두 이 데모의 코드에 직접 넣습니다.

## 2. 결함 하나를 다루는 방법

v1은 `vulnerable`과 `fixed` 두 브랜치의 차이로 결함을 보여 줬습니다. v2는 결함마다 같은 브랜치 안에서 아래 순서로 다루고, 결함이 있는 코드를 추가한 커밋과 수정 커밋에 태그를 붙입니다.

| 순서 | 하는 일 | 테스트 결과 | 태그 |
|---|---|---|---|
| 1 | 구현: 기능을 결함이 있는 채로 만든다 | 기존 테스트는 통과. 앞선 결함에서 넣은 테스트가 이 결함을 잡으면 그 테스트는 실패 | `v2-defect-N` |
| 2 | 확인: 결함 태그의 코드로 API를 로컬에서 띄운다. 결함 4, 결함 5, 결함 7은 결함이 `apps/web`의 코드에 있으므로 Next.js 서버도 함께 띄운다. 재현 요청을 보내고 결과를 진단 보고서에 적는다 | | |
| 3 | 테스트: 결함을 잡는 테스트를 넣고 푸시한다. 기존 테스트가 이미 잡았으면 이 결함을 직접 겨냥한 테스트를 추가한다 | 새 테스트가 실패 (로컬과 CI) | |
| 4 | 수정: 고치고 푸시한다 | 모두 통과 (로컬과 CI) | `v2-fix-N` |

```mermaid
flowchart LR
  a["1 구현<br/>결함이 있는 기능"] --> b["2 확인<br/>재현, 진단 보고서"] --> c["3 테스트<br/>로컬·CI 실패"] --> d["4 수정<br/>로컬·CI 통과"] --> e(["PR 병합<br/>main은 수정된 상태"])
  a -.- t1[["태그 v2-defect-N"]]
  d -.- t2[["태그 v2-fix-N"]]

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef check fill:#FAEEDA,stroke:#854F0B,color:#412402
  class a,c,t1 danger
  class b check
  class d,e,t2 safe
```

- 빨간색 상자는 코드에 결함이 있는 단계(1 구현, 3 테스트)와 결함 태그를 나타냅니다.
- 노란색 상자는 결함을 재현하고 그 결과를 진단 보고서에 적는 단계(2 확인)를 나타냅니다.
- 초록색 상자는 결함을 고친 뒤의 단계(4 수정, PR 병합)와 수정 태그를 나타냅니다.

- 결함은 그 결함이 들어갈 기능을 만드는 브랜치에서 다룹니다.
- PR은 3번에서 초안으로 열고, 4번 뒤에 병합합니다. 그래서 PR의 커밋 목록에 테스트 커밋의 CI 실패와 수정 커밋의 CI 통과가 차례로 남습니다.
- 3번에서 실패한 테스트의 이름과 건수는 PR 설명에도 적습니다.
- 기능과 같은 브랜치에서 다루지 못한 결함은 기능을 병합한 뒤 별도 브랜치에서 같은 순서로 다룹니다.
- 결함 4의 재현 스크립트와 진단 보고서는 수정 태그 `v2-fix-4`를 [PR 14](https://github.com/loquemedalagana/secure-enroll-demo/pull/14)로 `main`에 병합한 뒤에 [PR 16](https://github.com/loquemedalagana/secure-enroll-demo/pull/16)에서 추가했습니다. 그래서 결함 4에서는 2번(확인)의 재현 스크립트와 진단 보고서를 4번(수정) 뒤에 만들었습니다.

결함마다 남는 것:

| 무엇 | 위치 |
|---|---|
| 진단 보고서(분류와 위험도, 재현 절차, 조치, 조치 뒤 재확인) | `docs/diagnosis/defect-N.md` |
| 재현 스크립트(결함 상태에서는 "취약", 수정 상태에서는 "양호"를 출력) | `.github/scripts/defects/defect-N.mjs` |
| 결함이 있으면 실패하는 테스트 | 해당 앱의 `test/` 또는 `tests/` |
| CI 재현 job(결함 태그와 수정 태그의 API를 각각 띄워 재현 스크립트를 실행. 결함 4, 결함 5, 결함 7에서는 태그의 Next.js 서버도 띄움) | `.github/workflows/defects.yml`의 `defect N` job |

보는 법:

```bash
git diff v2-defect-N v2-fix-N -- apps     # 무엇을 고쳤는지
git checkout v2-defect-N                  # 결함 상태 재현
```

### CI에서 다시 재현하기

`defects.yml`은 결함마다 job 하나를 실행합니다. 각 job에서 결함 태그와 수정 태그의 API를 차례로 띄우고 같은 재현 스크립트를 실행합니다. 결함 4, 결함 5, 결함 7의 job은 태그의 Next.js 서버도 띄우고, `apps/api`가 아니라 `apps/web`의 테스트를 실행합니다. 결함 4, 결함 5, 결함 7의 테스트는 `apps/web`에 있기 때문입니다. 결함 태그에서 "취약", 수정 태그에서 "양호"가 나와야 job이 통과합니다. 이어서 수정 태그의 테스트를 결함 태그의 코드와 수정 태그의 코드에 각각 실행합니다. 결함 태그의 코드에서는 실패하는 테스트가 있어야 합니다. 결함이 있으면 실패하는 테스트가 수정 태그의 테스트에 없으면, 결함 태그의 코드에서도 테스트가 모두 통과하기 때문입니다. 수정 태그의 코드에서는 테스트가 모두 통과해야 합니다. 결과는 실행의 Summary에 요청별 상태 코드와 건수, 실패한 테스트의 이름으로 남습니다.

- API는 결함 태그와 수정 태그의 코드로 띄웁니다. 재현 스크립트는 태그가 아니라 워크플로가 실행되는 커밋에 있는 파일을 실행합니다. 재현 스크립트는 결함 태그를 만든 뒤의 커밋에서 추가하므로, 태그에는 들어 있지 않기 때문입니다.
- 이 워크플로는 `main`에 푸시될 때와 `main`으로 가는 PR에서 실행됩니다. Actions 탭에서 직접 실행할 수도 있습니다.
- 결함을 새로 다루면 `defects.yml`의 번호 목록에 그 번호를 추가합니다.
- Summary와 job의 로그에는 응답의 값(전화번호, 토큰, 비밀번호)을 옮기지 않습니다. API의 서버 로그는 러너의 임시 파일로 받습니다.

## 3. 결함 목록

결함은 모두 세미나 신청 서비스의 기능(강의, 신청, 학생·강사·관리자 역할)에 넣습니다. 분류는 OWASP Top 10 2025와 CWE를 따릅니다.

### 결함 1. 컨트롤러에 `@UseGuards`를 붙이지 않음 (인증 누락)

- **분류**: A07 Authentication Failures / CWE-306 (중요 기능의 인증 누락)
- **어떻게 생기는가**: 인가 Guard를 추가하면서, 인증 Guard와 인가 Guard를 전역(`APP_GUARD`)으로 등록하던 것을 컨트롤러마다 `@UseGuards`로 붙이는 방식으로 바꿉니다. 새로 만든 관리자 컨트롤러(`AdminController`)에는 `@UseGuards`를 붙이지 않습니다. 그 결과 API는 `GET /admin/enrollments` 요청에 토큰 확인 없이 응답합니다. 핸들러에 `@Authorize('admin:read')`가 붙어 있지만, 이 컨트롤러에는 인가 Guard가 적용되지 않아서 `can()`이 호출되지 않습니다.
- **왜 위험한가**: 전체 신청 목록(`GET /admin/enrollments`)의 응답에는 모든 신청자의 전화번호가 들어 있습니다. 컨트롤러마다 `@UseGuards`를 붙이는 방식에서는, `@UseGuards`를 붙이지 않은 컨트롤러의 경로가 모두 공개 경로가 됩니다. 관리자로 로그인해서 요청하면 목록이 정상으로 나오므로, 토큰 없이 요청하는 테스트가 없으면 이 결함을 발견하지 못합니다.
- **수정 방향**: 인증 Guard와 인가 Guard를 `APP_GUARD`로 전역 등록합니다. 공개 경로의 핸들러에만 `@Public`을 붙입니다.
- **검증 테스트**: 토큰 없이 `GET /admin/enrollments` → 401, 학생 토큰으로 → 403. API의 모든 경로에 토큰 없이 요청해 `@Public`이 아닌 경로가 모두 401인지 확인하는 테스트 1건.
- **브랜치**: `v2/05-authorization`

### 결함 2. 경로의 앞부분만 비교하는 공개 조건 (인증 누락)

- **분류**: A07 Authentication Failures / CWE-306 (중요 기능의 인증 누락)
- **어떻게 생기는가**: 강의 목록(`GET /courses`)을 로그인 없이 보여 주려고, Guard가 공개 여부를 판단하는 곳에 "경로가 `/courses`로 시작하면 공개"라는 조건을 넣습니다. 그 결과 API는 똑같이 `/courses`로 시작하는 수강생 명단 요청(`GET /courses/:id/enrollments`)에도 토큰 확인을 건너뛰고 응답합니다.
- **왜 위험한가**: 수강생 명단의 응답에는 그 강의 수강생 전원의 전화번호가 들어 있습니다. Guard가 공개 여부를 핸들러가 아니라 경로의 문자열로 판단하므로, 앞으로 `/courses`로 시작하는 경로를 추가하면 API는 그 경로의 요청에도 토큰 확인을 건너뛰고 응답합니다.
- **수정 방향**: Guard는 핸들러에 `@Public`이 붙어 있는지만으로 공개 여부를 판단합니다. 경로의 문자열을 비교하는 코드는 지웁니다. 비교식을 `path === prefix`로 고쳐도, 서버가 강의 목록 핸들러로 라우팅하는 `GET /courses/`와 `GET /Courses` 요청을 Guard가 공개 경로로 판단하지 않기 때문입니다([결함 2 보고서](diagnosis/defect-2.md) 4.1절).
- **검증 테스트**: 토큰 없이 `GET /courses` → 200, 토큰 없이 `GET /courses/c1/enrollments` → 401.
- **브랜치**: `v2/05-authorization`. 결함 1과 같은 파일을 고치므로 한 브랜치에서 순서대로 다루고, 태그는 따로 둡니다.

### 결함 3. 헤더와 request body를 서버 로그에 기록 (로그를 읽은 사람에게 비밀번호와 토큰이 노출됨)

- **분류**: A09 Security Logging and Alerting Failures / CWE-532 (로그 파일에 민감 정보 기록)
- **어떻게 생기는가**: 요청 로그([`common/request-log.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/common/request-log.ts))는 요청마다 메서드, 주소, 상태 코드, 요청을 처리하는 데 걸린 시간을 서버 로그에 기록합니다. 이 요청 로그를 추가하면서, 인증이 정상으로 동작하는지 확인하려고 넣은 `console.log` 두 줄이 코드에 남아 있습니다. 인증 Guard는 `console.log('auth header', header)`([`auth/auth.guard.ts` 22행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.guard.ts#L22))로 `Authorization` 헤더를 서버 로그에 기록합니다. 로그인 핸들러는 `console.log('login', body)`([`auth/auth.controller.ts` 18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.controller.ts#L18))로 `POST /auth/login`의 request body를 서버 로그에 기록합니다. 그래서 토큰과 비밀번호가 서버 로그에 남습니다.
- **왜 위험한가**: 서버에 접근할 수 있는 사람은 앱의 접근통제 없이 로그를 읽을 수 있습니다. 로그는 요청이 끝난 뒤에도 남으므로, 로그에 토큰이 있으면 로그를 읽은 사람은 만료 전까지 토큰을 발급받은 사용자를 사칭해 요청할 수 있습니다. 로그에 비밀번호가 있으면 그 비밀번호로 로그인할 수 있고, 비밀번호는 사용자가 변경하기 전까지 유효합니다.
- **수정 방향**: `console.log` 두 줄을 지웁니다. 로그 한 줄에 들어가는 필드를 한 곳에서 정하고, 헤더와 request body는 넣지 않습니다. 필드는 요청 id, 사용자 id, 메서드, 경로, 인가 결과, 상태 코드, 처리 시간입니다.
- **검증 테스트**: 로그인(`POST /auth/login`)하고, 응답으로 받은 토큰을 `Authorization` 헤더에 넣어 `GET /auth/me`를 요청합니다. 로그인과 `GET /auth/me` 요청을 보낸 뒤, 로그인에 쓴 비밀번호와 응답으로 받은 토큰이 서버 로그에 없는지 확인합니다.
- **브랜치**: `v2/06-logging`

### 결함 4. Next.js 서버가 토큰이 포함된 쿠키를 `httpOnly` 없이 설정 (페이지의 스크립트가 토큰을 읽을 수 있음)

- **분류**: A02 Security Misconfiguration / CWE-1004 (HttpOnly 없는 민감 쿠키)
- **어떻게 생기는가**: Next.js 서버는 로그인 요청(`POST /api/login`)에 응답할 때 토큰이 포함된 쿠키(`session`)를 설정합니다. `session` 쿠키의 옵션에는 `httpOnly: true`가 없습니다. 세미나 신청 서비스의 페이지(예: `/enrollments`)에서 실행되는 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 있습니다.
- **왜 위험한가**: 스크립트 삽입(XSS)이 한 번 일어나면 공격자가 삽입한 스크립트가 토큰을 읽어 외부로 보낼 수 있습니다. 공격자는 만료 전까지 토큰을 발급받은 사용자를 사칭해 API에 요청할 수 있습니다.
- **수정 방향**: 쿠키 옵션에 `httpOnly: true`를 추가합니다(커밋 [`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f), 태그 `v2-fix-4`). `sameSite: 'lax'`와 `secure`(환경 변수 `COOKIE_SECURE`가 `true`일 때)는 그대로입니다. 브라우저에서 실행되는 코드가 토큰을 읽거나 저장하는 코드(`localStorage`, `sessionStorage`, `document.cookie`)는 oxlint가 CI에서 오류로 보고합니다([`apps/web/.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json)). 토큰을 `httpOnly` 쿠키에 저장하는 것은 [결정 기록](decisions.md) 2번에서 정했습니다.
- **검증 테스트**: [`apps/web/tests/login.test.mjs` 41행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/web/tests/login.test.mjs#L41)의 "쿠키 보안 속성: Next.js 서버는 로그인 응답의 Set-Cookie 헤더에 HttpOnly 속성을 포함함"이 `student1`로 `POST /api/login`을 보내고, 응답의 `Set-Cookie` 헤더의 속성 이름에 `HttpOnly`가 있는지 확인합니다. oxlint([`apps/web/.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json))는 `apps/web`의 코드에서 `localStorage`, `sessionStorage`, `document.cookie`를 사용한 곳을 오류로 보고합니다.
- **브랜치**: `v2/08-web-to-api`

### 결함 5. Next.js 서버가 신청 취소를 GET 요청으로 받음 (CSRF)

- **분류**: A01 Broken Access Control / CWE-352 (CSRF)
- **어떻게 생기는가**: 웹에 신청 취소를 `GET /api/enrollments/:id/cancel`로 만듭니다. 쿠키가 `SameSite=Lax`여도 브라우저는 다른 사이트에서 시작된 최상위 GET 이동에는 쿠키를 붙입니다.
- **왜 위험한가**: 로그인한 사용자가 다른 사이트의 링크를 누르거나 그 사이트가 페이지를 이동시키면, 사용자가 의도하지 않은 취소가 그 사용자의 권한으로 실행됩니다.
- **수정 방향**: 웹은 상태를 변경하는 요청을 POST와 DELETE로만 받습니다. `GET /api/enrollments/:id/cancel`을 없애고 신청 취소를 `DELETE /api/enrollments/:id`로 받습니다. 로그인 경로에 있는 `Origin` 헤더 확인을 공통 함수 `rejectByOrigin`으로 옮겨 신청 취소에도 적용합니다(커밋 [`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e), 태그 `v2-fix-5`). 수정 태그 뒤의 커밋 [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15)에서 CSRF token 확인(`rejectByCsrfToken`)을 추가합니다. 비교한 방안은 [결함 5 보고서](diagnosis/defect-5.md) 4.1절에 있습니다.
- **검증 테스트**: [`apps/web/tests/cancel.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/tests/cancel.test.mjs)가 `student5`로 강의 `c4`를 신청한 뒤 세 가지를 확인합니다. `GET /api/enrollments/:id/cancel` → 404 또는 405([54행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/tests/cancel.test.mjs#L54). 수정 상태의 Next.js 서버는 404로 응답합니다), 본인의 `DELETE /api/enrollments/:id` → 204([65행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/tests/cancel.test.mjs#L65)), `Origin` 헤더가 `https://evil.example`인 DELETE → 403([76행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/tests/cancel.test.mjs#L76)).
- **브랜치**: `v2/09-web-enroll`
- **API와의 관계**: API는 쿠키가 아니라 `Authorization` 헤더의 토큰으로 인증합니다. 브라우저가 이 헤더를 자동으로 붙이지 않으므로 이 결함은 쿠키를 쓰는 웹 계층에서 다룹니다.

### 결함 6. 검색어를 SQL 문자열에 이어 붙임 (SQL 인젝션)

- **분류**: A05 Injection / CWE-89 (SQL 인젝션)
- **어떻게 생기는가**: 강의 검색(`GET /courses?q=`)은 검색어를 SQL 문자열에 이어 붙여 실행합니다.
- **왜 위험한가**: 공격자는 검색어로 쿼리의 조건을 바꾸거나 다른 테이블을 함께 조회할 수 있습니다. 강의 검색은 공개 경로이므로, 공격자는 토큰 없이 사용자 테이블의 비밀번호 해시와 신청 테이블의 전화번호를 조회할 수 있습니다. 이 취약점은 권한이 없는 사람에게 데이터를 노출하므로 기밀성을 침해합니다.
- **수정 방향**: 쿼리를 prepared statement로 실행합니다. 검색어는 SQL 문자열에 포함하지 않고 플레이스홀더의 값으로 넘깁니다.
- **검증 테스트**: 조건을 항상 참으로 만드는 검색어(tautology 기반)나 다른 테이블을 합치는 검색어(UNION 기반)를 보내도, 제목에 그 검색어가 포함된 강의만 응답에 나옵니다.
- **브랜치**: `v2/07-enroll-create`

### 결함 7. Next.js 서버가 신청 메모를 HTML sanitization 없이 출력함 (저장형 XSS)

- **분류**: A05 Injection / CWE-79 (크로스 사이트 스크립팅)
- **어떻게 생기는가**: 신청할 때 적는 메모를 웹의 수강생 명단 화면이 HTML로 그대로 출력합니다.
- **왜 위험한가**: 학생이 메모에 넣은 스크립트가 명단을 여는 강사나 관리자의 브라우저에서 실행됩니다.
- **수정 방향**: 수강생 명단 화면이 메모를 허용 목록(allow-list, 화이트리스트)으로 sanitize한 뒤에 `dangerouslySetInnerHTML` 속성으로 출력합니다(커밋 [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba), 태그 `v2-fix-7`). 허용 목록은 `allowedTags: ['b', 'i', 'u', 'div', 'br']`, `allowedAttributes: {}`입니다([`apps/web/app/courses/[id]/enrollments/page.tsx` 11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L11)). `sanitize-html` 2.18.2를 의존성으로 추가합니다. `dangerouslySetInnerHTML` 속성을 쓴 코드는 oxlint의 `react/no-danger` 규칙이 CI에서 오류로 보고합니다(커밋 [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13), [`apps/web/.oxlintrc.json` 40행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/.oxlintrc.json#L40)). oxlint는 38행에 `oxlint-disable-next-line react/no-danger` 주석이 있는 수강생 명단 화면의 39행을 오류로 보고하지 않습니다([38\~39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/388cb13/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L38-L39)). 메모를 `<td>{e.memo}</td>`로 출력하는 출력 인코딩(output encoding, React 문서의 escape)은 채택하지 않았습니다. `<b>`도 `&lt;b&gt;`로 인코딩되어서, 메모 입력 칸에서 굵게 쓴 글자가 수강생 명단 화면에 굵게 보이지 않기 때문입니다([결함 7 보고서](diagnosis/defect-7.md) 4.1절).
- **검증 테스트**: [`apps/web/tests/roster.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs)는 `student3`의 access token으로 API에 강의 `c4`를 신청하는 `POST /enrollments` 요청을 보냅니다. request body의 `memo` 필드는 [16행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs#L16)의 `MEMO`입니다. `MEMO`에는 `<b>질문</b>`, `onerror` 속성이 있는 `<img>` 태그, `<script>alert(1)</script>`, `href`가 `javascript:alert(1)`인 `<a>` 태그가 포함되어 있습니다. 테스트는 담당 강사 `instructor2`로 Next.js 서버에 로그인하고 Next.js 서버의 수강생 명단 화면(`GET /courses/c4/enrollments`)을 요청한 뒤에, 응답으로 받은 HTML에서 세 가지를 확인합니다.
  - [61행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs#L61): `onerror` 속성이 있는 `<img>` 태그가 없는지 확인합니다.
  - [65행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs#L65): `<b>질문</b>`이 있는지 확인합니다.
  - [69행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs#L69): `alert(1)`과 `javascript:`가 없는지 확인합니다.
- **브랜치**: `v2/09-web-enroll`

### 결함 8. 신청자를 request body에서 읽음 (IDOR)

- **분류**: A01 Broken Access Control / CWE-639 (사용자가 제어하는 키를 통한 인가 우회)
- **어떻게 생기는가**: API는 신청을 받을 때(`POST /enrollments`) 신청자를 request body의 `userId` 필드로 정합니다.
- **왜 위험한가**: 로그인한 학생이 request body의 `userId`만 바꾸면 다른 사용자의 이름으로 신청할 수 있습니다.
- **수정 방향**: 신청자는 토큰에서만 읽습니다. request body에서 `userId` 필드를 없애고, 선언하지 않은 필드가 오면 400으로 거부합니다.
- **검증 테스트**: 학생 `u1`의 토큰으로 request body에 `userId: "u2"`를 넣어 보내면 API가 400으로 응답하고, `u2`의 이름으로 신청되지 않습니다.
- **브랜치**: `v2/07b-enroll-create`

## 4. 진행표

| # | 결함 (코드의 잘못) | 취약점 (그 결과) | 브랜치 | 결함 태그 | 수정 태그 | 상태 |
|---|---|---|---|---|---|---|
| 1 | 컨트롤러에 `@UseGuards`를 붙이지 않음 | 인증 없이 전체 신청 목록을 조회할 수 있음. 인증 누락 | `v2/05-authorization` | `v2-defect-1` | `v2-fix-1` | 수정함. [보고서](diagnosis/defect-1.md) |
| 2 | 경로의 앞부분만 비교하는 공개 조건 | 인증 없이 수강생 명단을 조회할 수 있음. 인증 누락 | `v2/05-authorization` | `v2-defect-2` | `v2-fix-2` | 수정함. [보고서](diagnosis/defect-2.md) |
| 3 | 헤더와 request body를 서버 로그에 기록 | 로그를 읽은 사람에게 비밀번호와 토큰이 노출됨 | `v2/06-logging` | `v2-defect-3` | `v2-fix-3` | 수정함. [보고서](diagnosis/defect-3.md) |
| 4 | Next.js 서버가 토큰이 포함된 쿠키를 `httpOnly` 없이 설정 | 페이지의 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 있음 | `v2/08-web-to-api` | `v2-defect-4` | `v2-fix-4` | 수정함. [보고서](diagnosis/defect-4.md) |
| 5 | Next.js 서버가 신청 취소를 GET 요청으로 받음 | CSRF | `v2/09-web-enroll` | `v2-defect-5` | `v2-fix-5` | 수정함. [보고서](diagnosis/defect-5.md) |
| 6 | 검색어를 SQL 문자열에 이어 붙임 | SQL 인젝션 | `v2/07-enroll-create` | `v2-defect-6` | `v2-fix-6` | 수정함. [보고서](diagnosis/defect-6.md) |
| 7 | Next.js 서버가 신청 메모를 HTML sanitization 없이 출력함 | 저장형 XSS | `v2/09-web-enroll` | `v2-defect-7` | `v2-fix-7` | 수정함. [보고서](diagnosis/defect-7.md) |
| 8 | 신청자를 request body에서 읽음 | IDOR | `v2/07b-enroll-create` | `v2-defect-8` | `v2-fix-8` | 수정함. [보고서](diagnosis/defect-8.md) |

번호는 결함을 정한 순서이고 다루는 순서와 다를 수 있습니다.

## 5. 한계

- 결함 여덟 개는 대표적인 유형이고 전체 목록이 아닙니다. v2는 세션 고정과 로그인 시도 횟수 제한을 다루지 않습니다. API는 refresh token을 폐기하지만 access token은 폐기하지 않습니다. access token은 만료(15분)될 때까지 유효합니다. refresh token을 교체한 응답의 access token도 발급한 때부터 15분 동안 유효합니다([`apps/api/src/auth/token.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/api/src/auth/token.ts#L28) 28행 `exp: Math.floor(nowMs / 1000) + TOKEN_TTL_SECONDS`). 그래서 refresh token의 `expiresAt`이 지난 뒤에도 access token이 유효할 수 있습니다. 그동안 API는 `GET /auth/me`와 `GET /enrollments`에 200으로 응답합니다. 만료된 refresh token과 함께 발급한 CSRF token을 보낸 `POST /auth/verify-csrf`에는 403으로 응답합니다([`apps/api/src/auth/auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/api/src/auth/auth.service.ts#L128) 128행 `where: { userId, csrfTokenHash: hashCsrfToken(csrfToken), revokedAt: null, expiresAt: { gt: new Date() } }`).
- 결함 4만으로는 토큰이 노출되지 않습니다. 공격자가 먼저 이 서비스의 페이지에 스크립트를 삽입해야 합니다(XSS). 공격자가 삽입한 스크립트는 `document.cookie`를 통해 토큰을 읽을 수 있습니다. 스크립트 삽입은 결함 7에서 따로 다룹니다.
- CI는 브라우저를 실행하지 않습니다. 그래서 CI는 웹 로그인 응답의 `Set-Cookie` 헤더에 `HttpOnly` 속성이 있는지만 확인합니다. `document.cookie`를 통해 토큰을 읽을 수 있는지는, 로컬에서 브라우저의 개발자 도구 Console에 `document.cookie`를 입력해 확인했습니다.
- 공격자가 삽입한 스크립트가 `document.cookie`를 통해 access token을 읽는 것은 재현하지 않았습니다. 태그 `v2-defect-4`의 코드에는 결함 7이 없고, 태그 `v2-defect-7`의 코드에는 결함 4를 고친 커밋([`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f))이 포함되어 있습니다. 태그 `v2-defect-7`의 코드로 띄운 Next.js 서버의 수강생 명단 화면에서 브라우저의 개발자 도구 Console에 `document.cookie`를 입력하면 빈 문자열이 나옵니다([결함 7 보고서](diagnosis/defect-7.md) 2절).
- 진단 보고서의 재현은 결함 태그의 코드로 API를 로컬에서 띄워서 했습니다. 결함 4, 결함 5, 결함 7에서는 Next.js 서버도 띄웠습니다. CI도 같은 태그의 코드로 API를 러너 안에서 띄워 재현하고, 결함 4, 결함 5, 결함 7에서는 Next.js 서버도 띄웁니다. 이 저장소는 배포한 환경이 없어서, 로컬과 CI 러너 밖에서는 재현하지 않았습니다.
- v2는 HTTPS를 쓰지 않습니다. 브라우저와 Next.js 서버 사이, Next.js 서버와 API 사이(구간 2), API와 DB 사이(구간 3)의 패킷은 암호화되지 않습니다.
- Next.js 서버는 쿠키의 `Secure` 속성을 `secure: process.env.COOKIE_SECURE === 'true'`로 정합니다([`apps/web/lib/session.ts` 31행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/apps/web/lib/session.ts#L31)과 [39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/apps/web/lib/session.ts#L39)). [`apps/web/.env.example` 7행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/apps/web/.env.example#L7)의 값은 `COOKIE_SECURE=false`이고, 패킷 캡처 스크립트와 재현 스크립트도 `false`로 Next.js 서버를 띄웁니다. 그래서 로컬과 CI에서는 `session`, `refresh`, `csrf` 쿠키에 `Secure` 속성이 없습니다.
- 구간 2의 패킷에는 로그인에 쓴 비밀번호, access token, refresh token이 평문으로 포함됩니다. CI의 `packet-capture` job이 [`.github/scripts/packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/.github/scripts/packet-capture.mjs)로 패킷을 캡처해 값이 포함된 횟수를 셉니다. 구간 2의 기대한 결과는 세 값이 각각 1회 이상입니다([190행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/.github/scripts/packet-capture.mjs#L190)).
- 구간 3의 기대한 결과는 refresh token 0회, refresh token의 SHA-256 해시(hex) 1회 이상, 로그인에 쓴 비밀번호 0회, access token 0회입니다([191행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/.github/scripts/packet-capture.mjs#L191)). 전화번호는 두 구간 모두 횟수만 출력하고 판정하는 조건에 넣지 않았습니다.
- 브라우저와 Next.js 서버 사이의 패킷은 캡처하지 않았습니다.
