# 2. 인증·인가 설계와 구현

> 위협은 1.3의 번호(S1~S4)로, 보안 문제는 1.2의 번호(①~⑥)로 참조한다.\
> 코드의 링크와 행 번호는 커밋 `2bed67a`를 기준으로 한다. 이 장에는 접근통제의 구조와 코드의 위치를 적고, 테스트의 건수와 실행 결과는 4장에, 결함의 재현과 조치는 3장에 적는다.

## 설계 개요

**API는 모든 요청을 인증 Guard와 인가 Guard로 확인한다(완전한 중재, complete mediation).** Guard 두 개는 전역으로 등록했고, 확인을 건너뛰는 요청은 `@Public`을 붙인 핸들러의 요청뿐이다(2.2).

**인가의 원칙은 기본 거부(default-deny)와 최소 권한이다.** `can()`은 허용 규칙에 해당하는 요청에만 `true`를 반환하고, 규칙은 역할마다 필요한 행위와 대상만 허용한다(2.3).

**access token의 서명 키는 API에만 두고, 신청 데이터의 무결성은 API와 DB가 함께 지킨다.** API는 신청자를 access token의 사용자로 정하고, 정원은 행 잠금(`SELECT ... FOR UPDATE`)과 고유 제약 조건으로 지킨다(2.4~2.6).

## 2.1 설계 요구사항과 구현의 대응 **[직접 구현·검증]**

**1.1의 설계 요구사항 네 가지는 코드 네 곳에 대응한다.**

| 설계 요구사항(1.1) | 구현한 코드 | 위협 | 절 |
|---|---|---|---|
| 인증과 인가는 API가 한다 | [`app.module.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/app.module.ts#L18-L19) 18~19행에서 인증 Guard와 인가 Guard를 `APP_GUARD`로 등록한다 | S1, S2 | 2.2 |
| 역할 규칙(RBAC)과 속성 규칙(ABAC)을 한 함수에서 판단한다 | [`policy.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/policy.ts#L26) 26행의 `can()`이 판단한다 | S2 | 2.3 |
| 쿠키의 속성을 정한다 | Next.js 서버는 [`session.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/lib/session.ts#L31) 31행의 `httpOnly: true, sameSite: 'lax'`로 쿠키를 설정한다 | S3 | 2.4 |
| 새 경로는 따로 허용하기 전까지 거부한다 | 인가 Guard는 [`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/authz.guard.ts#L37) 37행에서 `@Authorize`가 붙지 않은 핸들러의 요청에 403으로 응답한다 | S1 | 2.2 |

Next.js 서버가 상태를 변경하는 요청에서 하는 확인(`Origin` 헤더, `Content-Type` 헤더, CSRF token)은 3장의 결함 5에서 적는다.

**[실무 경험]** 중소 규모 IT 기업(B)에서 선임이 구성한 배포 체계 위에서 컨테이너 기반 MSA와 서버리스 API를 개발·배포했고, 그 환경에는 서비스 간 토큰 인증이 있었다(1.4). 이 저장소에서는 인증(누가 보낸 요청인가)과 인가(그 요청이 어떤 데이터에 접근해도 되는가)를 서로 다른 Guard에 두고, 인가 판단을 `policy.ts` 한 파일에 모았다.

## 2.2 시행: 전역으로 등록한 Guard 두 개 **[직접 구현·검증]**

**인증 Guard와 인가 Guard는 모든 경로에 적용되고, `@Public`이 붙지 않은 핸들러의 요청은 두 Guard를 모두 통과해야 핸들러가 실행된다.** 전역으로 등록한 Guard 두 개로 ①(인증·인가가 적용되지 않은 경로)과 S1, S2에 대응한다.

![그림 2. API가 요청 하나를 처리하는 순서](diagrams/02_request_flow.svg)

*그림 2. API는 요청마다 공개 경로 여부, access token, 핸들러에 적힌 행위, 대상, 권한을 차례로 확인한다. 한 단계에서 거부한 요청은 핸들러를 실행하지 않고 401, 403, 404로 응답한다.*

| 순서 | 확인하는 코드 | 확인하는 내용 | 거부 응답 |
|---|---|---|---|
| 1 | [`is-public.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/is-public.ts#L7-L10) 7~10행의 `isPublic()` | 핸들러나 컨트롤러에 `@Public`이 붙어 있으면 인증 Guard(19행)와 인가 Guard(27행)가 `true`를 반환한다. `isPublic()`은 요청의 주소를 비교하지 않는다 | 없음 |
| 2 | [`auth.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.guard.ts#L23-L29) 23~29행 | `Authorization` 헤더의 access token을 `authenticate(token)`으로 검증하고 `req.user = user`를 실행한다 | 401 |
| 3 | [`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/authz.guard.ts#L33-L37) 33~37행 | 핸들러에 `@Authorize`로 적은 행위를 읽는다. 없으면 `if (!rule) throw new ForbiddenException();`을 실행한다 | 403 |
| 4 | [`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/authz.guard.ts#L39-L57) 39~57행 | `@Authorize`의 `resource`가 `'enrollment'`나 `'course'`이면 경로의 `:id`로 DB에서 신청이나 강의를 조회한다 | 404 |
| 5 | [`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/authz.guard.ts#L59-L62) 59~62행 | `can(user, rule.action, resource)`을 호출하고, `can()`의 결과를 `req.authz`에 기록한다 | 403 |

인증 Guard는 `Authorization` 헤더가 없는 요청, 형식이 잘못된 헤더, 서명이 맞지 않는 access token, 만료된 access token, 존재하지 않는 사용자의 access token을 구분하지 않고 모두 401로 응답한다. 그래서 공격자는 응답으로 본인이 보낸 access token이 어느 확인까지 통과했는지 알 수 없다(S1).

**기본 거부는 두 단계에 있다.** 공개 경로가 아닌 핸들러의 요청은 access token이 없으면 2단계에서 401을 받고, 로그인한 사용자의 요청이라도 핸들러에 `@Authorize`가 없으면 3단계에서 403을 받는다. 2bed67a의 API에서 공개 경로는 6개(`GET /health/live`, `GET /health/ready`, `POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `GET /courses`)이고, 공개 경로가 아닌 핸들러 8개에는 모두 `@Authorize`가 붙어 있다.

![그림 3. Guard를 컨트롤러마다 붙이는 방식과 전역으로 등록하는 방식](diagrams/02_guard_scope.svg)

*그림 3. 위는 결함 태그 `v2-defect-1`의 코드이고 아래는 수정 태그 `v2-fix-1`의 코드다. 컨트롤러마다 `@UseGuards`를 붙이는 방식에서는 `@UseGuards`를 붙이지 않은 관리자 컨트롤러의 요청이 Guard를 지나지 않고 핸들러에 전달된다(빨간색 화살표). 전역으로 등록하면 새로 추가한 컨트롤러의 요청도 Guard를 지난다.*

`v2-defect-1`의 코드에서 `@UseGuards(AuthGuard, AuthzGuard)`는 [`auth.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/auth/auth.controller.ts#L10) 10행과 [`enrollments.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/enrollments.controller.ts#L8) 8행에만 있었고, [`admin.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts)에는 없었다. `v2-fix-1`은 [`app.module.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-1/apps/api/src/app.module.ts#L17-L18) 17~18행에 `APP_GUARD` 두 개를 등록했다. 2bed67a의 `apps/api/src`에는 `@UseGuards`가 없다. 결함 1의 재현 결과와 조치는 3장에 적는다.

Guard를 전역으로 등록한 대신 공개 경로는 두 곳에 적어야 한다. 공개 경로를 추가하려면 핸들러에 `@Public`을 붙이고, [`guard-coverage.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/guard-coverage.test.mjs#L9) 9행의 `PUBLIC_ROUTES`에도 경로를 적어야 한다. `PUBLIC_ROUTES`에 적지 않은 경로가 access token 없는 요청에 401이 아닌 상태 코드로 응답하면 같은 파일 37행의 테스트가 실패한다(4장).

## 2.3 판단: `policy.ts`의 `can()`과 `enrollmentScope()` **[직접 구현·검증]**

**`can()`은 허용 규칙에 해당하는 요청에만 `true`를 반환하고, 그 밖의 요청에는 `false`를 반환한다.** 인가 판단은 [`policy.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/policy.ts#L26-L59) 한 파일에만 있다. 핸들러와 서비스에는 역할을 비교하는 식을 두지 않았다(S2).

| 행위 | API의 경로 | 규칙 | `can()`이 허용하는 조건 |
|---|---|---|---|
| `self:read` | `GET /auth/me` | 역할 | 역할이 `student`, `instructor`, `admin` 가운데 하나다(28행) |
| `csrf:verify` | `POST /auth/verify-csrf` | 역할 | 위와 같다 |
| `enrollment:list` | `GET /enrollments` | 역할 | 위와 같다. 목록에 포함할 신청은 `enrollmentScope()`가 정한다 |
| `admin:read` | `GET /admin/enrollments` | 역할 | `user.role === 'admin'`(36행) |
| `enrollment:create` | `POST /enrollments` | 역할 | `user.role === 'student'`(45행) |
| `enrollment:read` | `GET /enrollments/:id` | 역할 + 속성 | 관리자이거나, 학생이고 `resource.ownerId === user.id`(40행)이거나, 강사이고 `resource.instructorId === user.id`(41행)다 |
| `enrollment:cancel` | `DELETE /enrollments/:id` | 역할 + 속성 | 관리자이거나 `user.role === 'student' && resource.ownerId === user.id`(50행)다 |
| `roster:read` | `GET /courses/:id/enrollments` | 역할 + 속성 | 관리자이거나 `user.role === 'instructor' && resource.instructorId === user.id`(55행)다 |

**기본 거부는 `can()`의 세 곳에 있다.** `can()`은 사용자가 없는 요청(27행 `if (!user) return false;`), 역할이 세 가지가 아닌 사용자의 요청(28행), 규칙에 없는 행위(56~57행 `default: return false;`)에 `false`를 반환한다. 속성 규칙이 있는 행위는 대상 없이 호출해도 관리자가 아니면 `false`를 반환한다(39행, 49행, 54행 `if (!resource) return false;`).

**규칙은 최소 권한을 따른다.** 학생은 본인의 신청만 조회하고 취소한다. 강사는 담당 강의의 신청을 조회만 하고 취소하지 못한다. 수강생 명단에는 수강생 전원의 전화번호가 들어 있으므로 `roster:read`는 학생의 요청을 허용하지 않는다. 강사와 관리자는 신청을 생성하지 못한다.

**목록의 범위는 `enrollmentScope()`가 DB 쿼리의 조건으로 정한다.** [`policy.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/policy.ts#L66-L77) 66~77행의 `enrollmentScope()`는 학생에게 `{ userId: user.id }`를, 강사에게 `{ course: { instructorId: user.id } }`를, 관리자에게 `{}`를 반환한다. [`enrollments.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/enrollments/enrollments.service.ts#L17-L21) 17~21행의 `listFor()`는 이 값을 `findMany`의 `where`에 넣고, `null`이면 빈 배열을 반환한다. `can()`의 `enrollment:read` 규칙과 `enrollmentScope()`는 서로 다른 함수이므로, [`permission-matrix.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/permission-matrix.test.mjs#L47) 47행의 테스트가 사용자마다 목록에 포함된 신청과 한 건 조회가 허용되는 신청이 같은지 확인한다.

`can()`과 Guard 두 개는 NIST SP 800-207의 구성 요소에 아래와 같이 대응한다.

| 구성 요소 | 이 저장소의 코드 | 하는 일 |
|---|---|---|
| 판단(PE) | `policy.ts`의 `can()` | 인가 Guard가 전달한 값만으로 허용 여부를 반환한다. DB를 조회하지 않고 요청 객체를 읽지 않는다 |
| 시행 지점(PEP) | 인증 Guard, 인가 Guard | `can()`에 전달하는 값을 모으고, `can()`이 `false`를 반환한 요청에 403으로 응답한다 |

인가 Guard가 `can()`에 전달하는 값은 세 가지다. 주체(`user`)는 인증 Guard가 DB에서 읽은 사용자의 `id`와 `role`이다. 행위(`action`)는 핸들러의 `@Authorize`에 적은 값이다. 객체(`resource`)는 인가 Guard가 DB에서 읽은 신청자의 id(`ownerId`)와 담당 강사의 id(`instructorId`)다. 인가 Guard는 세 값 가운데 어느 것도 클라이언트가 보낸 값을 그대로 쓰지 않는다. `can()`은 DB 없이 호출할 수 있으므로 [`policy.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/policy.test.mjs#L61-L63)는 빌드한 `can()`을 직접 호출한다.

## 2.4 access token: API만 발급하고 검증한다 **[직접 구현·검증]**

**서명 키는 API에만 있고, Next.js 서버는 access token을 쿠키로 설정하고 API에 전달만 한다.** Next.js 서버가 침해돼도 공격자는 access token을 위조할 수 없다(S1, S3).

![그림 4. 로그인과 로그인한 뒤의 요청에서 주고받는 값](diagrams/02_token_flow.svg)

*그림 4. Next.js 서버는 아이디와 비밀번호를 직접 확인하지 않고 API에 전달하고, API가 발급한 access token, refresh token, CSRF token을 `HttpOnly` 쿠키로 설정한다. 로그인한 뒤의 요청에서는 API가 access token의 서명과 만료를 확인하고 권한을 판단한다.*

access token은 JWT(HS256) 형식이고 API가 `node:crypto`의 `createHmac`과 `timingSafeEqual`로 발급하고 검증한다([`token.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/token.ts#L36-L62)). `verifyToken()`은 아래 순서로 확인하고, 하나라도 맞지 않으면 `null`을 반환한다.

| 순서 | 행 | 확인하는 내용 |
|---|---|---|
| 1 | 37~40행 | access token이 `.`으로 나눈 세 부분이고 빈 부분이 없다 |
| 2 | 47~49행 | 서명을 HMAC-SHA256으로 다시 계산해 `timingSafeEqual`로 비교한다. 헤더의 `alg`와 관계없이 HMAC-SHA256으로만 계산한다 |
| 3 | 51~53행 | 헤더가 `alg: 'HS256'`, `typ: 'JWT'`다 |
| 4 | 55~59행 | 페이로드의 `sub`가 빈 문자열이 아닌 문자열이고 `exp`가 정수다 |
| 5 | 60행 | `exp`가 지금 시각보다 뒤다 |

서명을 먼저 확인하므로 `verifyToken()`은 서명이 맞지 않는 access token의 헤더와 페이로드를 `JSON.parse`하지 않는다. 서명이 맞으면 `verifyToken()`은 페이로드의 `sub`가 발급된 뒤에 바뀌지 않았다고 판단한다(무결성). 페이로드는 암호화하지 않으므로 기밀성이 없고, 그래서 `sub`와 `exp`만 포함한다. 역할은 페이로드에 포함하지 않는다. [`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L158-L162) 158~162행의 `authenticate()`가 요청마다 `sub`로 DB에서 사용자의 `id`와 `role`을 읽으므로, 역할을 변경하거나 계정을 삭제하면 같은 access token의 다음 요청부터 반영된다.

Next.js 서버는 access token을 `session` 쿠키에 `httpOnly: true`, `sameSite: 'lax'`로 설정하고([`session.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/lib/session.ts#L31-L33) 31~33행), 요청마다 쿠키의 access token을 `Authorization` 헤더에 넣어 API에 보낸다([`api.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/lib/api.ts#L27) 27행). `httpOnly` 쿠키는 페이지의 스크립트가 `document.cookie`를 통해 읽을 수 없다(④, S3). `httpOnly`가 없던 결함 4의 재현과 조치는 3장에 적는다.

| 정한 것 | 고른 것 | 채택하지 않은 대안 | 대가 |
|---|---|---|---|
| 발급하고 검증하는 곳 | API가 발급하고 검증한다. 서명 키는 API에만 둔다 | Next.js 서버가 세션을 발급하고 API에는 Next.js 서버가 서명한 access token을 보낸다. 이 방식에서는 Next.js 서버가 침해되면 공격자가 Next.js 서버의 서명 키로 임의의 사용자를 사칭할 수 있다 | 유출된 access token은 만료(15분)까지 유효하다. API는 요청을 보낸 쪽이 Next.js 서버인지 확인하지 않는다 |
| 서명 알고리즘 | HS256(대칭 키). 발급과 검증을 모두 API가 한다 | RS256(비대칭 키). 발급하는 서버와 검증하는 서비스가 서로 다르면 필요하다 | `verifyToken()`은 HS256이 아닌 알고리즘과 서명 키의 교체를 지원하지 않는다 |
| 구현 | `node:crypto`로 직접 구현한다 | JWT 라이브러리. lock 파일에 추가되는 패키지는 `jose` 1개, `jsonwebtoken` 15개, `@nestjs/jwt` 38개다 | JWT 라이브러리가 하는 확인을 `verifyToken()`이 직접 한다 |
| access token의 폐기 | API에 세션 저장소를 두지 않고, access token을 폐기하지 않는다 | — | 사용자가 로그아웃해도 이미 발급한 access token은 만료(15분)까지 유효하다 |

표의 첫째 행부터 셋째 행까지와 넷째 행의 "세션 저장소를 두지 않는다"는 `docs/decisions.md` 2번 결정에 기록한 내용이다. 만료 시간 15분은 [`token.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/token.ts#L7) 7행의 `TOKEN_TTL_SECONDS = 15 * 60`에 있다. 넷째 행의 대가(로그아웃한 뒤에도 access token이 만료까지 유효하다)는 `docs/v2-defects.md` 5절과 [`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L112-L122) 112~122행의 `logout()`에서 확인했다. `logout()`은 `familyId`가 같은 refresh token만 폐기하고 access token은 폐기하지 않는다. API는 access token을 15분 뒤에 만료시키므로, 사용자가 다시 로그인하지 않고 새 access token을 받도록 refresh token을 함께 발급한다(2.5).

## 2.5 refresh token: 교체, 재사용 탐지, 유예 시간 **[직접 구현·검증]**

**API는 refresh token을 받을 때마다 교체하고, 폐기된 refresh token을 받으면 `familyId`가 같은 refresh token을 모두 폐기한다.** 공격자가 refresh token을 얻어 사용자를 사칭하는 위협(S3)에 대응한다.

![그림 5. API가 POST /auth/refresh로 받은 refresh token의 상태에 따라 하는 일](diagrams/02_refresh_rotation.svg)

*그림 5. API는 DB에 해시가 없는 refresh token, 폐기된 refresh token, 만료된 refresh token에 모두 401로 응답한다. 폐기된 refresh token이 교체한 지 30초가 지난 뒤에 오면 API는 같은 로그인에서 발급한 refresh token을 모두 폐기한다.*

| 정한 것 | 구현 | 코드(2bed67a) |
|---|---|---|
| 형식 | `randomBytes(32)`를 base64url로 인코딩한 43자의 문자열이다. JWT가 아니다 | [`refresh-token.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/refresh-token.ts#L11-L13) 11~13행 |
| 저장(기밀성) | API는 DB에 SHA-256 해시만 저장한다. `refresh_tokens` 행을 읽은 사람은 `tokenHash`로 refresh token의 값을 계산할 수 없다 | 같은 파일 15~17행 |
| 수명 | 로그인한 시각부터 7일이다. 교체로 발급한 refresh token은 이전 refresh token의 `expiresAt`을 그대로 쓴다 | 같은 파일 6행, [`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L92) 92행 |
| 교체 | 트랜잭션 하나로 요청에 포함된 refresh token을 폐기하고 새 refresh token의 해시를 저장한다. 폐기하는 `UPDATE`에는 `"revokedAt" IS NULL` 조건이 있다 | [`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L81-L96) 81~96행 |
| 재사용 탐지 | `revokeFamilyIfActive()`는 `familyId`가 같은 refresh token 가운데 폐기되지 않고 만료되지 않은 것이 있으면 `familyId`가 같은 refresh token을 모두 폐기한다 | 같은 파일 144~154행 |
| 유예 시간 | `inRotationGrace()`가 `"rotatedAt" > now() - make_interval(secs => ${ROTATION_GRACE_SECONDS})`로 비교한다. 값은 30이다 | 같은 파일 135~138행, `refresh-token.ts` 9행 |

`familyId`는 API가 로그인 요청 하나마다 `randomUUID()`로 만드는 값이다(`auth.service.ts` 48행). 교체로 발급한 refresh token은 이전 refresh token과 `familyId`가 같다(89행).

**유예 시간은 정상 사용자의 동시 요청을 재사용으로 판단하지 않으려고 두었다.** 브라우저의 탭 두 개가 같은 `refresh` 쿠키로 동시에 요청하면, API는 한 요청에서 refresh token을 교체하고 나머지 요청에서는 방금 폐기한 refresh token을 받는다. 유예 시간이 없으면 API는 나머지 요청을 재사용으로 판단하고, 교체로 발급한 새 refresh token까지 폐기한다. 그래서 API는 교체한 지 30초가 지나지 않은 이전 refresh token을 받으면 어떤 refresh token도 폐기하지 않고 401로만 응답한다(74행, 100행 `if (!(await this.inRotationGrace(row.id))) await this.revokeFamilyIfActive(row, nowMs);`). 새 refresh token은 발급하지 않는다. 교체한 시각의 기록과 비교에는 모두 DB의 `now()`를 쓴다.

같은 refresh token이 포함된 요청 두 개가 동시에 오면 `UPDATE`의 `count`가 1인 요청은 하나뿐이다(84~85행). API는 `count`가 0인 요청을 폐기된 refresh token이 포함된 요청과 똑같이 처리한다(99~102행).

유예 시간을 두면서 두 가지를 감수했다. 공격자가 훔친 refresh token을 교체한 지 30초 안에 보내면 API는 401로 응답하지만 재사용으로 판단하지 않는다. 탭 두 개가 동시에 요청하면 401을 받은 탭은 `/login`으로 이동한다(`docs/decisions.md` 13번 결정).

| 확인하는 내용 | 테스트(2bed67a) |
|---|---|
| API는 유예 시간이 지난 뒤에 폐기된 refresh token을 받으면 같은 `familyId`의 refresh token을 모두 폐기하고, 같은 사용자의 다른 `familyId`와 다른 사용자의 refresh token은 폐기하지 않는다 | [`refresh-token.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/refresh-token.test.mjs#L163) 163행 |
| API는 같은 refresh token을 보낸 요청 두 개를 동시에 받으면 한 요청에만 200으로 응답하고, 그 응답으로 발급한 refresh token은 폐기하지 않는다(5회 반복) | 같은 파일 204행 |
| API는 교체한 지 30초가 지나지 않은 이전 refresh token에 401로만 응답하고, 30초가 지난 뒤에 받으면 같은 `familyId`의 refresh token을 모두 폐기한다 | 같은 파일 214행 |
| Next.js 서버는 API가 401로 응답해도 `refresh` 쿠키를 삭제하지 않는다 | [`refresh.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/refresh.test.mjs#L63) 63행 |

214행의 테스트는 30초를 기다리지 않고 DB의 `rotatedAt`을 31초 앞으로 옮긴다(같은 파일 93~95행의 `passGrace()`).

## 2.6 신청 데이터의 무결성: 신청자와 정원 **[직접 구현·검증]**

**API는 신청자를 access token의 사용자로 정하고, 정원은 강의 행의 행 잠금(`SELECT ... FOR UPDATE`)으로 지킨다.** 보호 대상인 신청 데이터의 무결성(1.3)을 API와 DB의 통제를 겹쳐서 지킨다(심층 방어, defense in depth).

| 지키는 것 | 첫째 통제 | 둘째 통제 |
|---|---|---|
| 신청자(S2, ③) | 신청 생성의 DTO에는 `userId`가 없다. 전역 `ValidationPipe`의 `forbidNonWhitelisted: true`가 선언하지 않은 필드가 포함된 요청에 400으로 응답한다([`app.module.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/app.module.ts#L23) 23행) | 핸들러는 신청자를 `user.id`로 정한다([`enrollments.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/enrollments/enrollments.controller.ts#L28) 28행 `this.enrollments.create(user.id, body.courseId, body.phone, body.memo)`). `user`는 인증 Guard가 `authenticate(token)`으로 확인한 사용자다 |
| 정원 | 강의 행에 행 잠금을 걸고, 같은 트랜잭션에서 신청 수를 세고 삽입한다([`enrollments.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/enrollments/enrollments.service.ts#L33-L41) 33~41행) | — |
| 중복 신청 | — | DB의 `(userId, courseId)` 고유 제약 조건이 둘째 신청을 저장하지 않는다([`schema.prisma`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/prisma/schema.prisma#L60) 60행). API는 Prisma의 `P2002` 오류를 409로 바꿔 응답한다(`enrollments.service.ts` 44행) |

신청자를 request body의 `userId`로 정한 결함 8(IDOR)의 재현과 조치는 3장에 적는다. Next.js 서버의 입력 처리(메모의 HTML sanitization)도 3장에 적는다.

**정원 확인을 "신청 수를 조회하고, 정원보다 적으면 삽입한다"로만 구현하면 동시에 온 요청 두 개가 모두 삽입 전의 신청 수를 조회한다.** 아래 표는 정원이 1명이고 신청이 없는 강의에 요청 A와 요청 B가 동시에 온 경우다(`docs/decisions.md` 11번 결정).

| 순서 | 행 잠금 없음: 요청 A | 행 잠금 없음: 요청 B | 행 잠금 있음: 요청 A | 행 잠금 있음: 요청 B |
|---|---|---|---|---|
| 1 | 신청 수 조회: 0명 | | 강의 행에 행 잠금 | |
| 2 | | 신청 수 조회: 0명 | 신청 수 조회: 0명 | 행 잠금 대기 |
| 3 | 삽입 | | 삽입, 커밋 | 행 잠금 대기 |
| 4 | | 삽입 | | 강의 행에 행 잠금, 신청 수 조회: 1명 |
| 5 | | | | 409로 응답 |
| 결과 | 정원이 1명인 강의에 2명이 신청된다 | | 정원이 1명인 강의에 1명만 신청된다 | |

| 정한 것 | 내용 |
|---|---|
| 고른 것 | `SELECT capacity FROM courses WHERE id = ${courseId} FOR UPDATE`(`enrollments.service.ts` 34~35행). 행 잠금, 신청 수 조회(38행), 삽입(40행)을 트랜잭션 하나로 실행한다 |
| 고른 이유 | 처리 순서가 코드에 그대로 적혀 있다. 신청 수를 한 곳에만 저장한다. 행 잠금은 DB에 있으므로 API 인스턴스가 여러 개여도 적용된다 |
| 채택하지 않은 대안 | 버전 번호로 충돌을 감지하고 재시도하는 방식, 트랜잭션 격리 수준 SERIALIZABLE과 재시도, 신청 수 컬럼과 조건부 `UPDATE`. 세 대안은 구현하지 않았다 |
| 대가 | 같은 강의에 온 신청 요청은 한 번에 하나씩 처리된다. 부하 테스트는 하지 않았다 |

[`enrollments-write.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/enrollments-write.test.mjs#L164-L173) 164~173행의 테스트는 정원이 1명인 강의(`c3`)에 학생 4명이 동시에 신청하는 요청을 10회 반복한다. 회마다 상태 코드가 201이 1건, 409가 3건이고 DB에 저장된 신청이 1건이어야 테스트가 통과한다. 같은 파일 175~183행의 테스트는 같은 학생이 같은 강의를 동시에 4번 신청하는 요청을 10회 반복하고 같은 조건을 확인한다. 신청자에 대해서는 같은 파일 185행(request body에 `userId`가 있으면 본인의 id여도 400), 200행, 208행, 216행의 테스트가 요청한 사람이 아닌 사용자의 이름으로 신청되지 않는지를 DB에서 확인한다.

## 2.7 한계

**이 장의 구조에서 테스트하지 않았거나 구현하지 않은 것은 아홉 가지다.**

| 항목 | 사실 |
|---|---|
| `authz.guard.ts` 37행 | `@Authorize`가 붙지 않은 핸들러의 요청에 403으로 응답하는지 확인하는 테스트가 없다. 2bed67a에서 공개 경로가 아닌 핸들러 8개에 모두 `@Authorize`가 붙어 있어서, 테스트가 보내는 요청은 37행의 `throw`를 실행하지 않는다 |
| 유예 시간(30초)의 측정 | 브라우저로 한 측정의 스크립트와 결과 파일이 저장소에 없다. 측정은 재사용 탐지가 `userId`가 같은 refresh token을 모두 폐기하던 코드로 했고, 폐기하는 범위를 `familyId`로 바꾼 뒤에는 브라우저로 다시 측정하지 않았다(`docs/decisions.md` 13번 결정) |
| 재사용 탐지의 범위 | API는 `familyId`가 같은 refresh token만 폐기한다. 공격자가 같은 사용자의 다른 로그인에서 발급된 refresh token을 가지고 있으면, 재사용이 탐지된 뒤에도 그 refresh token의 `expiresAt`까지 교체할 수 있다 |
| access token의 폐기 | API는 access token을 폐기하지 않는다. 유출된 access token과 로그아웃한 사용자의 access token은 만료(15분)까지 유효하다. API가 요청마다 확인하는 것은 서명, 만료, DB의 사용자와 역할이다 |
| 요청을 보낸 쪽의 확인 | API는 요청을 보낸 쪽이 Next.js 서버인지 확인하지 않는다. v2의 API와 DB에는 네트워크 정책을 적용하지 않았다(1.5). 이 장의 심층 방어는 애플리케이션 계층 안의 통제에만 해당한다 |
| 서명 키 | `verifyToken()`은 서명 키의 교체와 HS256이 아닌 알고리즘을 지원하지 않는다 |
| 공개 경로의 관리 | 공개 경로는 `@Public`과 테스트의 `PUBLIC_ROUTES` 두 곳에 적는다. 핸들러에 `@Public`을 붙이고 `PUBLIC_ROUTES`에도 같은 경로를 적으면 테스트는 통과한다. 그 경로를 공개해도 되는지는 테스트가 판단하지 않는다 |
| 404와 403의 순서 | 인가 Guard는 대상을 DB에서 먼저 조회해 404로 응답하고(49행, 55행), 그 뒤에 `can()`을 호출한다(59행). 로그인한 사용자는 응답이 404인지 403인지로 신청 id와 강의 id가 존재하는지 알 수 있다 |
| DB 계정의 권한 | 최소 권한은 `can()`의 규칙에만 적용했다. API가 DB에 접속하는 계정은 모든 테이블을 조회할 수 있다(`docs/diagnosis/defect-6.md`) |
