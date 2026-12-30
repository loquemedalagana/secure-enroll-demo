# 3. 결함 재현과 조치

> 라벨 범례 — **[실무 경험]** 과거 프로젝트에서 직접 구축·운영한 내용 / **[직접 구현·검증]** 이 저장소에 구현하고 로컬과 GitHub Actions에서 직접 실행해 확인한 내용 / **[설계 제안]** 구현하지 않고 설계로만 적은 내용\
> 위협은 1.3의 번호(S1~S4)로, 보안 문제는 1.2의 번호(①~⑥)로 참조한다. 결함이 있는 코드는 결함 태그(`v2-defect-N`)를, 수정한 코드는 수정 태그(`v2-fix-N`)를, 그 밖의 코드는 커밋 `2bed67a`를 기준으로 링크와 행 번호를 적는다.

## 재현과 조치 개요

**결함 여덟 개는 모두 이 저장소의 코드에 직접 넣었고, 결함마다 결함 태그와 수정 태그를 붙였다.** 공개된 CVE를 재현하는 코드와 취약한 버전의 의존성은 쓰지 않았다(3.1).

**`defects` 워크플로는 결함마다 결함 태그의 코드와 수정 태그의 코드를 각각 띄워 재현하고, 수정 태그의 테스트가 결함 태그의 코드에서 실패하는지 확인한다.** 커밋 `2bed67a`의 실행에서 job 8개가 모두 통과했다(3.2).

**서버 인가(결함 1, 결함 2), 브라우저가 자동으로 넣는 쿠키(결함 5), 저장된 HTML의 출력(결함 7)은 원인 코드, 재현 결과, 조치 방안의 비교를 적고, 나머지 결함은 표로 정리한다(3.3~3.6).** 결함 4, 결함 5, 결함 7에는 로컬 브라우저의 캡처를 함께 넣었다.

## 3.1 결함 여덟 개 **[직접 구현·검증]**

**결함 여덟 개는 1.2의 ①, ③, ④, ⑤에 해당한다.** 아래 표에는 결함(원인 코드)과 취약점(그 결과)을 나눠 적었다. 원인 코드의 링크는 결함 태그의 코드로 연결된다.

| 결함 | 결함(원인 코드) | 취약점 | 위협 · 문제 | 분류 | 위험도 | 조치 |
|---|---|---|---|---|---|---|
| 1 | 관리자 컨트롤러에 `@UseGuards`가 없다([`admin.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts#L5) 5행) | 인증 누락. API가 `Authorization` 헤더 없는 `GET /admin/enrollments` 요청에 200으로 응답한다 | S1 · ① | A07 / CWE-306 | 높음 | 인증 Guard와 인가 Guard를 `APP_GUARD`로 등록했다 |
| 2 | `isPublic()`이 주소가 `/courses`로 시작하는 요청에 `true`를 반환한다([`is-public.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/auth/is-public.ts#L15) 15행) | 인증 누락. API가 `Authorization` 헤더 없는 `GET /courses/:id/enrollments` 요청에 200으로 응답한다 | S1 · ① | A07 / CWE-306 | 높음 | `isPublic()`이 핸들러와 컨트롤러의 `@Public`만 확인한다 |
| 3 | 로그인 핸들러와 인증 Guard에 `console.log`가 남아 있다([`auth.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.controller.ts#L18) 18행, [`auth.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.guard.ts#L22) 22행) | API가 비밀번호와 access token을 서버 로그에 기록한다 | S4 · ⑤ | A09 / CWE-532 | 중간 | `console.log` 두 줄을 삭제하고, 요청 로그에 포함하는 필드를 타입 하나에만 적었다 |
| 4 | Next.js 서버가 `session` 쿠키의 옵션에 `httpOnly`를 지정하지 않는다([`login/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/app/api/login/route.ts#L50-L55) 50~55행) | 페이지의 스크립트가 `document.cookie`를 통해 access token을 읽을 수 있다 | S3 · ④ | A02 / CWE-1004 | 중간 | 쿠키 옵션에 `httpOnly: true`를 추가했다 |
| 5 | Next.js 서버가 신청 취소를 `GET /api/enrollments/:id/cancel`로 받는다([`cancel/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8) 8행) | CSRF. 학생이 공격자가 만든 사이트의 링크를 누르면 학생의 신청이 취소된다 | S3 · ④ | A01 / CWE-352 | 중간 | 신청 취소를 `DELETE`로 받고 `Origin` 헤더와 CSRF token을 확인한다 |
| 6 | 강의 검색이 검색어를 SQL 문자열에 이어 붙인다([`courses.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.service.ts#L18-L20) 18~20행의 `$queryRawUnsafe`) | SQL 인젝션. 공격자가 `Authorization` 헤더 없는 `GET /courses?q=` 요청으로 `users` 테이블과 `enrollments` 테이블을 조회할 수 있다 | S1 · ③ | A05 / CWE-89 | 높음 | 검색어를 prepared statement의 플레이스홀더의 값으로 보낸다 |
| 7 | 수강생 명단 화면이 신청 메모를 sanitize하지 않고 `dangerouslySetInnerHTML`로 출력한다([`page.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L33) 33행) | 저장형 XSS. 공격자가 신청 메모에 삽입한 스크립트가 강사나 관리자의 브라우저에서 실행된다 | S3 · ③ | A05 / CWE-79 | 중간 | 메모를 허용 목록(allow-list)으로 sanitize한 뒤에 출력한다 |
| 8 | 신청 생성 핸들러가 신청자를 request body의 `userId` 필드로 정한다([`enrollments.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/enrollments.controller.ts#L24) 24행) | IDOR. 로그인한 학생이 본인이 아닌 사용자의 이름으로 신청할 수 있다 | S2 · ③ | A01 / CWE-639 | 높음 | 신청자를 `user.id`로 정하고 DTO에서 `userId`를 삭제했다 |

분류는 OWASP Top 10 2025와 CWE의 번호이다. 위험도는 전제 조건과 피해 범위를 함께 보고 정했다. 기준표와 조치 우선순위는 `docs/v2-defects.md` 3절에, 결함별 근거는 진단 보고서(`docs/diagnosis/defect-N.md`) 1절에 있다.

결함을 만드는 데 공개된 CVE를 재현하는 코드와 취약한 버전의 의존성은 쓰지 않았다. 저장소의 규칙으로 정했기 때문이다(1.6). 결함 7의 메모 입력 칸도 rich text editor 라이브러리를 추가하지 않고 `contenteditable` 속성으로 만들었다(3.5).

## 3.2 기록 절차와 `defects` 워크플로 **[직접 구현·검증]**

**결함 하나는 네 단계로 기록했고, `defects` 워크플로는 `main`에 푸시한 커밋과 `main`으로 가는 PR마다 결함 여덟 개의 재현과 조치를 다시 확인한다.**

| 순서 | 하는 일 | 남기는 것 |
|---|---|---|
| 1 | 기능을 결함이 있는 채로 구현한다 | 결함 태그 `v2-defect-N` |
| 2 | 결함 태그의 코드로 API를 로컬에서 띄우고 재현 요청을 보낸다. 결함 4, 결함 5, 결함 7은 결함이 `apps/web`의 코드에 있으므로 Next.js 서버도 띄운다 | 진단 보고서(`docs/diagnosis/defect-N.md`)와 재현 스크립트(`.github/scripts/defects/defect-N.mjs`) |
| 3 | 결함이 있으면 실패하는 테스트를 추가하고 푸시한다 | 로컬과 CI에서 실패한 테스트의 이름과 건수 |
| 4 | 결함을 고치고 푸시한다 | 수정 태그 `v2-fix-N` |

결함 4만 순서가 다르다. 결함 4의 재현 스크립트와 진단 보고서는 수정 태그 `v2-fix-4`를 `main`에 병합한 뒤에([PR 14](https://github.com/loquemedalagana/secure-enroll-demo/pull/14)) 추가했다([PR 16](https://github.com/loquemedalagana/secure-enroll-demo/pull/16)). 결함 태그를 붙인 순서는 결함 1, 2, 3, 6, 8, 4, 5, 7이고(2026-11-25 ~ 2026-11-30), 결함 2부터 결함 8까지는 결함 1에서 추가한 전역 Guard와 `guard-coverage` 테스트가 있는 코드에 넣었다(1.3).

![그림 6. 결함 하나를 기록하는 순서와 defects 워크플로의 job 하나가 하는 확인](diagrams/03_defect_workflow.svg)

*그림 6. 위는 결함 하나를 기록하는 네 단계이고, 아래는 `defects` 워크플로의 job 하나가 차례로 하는 확인 네 가지다. job은 결함 태그(`v2-defect-N`)의 코드와 수정 태그(`v2-fix-N`)의 코드를 각각 내려받아 서버를 띄운다.*

[`defects.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/defects.yml#L37)은 결함마다 job 하나를 실행한다(37행 `n: [1, 2, 3, 4, 5, 6, 7, 8]`). 결함 4, 결함 5, 결함 7의 job은 Next.js 서버도 띄우고 `apps/api`가 아니라 `apps/web`의 테스트를 실행한다(62행).

| 순서 | job이 실행하는 것 | job이 통과하는 조건 | `defects.yml`의 행 |
|---|---|---|---|
| 1 | 결함 태그의 코드로 띄운 서버에 재현 스크립트를 실행한다 | 재현 스크립트가 "판정: 취약"을 출력한다 | 100행 |
| 2 | 결함 태그의 코드에 수정 태그의 테스트를 실행한다 | 실패한 테스트가 1건 이상이다([`regression.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/regression.mjs#L39) 39행 `const ok = fail > 0;`) | 113~114행, 124~125행 |
| 3 | 수정 태그의 코드로 띄운 서버에 같은 재현 스크립트를 실행한다 | 재현 스크립트가 "판정: 양호"를 출력한다 | 145행 |
| 4 | 수정 태그의 코드에 수정 태그의 테스트를 실행한다 | 테스트가 모두 통과한다 | 152~153행, 160~161행 |

2번은 수정 태그의 테스트 가운데 결함이 있으면 실패하는 테스트가 있는지를 확인한다. 결함이 있으면 실패하는 테스트가 수정 태그의 테스트에 없으면 결함 태그의 코드에서도 테스트가 모두 통과하고, job은 실패한다. 재현 스크립트는 워크플로가 실행되는 커밋의 파일을 쓰고, API와 Next.js 서버는 태그의 코드로 띄운다. 재현 스크립트와 실행의 Summary는 응답의 값(전화번호, access token, 비밀번호)을 출력하지 않고 상태 코드, 건수, 테스트 이름만 출력한다.

**결함 여덟 개 모두 결함 태그의 코드에서 "판정: 취약", 수정 태그의 코드에서 "판정: 양호"가 나왔고, 결함 태그의 코드에서는 수정 태그의 테스트가 1건 이상 실패했다.** 아래 표의 넷째 열과 다섯째 열은 커밋 `2bed67a`의 `defects` 실행([실행 52153739516](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739516), 2026-12-27)에서 job 8개가 출력한 건수이고, 셋째 열은 결함별 진단 보고서에 기록한 결과다.

| 결함 | 테스트 | 결함 태그의 코드에 결함 태그의 테스트 | 결함 태그의 코드에 수정 태그의 테스트 | 수정 태그의 코드에 수정 태그의 테스트 |
|---|---|---|---|---|
| 1 | API | 59건이 모두 통과했다 | 62건 중 3건이 실패했다 | 62건이 모두 통과했다 |
| 2 | API | 71건 중 1건이 실패했다 | 76건 중 6건이 실패했다 | 76건이 모두 통과했다 |
| 3 | API | 86건 중 1건이 실패했다 | 87건 중 2건이 실패했다 | 87건이 모두 통과했다 |
| 4 | 웹 | 13건이 모두 통과했다 | 14건 중 1건이 실패했다 | 14건이 모두 통과했다 |
| 5 | 웹 | 기록하지 않았다(3.7) | 27건 중 3건이 실패했다 | 27건이 모두 통과했다 |
| 6 | API | 94건이 모두 통과했다 | 99건 중 5건이 실패했다 | 99건이 모두 통과했다 |
| 7 | 웹 | 32건이 모두 통과했다 | 35건 중 2건이 실패했다 | 35건이 모두 통과했다 |
| 8 | API | 128건이 모두 통과했다 | 132건 중 12건이 실패했다 | 132건이 모두 통과했다 |

결함 2와 결함 3의 코드에서는 결함을 넣기 전에 추가한 테스트가 1건씩 실패했다(3.3, 3.6). 결함 8의 12건 가운데 결함 8 때문에 실패한 테스트는 3건이고, 나머지 9건은 결함 태그와 수정 태그의 request body 형식이 달라서 실패했다(3.7).

**CI는 브라우저를 실행하지 않으므로, 브라우저에서만 확인할 수 있는 것은 로컬 브라우저(Chrome)에서 확인하고 캡처를 남겼다.** 캡처 14장은 `docs/diagnosis/images/`에 있고, 이 장에는 6장을 넣었다. 캡처에서 access token, 쿠키의 값, 전화번호는 검은색으로 가렸다.

| 결함 | CI의 재현 스크립트가 확인하는 것 | 로컬 브라우저에서 확인한 것 | 결함 상태를 확인한 날 | 그림 |
|---|---|---|---|---|
| 4 | 로그인 응답의 `Set-Cookie` 헤더에 `HttpOnly` 속성이 있는지 확인한다 | Console에 입력한 `document.cookie`가 `session` 쿠키의 값을 반환하는지 확인했다 | 2026-11-29 | 13, 14 |
| 5 | 재현 스크립트가 쿠키를 직접 넣어 보낸 `GET /api/enrollments/:id/cancel` 요청으로 신청이 취소되는지 확인한다 | 브라우저가 공격자가 만든 페이지에서 시작된 cross-site 요청에 쿠키를 넣는지 확인했다 | 2026-12-08 | 8, 9 |
| 7 | 수강생 명단 화면의 HTML에 `onerror` 속성이 있는 `<img>` 태그가 있는지 확인한다 | 브라우저가 `onerror` 속성의 스크립트를 실행하는지 확인했다 | 2026-12-25 | 11, 12 |

## 3.3 서버 인가: 결함 1과 결함 2 **[직접 구현·검증]**

**결함 1의 코드에서 `can()`의 `admin:read` 규칙은 옳았지만, 관리자 컨트롤러에 Guard가 적용되지 않아서 `can()`이 호출되지 않았다.** ①(인증·인가가 적용되지 않은 경로)과 S1에 해당한다. Guard를 컨트롤러마다 붙이는 방식과 전역으로 등록하는 방식의 비교는 2장의 그림 3에 있다.

```
@Controller('admin')
export class AdminController {
  constructor(private readonly enrollments: EnrollmentsService) {}

  // 전체 신청 목록. 관리자만 볼 수 있다.
  @Get('enrollments')
  @Authorize('admin:read')
  @Header('Cache-Control', 'no-store')
  listAll(): Promise<EnrollmentView[]> {
    return this.enrollments.listAll();
  }
}
```

*코드 1. 결함 태그 `v2-defect-1`의 [`admin.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts#L5-L16) 5~16행이다. 핸들러에 `@Authorize('admin:read')`(11행)는 있고, `@Controller('admin')`(5행) 위에 `@UseGuards(AuthGuard, AuthzGuard)`가 없다.*

`@Authorize`를 읽고 `can()`을 호출하는 코드는 인가 Guard에 있다([`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/authz/authz.guard.ts#L34-L51) 34행, 51행). 관리자 컨트롤러에는 인가 Guard가 적용되지 않아서 34행과 51행이 실행되지 않았다. `v2-defect-1`의 코드로 띄운 API에 `curl -i http://127.0.0.1:4000/admin/enrollments`를 실행하면 API는 200으로 응답하고, 응답에는 신청 3건의 `id`, `userId`, `courseId`, `phone`(전화번호)이 들어 있다.

| `GET /admin/enrollments` 요청 | 결함 태그 `v2-defect-1` | 수정 태그 `v2-fix-1` |
|---|---|---|
| `Authorization` 헤더 없이 보낸 요청 | 200, 신청 3건 | 401 |
| 학생의 access token을 넣은 요청 | 200, 신청 3건 | 403 |
| 관리자의 access token을 넣은 요청 | 200, 신청 3건 | 200, 신청 3건 |
| 재현 스크립트의 출력 | 판정: 취약 | 판정: 양호 |

**`v2-defect-1`의 API 테스트 59건은 모두 통과했다.** 59건 중 `GET /admin/enrollments`를 요청하는 테스트는 관리자로 로그인해서 요청하는 1건뿐이었다([`enrollments.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/test/enrollments.test.mjs#L57-L61) 57~61행). 그래서 결함 1을 고치기 전에 테스트를 먼저 추가했다.

| 순서 | 커밋 | 한 일 | API 테스트 |
|---|---|---|---|
| 1 | [`5f800c0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/5f800c0) (`v2-defect-1`) | 관리자 컨트롤러를 `@UseGuards` 없이 추가했다 | 59건이 모두 통과했다 |
| 2 | [`fe582c2`](https://github.com/loquemedalagana/secure-enroll-demo/commit/fe582c2) | `guard-coverage.test.mjs`에 테스트 3건을 추가했다 | 62건 중 3건이 실패했다 |
| 3 | [`03c73da`](https://github.com/loquemedalagana/secure-enroll-demo/commit/03c73da) | 인증 Guard와 인가 Guard를 `app.module.ts`에 `APP_GUARD`로 등록했다 | 62건이 모두 통과했다 |
| 4 | [`fd7bea0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/fd7bea0) (`v2-fix-1`) | 컨트롤러와 모듈에 남은 `@UseGuards`와 Guard 등록을 삭제했다. API의 응답은 3번과 같다 | 62건이 모두 통과했다 |

2번에서 실패한 3건은 추가한 테스트 3건이다. 첫째 테스트는 `Authorization` 헤더 없이 보낸 요청에 API가 401로 응답하는지를 확인한다. 둘째 테스트는 API가 학생과 강사의 요청에 403으로, 관리자의 요청에 200으로 응답하는지를 확인한다. 셋째 테스트는 API가 시작하면서 서버 로그에 기록한 경로를 전부 읽고, 공개 목록(`PUBLIC_ROUTES`)에 없는 경로를 전부 `Authorization` 헤더 없이 요청한다.

```
const open = [];
for (const { method, path } of routes) {
  if (PUBLIC_ROUTES.has(`${method} ${path}`)) continue;
  const res = await fetch(`${server.base}${path.replace(/:\w+/g, 'x')}`, { method });
  if (res.status !== 401) open.push(`${method} ${path} → ${res.status}`);
}
assert.deepEqual(open, [], '토큰 없이 401이 아닌 경로가 있습니다');
```

*코드 2. 수정 태그 `v2-fix-1`의 [`guard-coverage.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-1/apps/api/test/guard-coverage.test.mjs#L45-L51) 45~51행이다. 401이 아닌 상태 코드로 응답한 경로가 하나라도 있으면 테스트가 실패한다. 컨트롤러를 추가하면 이 테스트는 추가한 컨트롤러의 경로도 요청한다.*

**조치로는 관리자 컨트롤러에 `@UseGuards`를 붙이는 방안이 아니라 Guard를 전역으로 등록하는 방안을 골랐다.** 고칠 대상은 `@UseGuards`를 붙이지 않은 컨트롤러 하나가 아니라, `@UseGuards`를 붙이지 않은 컨트롤러의 경로가 모두 공개 경로가 되는 구조이기 때문이다(기본 거부, default-deny).

| 기준 | 방안 1: 관리자 컨트롤러에 `@UseGuards`를 붙인다 | 방안 2: Guard를 `APP_GUARD`로 등록한다(고른 것) |
|---|---|---|
| 표시를 붙이지 않은 경로 | API가 `@UseGuards`를 붙이지 않은 컨트롤러의 경로에서 access token 확인 없이 응답한다 | API가 `@Public`을 붙이지 않은 경로에서 `Authorization` 헤더 없는 요청에 401로 응답한다 |
| 컨트롤러를 추가하는 개발자가 할 일 | `@UseGuards`를 다시 붙여야 한다 | 없다 |
| 개발자가 관리하는 목록 | 보호할 컨트롤러 전부를 관리한다 | 공개 경로만 관리한다(`v2-fix-1`에서 3개) |
| 남는 실수 | 보호할 컨트롤러에 `@UseGuards`를 붙이지 않는다 | 보호할 핸들러에 `@Public`을 붙인다 |
| 수정하는 파일 | 컨트롤러 1개를 수정한다 | `v2-fix-1`에서는 `apps/api/src`의 파일 6개를 수정했다 |

```
providers: [
  { provide: APP_FILTER, useClass: ErrorResponseFilter },
  // 모든 경로에 적용한다. 적은 순서대로 돈다: 인증 다음에 인가.
  // 토큰 없이 열 경로에만 @Public을 붙인다.
  { provide: APP_GUARD, useClass: AuthGuard },
  { provide: APP_GUARD, useClass: AuthzGuard },
```

*코드 3. 수정 태그 `v2-fix-1`의 [`app.module.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-1/apps/api/src/app.module.ts#L13-L18) 13~18행이다. 관리자 컨트롤러(`admin.controller.ts`)는 수정하지 않았다. `v2-fix-1`의 `admin.controller.ts`는 코드 1과 같고, 전역으로 등록한 Guard 두 개가 관리자 컨트롤러의 요청에도 적용된다.*

방안 2에서는 개발자가 보호할 핸들러에 `@Public`을 잘못 붙일 수 있다. 그래서 공개 경로는 핸들러의 `@Public`과 테스트의 `PUBLIC_ROUTES` 두 곳에 적는다(2.2). 방안 1은 컨트롤러 1개만 수정하므로, 운영 중인 서비스에서 급히 조치해야 하면 방안 1을 먼저 적용하고 방안 2를 나중에 적용해야 한다. 이 저장소의 API는 운영 중인 서비스가 아니어서 방안 2를 바로 적용했다.

**결함 2의 코드에서는 결함 1에서 추가한 셋째 테스트가 실패했다.** 결함 2는 전역 Guard가 있는 코드에 넣었다. 강의 목록(`GET /courses`)을 공개 경로로 만들려고 `isPublic()`에 주소를 비교하는 식을 추가했고, API는 주소가 똑같이 `/courses`로 시작하는 수강생 명단 요청(`GET /courses/:id/enrollments`)에도 access token 확인을 건너뛰고 응답했다.

| 항목 | 결함 2 |
|---|---|
| 원인 코드 | [`is-public.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/auth/is-public.ts#L7-L15) 7행의 `PUBLIC_PREFIXES = ['/courses']`와 15행의 `return PUBLIC_PREFIXES.some((prefix) => path.startsWith(prefix));`이다 |
| 재현 | `v2-defect-2`의 API는 `GET /courses/c1/enrollments` 요청 세 개에 모두 200과 강의 `c1`의 신청 2건으로 응답했다. 요청 세 개는 `Authorization` 헤더 없이 보낸 요청, 학생(`student1`)의 access token을 넣은 요청, 강의 `c1`을 담당하지 않는 강사(`instructor2`)의 access token을 넣은 요청이다 |
| 결함 태그의 코드에서 실패한 테스트 | API 테스트 71건 중 1건이 실패했다. 실패한 테스트는 코드 2의 테스트이고, 출력에는 `'GET /courses/:id/enrollments → 200'`이 있었다 |
| 추가한 테스트 | 수강생 명단 테스트 5건을 추가했다(커밋 [`410813e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/410813e), 2bed67a의 [`courses.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/courses.test.mjs#L156-L180) 156행, 162행, 168행, 173행, 180행). `410813e`에서 API 테스트는 76건 중 6건이 실패했다 |
| 조치 | `isPublic()`에서 주소를 비교하는 식을 삭제하고 `return marked === true;`만 남겼다([`is-public.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-2/apps/api/src/auth/is-public.ts#L7-L10) 7~10행). 강의 목록 핸들러에는 `@Public()`을 붙였다([`courses.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-2/apps/api/src/courses/courses.controller.ts#L12) 12행) |
| 조치 뒤 | `v2-fix-2`의 API는 `Authorization` 헤더 없이 보낸 요청에 401로, `student1`과 `instructor2`의 요청에 403으로 응답했다. 재현 스크립트는 "판정: 양호"를 출력했다 |
| 채택하지 않은 방안 | `path.startsWith(prefix)`를 `path === prefix`로 변경하는 방안을 `v2-defect-2`의 코드에 적용하면, API는 강의 목록 핸들러로 라우팅된 `GET /courses/` 요청에 401로 응답했다. 메서드와 URL의 목록을 `is-public.ts`에 두는 방안은 같은 목록이 테스트의 `PUBLIC_ROUTES`에 이미 있어서 채택하지 않았다. 두 방안의 변경은 커밋하지 않았다 |

요청을 핸들러로 라우팅하는 일은 NestJS가 한다. `isPublic()`이 주소를 따로 비교하면 NestJS의 URL 라우팅 규칙(주소 끝의 `/`, 대소문자)을 비교식에도 똑같이 구현해야 한다. 조치한 뒤의 `isPublic()`은 NestJS가 라우팅한 핸들러에 `@Public`이 붙어 있는지만 확인한다(2.2). 공개 목록에 없는 경로를 전부 요청하는 테스트는 결함 1에서 추가했고, 나중에 넣은 결함 2의 코드에서 실패했다(1.3).

## 3.4 브라우저가 자동으로 넣는 쿠키: 결함 5 **[직접 구현·검증]**

**결함 5의 코드에서 Next.js 서버는 신청 취소를 GET 요청으로 받았고, 브라우저는 공격자가 만든 사이트의 링크를 눌러 보낸 GET 요청에도 `SameSite=Lax` 쿠키를 넣었다.** ④(브라우저가 자동으로 하는 일)와 S3에 해당한다. API의 인증 Guard와 인가 Guard는 정상으로 동작했다. 요청에 포함된 access token이 유효했고 신청자가 access token의 사용자였으므로, API는 공격자가 만든 사이트의 링크를 눌러 보낸 요청을 학생이 취소하려고 보낸 요청과 똑같이 처리했다.

```
export async function GET(req: Request, { params }: { params: { id: string } }) {
  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });

  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
  if (cancelled.status === 204) return NextResponse.redirect(new URL('/enrollments', req.url));
```

*코드 4. 결함 태그 `v2-defect-5`의 [`cancel/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8-L13) 8~13행이다. Next.js 서버는 `GET /api/enrollments/:id/cancel` 요청을 받으면 `session` 쿠키의 access token으로 API에 `DELETE /enrollments/:id` 요청을 보낸다. `Origin` 헤더와 CSRF token은 확인하지 않는다.*

![그림 7. 공격자가 만든 사이트의 링크를 누른 학생의 브라우저가 보내는 요청](diagrams/03_csrf_flow.svg)

*그림 7. 위 구간은 결함 태그 `v2-defect-5`의 코드이고, 아래 구간은 커밋 `2bed67a`의 코드다. 결함이 있는 코드에서는 학생이 링크를 누르는 것만으로 신청이 취소된다(2~4번). 조치한 뒤에는 Next.js 서버가 같은 GET 요청에 404로 응답하고(8번), 신청 취소는 내 신청 내역 화면의 취소 버튼이 보낸 `DELETE` 요청으로만 받는다(9번).*

Next.js 서버는 `session` 쿠키와 `refresh` 쿠키를 `sameSite: 'lax'`로 설정한다([`session.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/session.ts#L29) 29행). 브라우저는 `SameSite=Lax` 쿠키를 cross-site 요청 가운데 최상위 GET 이동(top-level navigation)에만 넣는다. 그래서 결함 5는 재현 스크립트뿐 아니라 브라우저에서도 확인했다. 브라우저에서는 `http://localhost:3000`의 세미나 신청 서비스에 `student1`로 로그인하고, `http://127.0.0.1:4812/`에 띄운 페이지를 공격자가 만든 사이트의 페이지로 썼다. 브라우저는 `localhost`와 `127.0.0.1`을 서로 다른 사이트로 처리한다.

| 코드 | 브라우저가 보낸 요청 | `Cookie` 헤더 | Next.js 서버의 응답 | 신청 `e1` |
|---|---|---|---|---|
| 결함 태그 `v2-defect-5` | 공격자가 만든 페이지의 `<img>`가 보낸 `GET /api/enrollments/e1/cancel` | 없다 | 401 | 취소되지 않았다 |
| 결함 태그 `v2-defect-5` | 공격자가 만든 페이지의 링크를 눌러 보낸 `GET /api/enrollments/e1/cancel` | 있다(`session`, `refresh`) | 307 | 취소됐다 |
| 조치 뒤 | 공격자가 만든 페이지의 링크를 눌러 보낸 `GET /api/enrollments/e1/cancel` | 있다(`session`, `refresh`, `csrf`) | 404 | 취소되지 않았다 |
| 조치 뒤 | 공격자가 만든 페이지의 스크립트가 `fetch()`로 `DELETE /api/enrollments/e1`을 보내기 전에 브라우저가 보낸 preflight 요청(`OPTIONS`) | 없다 | 401 | 취소되지 않았다 |
| 조치 뒤 | 내 신청 내역 화면의 "취소" 버튼을 눌러 보낸 `DELETE /api/enrollments/e1` | 있다(`session`, `refresh`, `csrf`) | 204 | 취소됐다 |

결함 태그의 결과는 2026-12-08에, 조치 뒤의 결과는 2026-12-20에 Chrome 158의 시크릿 창에서 확인했다. 조치 뒤의 코드는 아래의 방안 1, 방안 2, 방안 5를 모두 적용한 코드다. 재현 스크립트는 `refresh` 쿠키만 넣은 `GET /api/enrollments/:id/cancel` 요청도 보낸다. `v2-defect-5`의 Next.js 서버는 `refresh` 쿠키만 넣은 요청에도 307로 응답했고 신청은 취소됐다.

![그림 8. 결함 상태의 Network 탭: 링크를 눌러 보낸 cancel 요청의 Request Headers](images/defect-5-link-request-defect.png)

*그림 8. 결함 태그 `v2-defect-5`의 코드로 띄운 Next.js 서버에 브라우저가 보낸 요청이다. `Referer` 헤더는 공격자가 만든 페이지의 주소(`http://127.0.0.1:4812/`)이고 `Sec-Fetch-Site` 헤더는 `cross-site`인데, 요청에 `Cookie` 헤더(`session`, `refresh`)가 있다.*

**조치로는 신청 취소를 `DELETE`로 받는 방안, `Origin` 헤더를 확인하는 방안, CSRF token을 확인하는 방안을 함께 골랐다.** CSRF 취약점은 Next.js 서버가 신청 취소를 GET 요청으로 받아서 생겼고, 방안 1은 GET 요청으로 받는 코드를 삭제한다. 방안 2와 방안 5는 방안 1의 `DELETE` 요청에 확인을 두 개 더한다(심층 방어, defense in depth).

| 방안 | 내용 | 적용한 결과 | 채택 |
|---|---|---|---|
| 1 | 신청 취소를 `DELETE /api/enrollments/:id`로 받고 `GET /api/enrollments/:id/cancel`을 삭제한다 | 방안 2와 함께 적용한 커밋 [`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e)에서 재현 스크립트가 "판정: 양호"를 출력했고 웹 테스트 27건이 모두 통과했다. 브라우저는 링크를 눌러 보내는 요청을 GET으로 보내므로, 공격자가 만든 사이트의 링크로는 `DELETE` 요청을 보낼 수 없다 | 채택했다(`v2-fix-5`) |
| 2 | `rejectByOrigin(req)`가 `Origin` 헤더의 host와 `Host` 헤더가 같지 않은 요청에 403으로 응답한다 | `Origin` 헤더가 없는 요청은 거부하지 않는다([`csrf.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/lib/csrf.ts#L6) 6행 `if (!origin) return true;`) | 채택했다(`v2-fix-5`) |
| 3 | `Sec-Fetch-Site` 헤더가 `cross-site`인 요청을 거부한다 | 적용하지 않았다. 재현 스크립트와 테스트는 Node.js의 `fetch`로 요청을 보내고 `Sec-Fetch-Site` 헤더를 넣지 않는다 | 채택하지 않았다 |
| 4 | `session` 쿠키와 `refresh` 쿠키를 `SameSite=Strict`로 설정하고, 신청 취소는 GET 요청으로 그대로 받는다 | 측정용 커밋([`2fd3b27`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2fd3b27))에서 브라우저는 링크를 눌러 보낸 요청에 쿠키를 넣지 않았고 Next.js 서버는 401로 응답했다. 쿠키를 직접 넣는 재현 스크립트는 그대로 "판정: 취약"을 출력했다 | 채택하지 않았다. 원인이 그대로 남는다. 커밋 `a7d2d4e`로 revert했다 |
| 5 | API가 로그인 응답으로 CSRF token을 발급하고, Next.js 서버가 `X-CSRF-Token` 헤더의 CSRF token을 API의 `POST /auth/verify-csrf`로 확인한다 | 웹 테스트 30건과 API 테스트 166건이 모두 통과했다. `Origin` 헤더가 없는 `DELETE` 요청도 `X-CSRF-Token` 헤더가 없으면 403으로 거부한다 | 채택했다(수정 태그 뒤의 커밋 [`9749d9a`](https://github.com/loquemedalagana/secure-enroll-demo/commit/9749d9a), [`bc0f5f5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bc0f5f5), [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15)) |

방안 5에서 CSRF token을 API의 `DELETE /enrollments/:id`가 직접 비교하는 방식도 측정했다(커밋 [`45d5dd0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/45d5dd0)). API가 직접 비교하는 방식에서는 API 테스트 166건 중 5건이 실패했고, 실패한 5건 가운데 3건은 `Authorization` 헤더만 넣어 `DELETE /enrollments/:id`를 요청하는 테스트였다. `Authorization` 헤더만 넣는 요청은 쿠키를 쓰지 않으므로 CSRF가 성립하지 않는다. 그래서 쿠키를 넣은 요청을 받는 Next.js 서버에서만 CSRF token을 확인하게 했다. Next.js 서버가 CSRF token을 서명 키로 서명해 쿠키에 두는 방안은 Next.js 서버에 서명 키가 있어야 해서 적용하지 않았다(2.4).

```
export async function DELETE(req: Request, { params }: { params: { id: string } }) {
  const rejected = rejectByOrigin(req);
  if (rejected) return rejected;

  const session = await getSession();
  if (!session) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  const invalid = await rejectByCsrfToken(req, session.token);
  if (invalid) return invalid;

  // 취소할 수 있는지는 API가 판단한다.
  const cancelled = await requestApi(`/enrollments/${encodeURIComponent(params.id)}`, { method: 'DELETE', token: session.token });
```

*코드 5. 커밋 `2bed67a`의 [`[id]/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/api/enrollments/%5Bid%5D/route.ts#L28-L38) 28~38행이다. 수정 태그 `v2-fix-5`의 코드에는 34~35행(`rejectByCsrfToken`)이 없어서 `2bed67a`의 코드를 옮겼다. 신청을 취소할 권한은 Next.js 서버가 아니라 API가 판단한다(38행).*

API는 CSRF token의 SHA-256 해시를 `refresh_tokens` 행에 저장하고, `POST /auth/verify-csrf`에서 요청에 포함된 CSRF token의 해시와 비교한다([`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L126-L132) 126~132행). Next.js 서버는 CSRF token을 `httpOnly` 쿠키(`csrf`)로 설정하고, 화면을 만들면서 `csrf` 쿠키의 CSRF token을 읽어 HTML에 넣는다([`enrollments/page.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/enrollments/page.tsx#L24) 24행). 취소 버튼은 HTML에 포함된 CSRF token을 `X-CSRF-Token` 헤더에 넣어 보낸다([`cancel-button.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/enrollments/cancel-button.tsx#L6) 6행). 공격자가 만든 사이트의 페이지는 same-origin policy 때문에 세미나 신청 서비스의 HTML을 읽을 수 없으므로 `X-CSRF-Token` 헤더에 넣을 CSRF token을 알 수 없다.

![그림 9. 조치 뒤의 Network 탭: 취소 버튼을 눌러 보낸 DELETE 요청의 Request Headers](images/defect-5-cancel-button-fix.png)

*그림 9. 방안 1, 방안 2, 방안 5를 적용한 코드로 띄운 Next.js 서버에 내 신청 내역 화면의 "취소" 버튼이 보낸 `DELETE /api/enrollments/e1` 요청이다(2026-12-20). `Origin` 헤더는 `http://localhost:3000`이고 `Sec-Fetch-Site` 헤더는 `same-origin`이며, 요청에 `X-Csrf-Token` 헤더가 있다.*

**`Origin` 헤더와 `Content-Type` 헤더의 확인은 결함 5를 넣기 전의 코드에도 있었고, 결함 5의 조치로 추가한 것은 `DELETE`의 `Origin` 헤더 확인과 CSRF token 확인이다.** 2.1에서 3장에 적기로 한 "Next.js 서버가 상태를 변경하는 요청에서 하는 확인"을 요청별로 나누면 아래와 같다. 행 번호는 커밋 `2bed67a`의 코드를 기준으로 한다.

| Next.js 서버가 받는 요청 | `Content-Type` 헤더 확인(415) | `Origin` 헤더 확인(403) | CSRF token 확인(403) |
|---|---|---|---|
| `POST /api/login` | `v2-defect-5`의 코드에 있었다([`login/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/api/login/route.ts#L8) 8행) | `v2-defect-5`의 코드에 있었다(8행) | 확인하지 않는다. CSRF token은 API가 로그인 응답으로 발급한다 |
| `POST /api/logout` | `v2-defect-5`의 코드에 있었다([`logout/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/api/logout/route.ts#L11) 11행) | `v2-defect-5`의 코드에 있었다(11행) | 커밋 [`bf6cc77`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bf6cc77)에서 추가했다. `session` 쿠키의 access token이 유효한 요청에서만 확인한다(18~21행) |
| `POST /api/enrollments` | `v2-defect-5`의 코드에 있었다([`enrollments/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/api/enrollments/route.ts#L17) 17행) | `v2-defect-5`의 코드에 있었다(17행) | 커밋 `b7c8e15`에서 추가했다(22행) |
| `DELETE /api/enrollments/:id` | 확인하지 않는다. request body가 없는 `DELETE` 요청에는 브라우저가 `Content-Type` 헤더를 넣지 않는다 | 수정 태그 `v2-fix-5`에서 추가했다(코드 5의 29행) | 커밋 `b7c8e15`에서 추가했다(코드 5의 34행) |

Next.js 서버는 `Content-Type` 헤더가 `application/json`이 아닌 요청에 415로 응답한다. 세미나 신청 서비스가 아닌 사이트의 폼은 `application/json` request body를 보낼 수 없다. 세미나 신청 서비스가 아닌 사이트의 페이지의 스크립트가 `fetch()`로 `application/json` request body를 보내면 브라우저가 preflight 요청을 먼저 보낸다. 결함이 있으면 실패하는 테스트는 [`cancel.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/cancel.test.mjs#L57) 57행(GET 요청만으로 신청이 취소되지 않는지), 79행(`Origin` 헤더가 `https://evil.example`인 `DELETE` 요청에 403으로 응답하는지), 93행(`X-CSRF-Token` 헤더가 없거나 CSRF token이 로그인한 학생의 CSRF token과 같지 않은 `DELETE` 요청에 403으로 응답하는지)에 있다. `v2-defect-5`의 코드에 `v2-fix-5`의 웹 테스트를 실행하면 27건 중 3건이 실패한다(3.2).

## 3.5 저장된 HTML의 출력: 결함 7 **[직접 구현·검증]**

**결함 7의 코드에서 수강생 명단 화면은 신청 메모를 sanitize하지 않고 `dangerouslySetInnerHTML`로 출력했고, 공격자가 신청 메모에 삽입한 스크립트가 담당 강사의 브라우저에서 실행됐다(저장형 XSS).** ③(클라이언트가 보낸 값을 그대로 쓰는 서버)과 S3에 해당한다. API의 인증 Guard와 인가 Guard는 정상으로 동작했다. 공격자는 신청할 권한이 있는 학생이고, 수강생 명단 화면을 조회한 강사는 공격자가 신청한 강의의 담당 강사다.

신청하는 화면의 메모 입력 칸은 `contenteditable` 요소다([`enroll-form.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/enrollments/new/enroll-form.tsx#L46) 46행). 학생이 메모 입력 칸에서 글자를 굵게 쓰면 브라우저가 `<b>` 태그를 만들고, 신청 폼은 메모 입력 칸의 `innerHTML`을 `memo` 필드로 보낸다(17행). API는 `memo` 필드가 문자열이고 500자 이하인지만 확인하고, 받은 HTML을 수정하지 않고 저장한다([`create-enrollment.dto.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/api/src/enrollments/create-enrollment.dto.ts#L17-L20) 17~20행). 공격자는 신청하는 화면을 거치지 않고 API에 `POST /enrollments` 요청을 직접 보낼 수 있으므로, `memo` 필드에는 메모 입력 칸이 만들지 않는 HTML도 들어갈 수 있다.

```
<td>{e.id}</td>
<td>{e.userId}</td>
<td>{e.phone}</td>
{/* 메모 입력 칸(contenteditable)이 만드는 HTML의 서식(<b>, <div>)을 보여 주려고 HTML로 출력한다. */}
<td dangerouslySetInnerHTML={{ __html: e.memo }} />
```

*코드 6. 결함 태그 `v2-defect-7`의 [`page.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L29-L33) 29~33행이다. React는 29~31행의 `{e.id}`, `{e.userId}`, `{e.phone}`을 출력 인코딩한 텍스트로 출력하고, 33행의 `e.memo`는 인코딩하지 않고 HTML로 출력한다.*

![그림 10. 신청 메모에 삽입한 스크립트가 강사의 브라우저에 전달되는 순서](diagrams/03_xss_flow.svg)

*그림 10. API는 메모를 받은 그대로 저장하고(2번) 수강생 명단의 응답에 포함한다(7번). 결함이 있는 코드와 조치한 뒤의 코드는 Next.js 서버가 메모를 HTML에 넣는 단계에서만 다르다(7번과 8번 사이의 파란색 상자).*

| 순서 | 재현 요청(`v2-defect-7`) | 결과 |
|---|---|---|
| 1 | 학생(`student4`)이 `memo` 필드에 `<b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')">`를 넣어 API에 `POST /enrollments`로 강의 `c4`를 신청한다 | API가 201로 응답했다 |
| 2 | 강의 `c4`의 담당 강사(`instructor2`)가 Next.js 서버에 로그인하고 `GET /courses/c4/enrollments`로 수강생 명단 화면을 요청한다 | 응답의 HTML에 `<td><b>질문</b><img src="x" onerror="this.after('스크립트가 실행됨')"></td>`가 있었다 |
| 3 | `instructor2`가 브라우저(Chrome 158, 2026-12-25)에서 같은 화면을 연다 | 메모가 출력된 칸에 굵은 글자 "질문", 불러오지 못한 이미지, "스크립트가 실행됨"이 보였다 |

![그림 11. 결함 상태의 수강생 명단 화면](images/defect-7-roster-defect.png)

*그림 11. 결함 태그 `v2-defect-7`의 코드로 띄운 Next.js 서버의 수강생 명단 화면이다. "스크립트가 실행됨"은 1번 요청의 `memo` 필드에 없는 글자이고, 브라우저가 `onerror` 속성의 스크립트를 실행해 화면에 추가했다.*

**조치로는 출력 인코딩이 아니라 허용 목록(allow-list) 기반의 HTML sanitization을 골랐다.** 메모 입력 칸이 만드는 서식(`<b>`)은 조치한 뒤에도 수강생 명단 화면에 보여야 하기 때문이다.

| 확인 | 결함 상태 | 방안 1: 출력 인코딩 | 방안 2: HTML sanitization(고른 것) |
|---|---|---|---|
| 코드 | `__html: e.memo` | `<td>{e.memo}</td>` | `__html: sanitizeHtml(e.memo, MEMO_ALLOWLIST)` |
| 커밋 | [`783071d`](https://github.com/loquemedalagana/secure-enroll-demo/commit/783071d) (`v2-defect-7`) | [`1cec4a0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1cec4a0) (측정용, `d0f9173`으로 revert) | [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba) (`v2-fix-7`) |
| 응답의 HTML에 `onerror` 속성이 있는 `<img>` 태그 | 있다 | 없다 | 없다 |
| 응답의 HTML에 `<b>질문</b>` | 있다 | 없다(`&lt;b&gt;질문&lt;/b&gt;`가 있다) | 있다 |
| 재현 스크립트 | 판정: 취약 | 판정을 출력하지 않고 종료 코드 1로 끝났다 | 판정: 양호 |
| 웹 테스트 | 32건이 모두 통과했다(`roster.test.mjs`가 없다) | 37건 중 2건이 실패했다 | 35건이 모두 통과했다 |
| 추가한 의존성 | 없다 | 없다 | `sanitize-html` 2.18.2와 `@types/sanitize-html` |

방안 1의 코드에서 웹 테스트 2건이 실패한 이유는 두 가지다. React가 `<b>`를 `&lt;b&gt;`로 인코딩해서 응답의 HTML에 `<b>질문</b>`이 없었고, 메모의 `alert(1)`이 텍스트로 남았다. 메모 입력 칸이 서식을 만들지 않는 화면이라면 의존성을 추가하지 않는 방안 1이 방안 2보다 낫다. API가 `memo` 필드에 `<`나 `>`가 포함된 요청을 400으로 거부하는 방안은 메모 입력 칸에서 굵게 쓴 메모(`<b>질문</b>`)도 거부하므로 채택하지 않았다. `<script>` 태그만 제거하는 방안도, 재현 요청에서 공격자가 삽입한 스크립트가 `<script>` 태그가 아니라 `<img>` 태그의 `onerror` 속성에 있으므로 채택하지 않았다. 그래서 `MEMO_ALLOWLIST`에는 제거할 태그가 아니라 남길 태그를 적었다.

```
const MEMO_ALLOWLIST = { allowedTags: ['b', 'i', 'u', 'div', 'br'], allowedAttributes: {} };

<td>{e.id}</td>
<td>{e.userId}</td>
<td>{e.phone}</td>
{/* 메모 입력 칸(contenteditable)이 만드는 HTML의 서식(<b>, <div>)을 보여 준다. 출력하기 전에 허용 목록으로 sanitize한다. */}
<td dangerouslySetInnerHTML={{ __html: sanitizeHtml(e.memo, MEMO_ALLOWLIST) }} />
```

*코드 7. 수정 태그 `v2-fix-7`의 [`page.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L11) 11행과 34~38행이다. `sanitizeHtml`은 태그 다섯 개(`b`, `i`, `u`, `div`, `br`)만 남기고, `allowedAttributes: {}`이므로 `onerror`를 포함한 모든 속성을 제거한다.*

![그림 12. 조치 뒤의 수강생 명단 화면](images/defect-7-roster-fix.png)

*그림 12. 수정 태그 `v2-fix-7`의 코드로 띄운 Next.js 서버의 수강생 명단 화면이다(Chrome 158, 2026-12-25). 같은 메모로 신청한 뒤에 메모가 출력된 칸에는 굵은 글자 "질문"만 보이고, 불러오지 못한 이미지와 "스크립트가 실행됨"은 보이지 않는다.*

결함이 있으면 실패하는 테스트는 [`roster.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/roster.test.mjs#L61-L73) 61행, 65행, 69행에 있다. 61행의 테스트는 응답의 HTML에 `onerror` 속성이 있는 `<img>` 태그가 없는지를, 65행의 테스트는 `<b>질문</b>`이 그대로 있는지를, 69행의 테스트는 메모의 `<script>` 태그와 `href`가 `javascript:`인 `<a>` 태그가 없는지를 확인한다. `v2-defect-7`의 코드에 `v2-fix-7`의 웹 테스트를 실행하면 35건 중 61행과 69행의 테스트 2건이 실패한다(3.2). 수정 태그 뒤의 커밋 [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13)에서는 oxlint의 `react/no-danger` 규칙을 추가했다. `apps/web`의 코드에 `dangerouslySetInnerHTML`을 추가하면 CI의 lint 단계가 오류로 보고하고, 수강생 명단 화면의 한 행에만 예외 주석을 두었다(2bed67a의 `page.tsx` 40행).

**[실무 경험]** 이전 직장에서 rich text editor 라이브러리를 써 본 경험이 있다(1.4). rich text editor 라이브러리는 메모로 보낼 HTML을 브라우저에서 생성하지만, 이 저장소의 API는 rich text editor를 거치지 않고 `curl`로 보낸 `memo`에도 201로 응답한다. 그래서 rich text editor 라이브러리를 쓰더라도 메모는 출력하기 전에 sanitize해야 한다. 이 저장소에서는 rich text editor 라이브러리를 추가하지 않고 메모 입력 칸을 `contenteditable` 속성으로 만들었고, HTML sanitization은 메모를 입력하는 화면이 아니라 메모를 출력하는 수강생 명단 화면(Next.js 서버)에 두었다.

## 3.6 나머지 결함: 결함 3, 결함 4, 결함 6, 결함 8 **[직접 구현·검증]**

**결함 네 개는 결함마다 원인 코드, 재현, 추가한 테스트, 조치, 채택하지 않은 방안을 표 하나로 정리한다.** 방안의 비교와 측정 결과 전체는 결함별 진단 보고서 4절에 있다.

### 결함 3: 서버 로그의 비밀번호와 access token (⑤, S4)

**API의 응답은 모두 정상이었고, 비밀번호와 access token은 서버 로그에만 남았다.** 서버에 접근할 수 있는 사람은 앱의 접근통제 없이 서버 로그를 읽을 수 있고, 로그에 남은 access token으로 사용자를 사칭할 수 있다.

| 항목 | 결함 3 |
|---|---|
| 원인 코드 | 로그인 핸들러의 `console.log('login', body);`([`auth.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.controller.ts#L18) 18행)와 인증 Guard의 `console.log('auth header', header);`([`auth.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.guard.ts#L22) 22행)다 |
| 재현 | 재현 스크립트가 `POST /auth/login`과 `GET /auth/me` 요청을 보낸 뒤에 서버 로그에 추가된 4줄을 읽었다. 비밀번호가 포함된 줄이 1줄, access token이 포함된 줄이 1줄이었다 |
| 결함 태그의 코드에서 실패한 테스트 | API 테스트 86건 중 1건이 실패했다. 실패한 테스트는 인증 기능을 구현하면서 추가한 테스트다(2bed67a의 [`auth.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/auth.test.mjs#L83) 83행). 83행의 테스트는 서버 로그에서 비밀번호를 찾아 실패했다. 응답으로 받은 access token을 `Authorization` 헤더에 넣어 다시 요청하지 않으므로, 인증 Guard의 22행은 확인하지 못했다 |
| 추가한 테스트 | 응답으로 받은 access token을 `Authorization` 헤더에 넣어 `GET /auth/me`를 요청하고 서버 로그를 확인하는 테스트 1건을 추가했다(커밋 [`223a7e4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/223a7e4), 같은 파일 98행). `223a7e4`에서 API 테스트는 87건 중 2건이 실패했다 |
| 조치 | `console.log` 두 줄을 삭제했다. 요청 로그 한 줄에 포함하는 필드는 `RequestLogLine` 타입에만 적었다([`request-log.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-3/apps/api/src/common/request-log.ts#L7-L15) 7~15행). 헤더, request body, 쿼리 문자열은 필드에 없고, 사용자의 id(`uid`)를 필드에 추가했다 |
| 채택하지 않은 방안 | `console.log` 두 줄만 삭제하는 방안을 적용하면, `GET /courses?q=probe-query-value` 요청을 보낸 뒤에도 서버 로그에 `probe-query-value`가 남았다. lint 규칙 `no-console`은 적용하지 않았다. `apps/api`에는 lint를 넣지 않았다(`docs/decisions.md` 5번 결정) |

### 결함 4: `httpOnly`가 없는 `session` 쿠키 (④, S3)

**결함 4의 코드에서 Next.js 서버는 로그인 응답의 `session` 쿠키에 `HttpOnly` 속성을 넣지 않았고, 페이지의 스크립트는 `document.cookie`를 통해 access token을 읽을 수 있었다.** 2.4에서 결함 4의 재현과 조치는 3장에 적기로 했다.

| 항목 | 결함 4 |
|---|---|
| 원인 코드 | `res.cookies.set(SESSION_COOKIE, token, {`(50행)에 지정한 옵션 네 개(`sameSite`, `secure`, `path`, `maxAge`)에 `httpOnly`가 없다([`login/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-4/apps/web/app/api/login/route.ts#L50-L55) 50~55행) |
| 재현 | 로그인 응답의 `Set-Cookie` 헤더에 있는 속성은 `Path`, `Expires`, `Max-Age`, `SameSite`였다. 재현 스크립트는 "판정: 취약 (Set-Cookie에 HttpOnly 속성 없음)"을 출력했다 |
| 추가한 테스트 | 결함 태그의 웹 테스트 13건은 모두 통과했다. 로그인 응답의 `Set-Cookie` 헤더에 `HttpOnly` 속성이 있는지 확인하는 테스트 1건을 추가했다(커밋 [`a0fceb5`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a0fceb5), 2bed67a의 [`login.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/login.test.mjs#L41) 41행). `a0fceb5`에서 웹 테스트는 14건 중 1건이 실패했다 |
| 조치 | 쿠키 옵션에 `httpOnly: true` 한 행을 추가했다(커밋 [`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f), [`login/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/web/app/api/login/route.ts#L51) 51행). 수정 태그 뒤의 커밋 [`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3)에서 oxlint 규칙 두 개를 추가했다. `apps/web`의 코드가 `localStorage`, `sessionStorage`, `document.cookie`를 쓰면 CI의 lint 단계가 오류로 보고한다 |
| 채택하지 않은 방안 | access token을 `localStorage`에 저장하는 방안을 측정용 커밋([`db04f6b`](https://github.com/loquemedalagana/secure-enroll-demo/commit/db04f6b))으로 적용했다. 페이지의 스크립트는 `localStorage.getItem`을 통해 access token을 읽을 수 있고, CI의 lint 단계는 `no-restricted-globals` 오류로 실패했다. 커밋 `66c5f1f`로 revert했다 |

![그림 13. 결함 상태의 Console: document.cookie의 반환값](images/defect-4-document-cookie-defect.png)

*그림 13. 결함 태그 `v2-defect-4`의 코드로 띄운 Next.js 서버에 `student1`로 로그인한 뒤, 개발자 도구의 Console에 `document.cookie`를 입력한 결과다(Chrome, 2026-11-29). 반환값은 `session=` 뒤에 access token이 이어진 문자열이다.*

![그림 14. 조치 뒤의 Console: document.cookie의 반환값](images/defect-4-document-cookie-fix.png)

*그림 14. 수정 태그 `v2-fix-4`의 코드로 띄운 Next.js 서버에서 같은 순서로 확인한 결과다. `document.cookie`는 빈 문자열을 반환한다. 브라우저는 `HttpOnly` 속성이 있는 쿠키를 요청에는 넣고 `document.cookie`의 반환값에는 포함하지 않는다.*

### 결함 6: 검색어를 SQL 문자열에 이어 붙인 강의 검색 (③, S1)

**결함 6의 코드에서 인증 Guard와 인가 Guard는 정상으로 동작했다. 강의 검색은 공개 경로이고, 원인은 Guard를 통과한 뒤에 실행되는 서비스의 코드에 있다.**

| 항목 | 결함 6 |
|---|---|
| 원인 코드 | `search()`가 `$queryRawUnsafe`에 `` `SELECT id, title FROM courses WHERE title ILIKE '%${q}%' ORDER BY id ASC` ``를 전달한다([`courses.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.service.ts#L18-L20) 18~20행) |
| 재현 | `Authorization` 헤더 없이 보낸 `GET /courses?q=` 요청의 검색어마다 API의 응답이 달랐다. 작은따옴표 하나에는 500으로, `암호학' OR '%'='`(tautology 기반)에는 강의 2건으로 응답했다. `암호학' UNION SELECT username, "passwordHash" FROM users --`(UNION 기반)에는 계정 이름과 비밀번호 해시 5건으로, `UNION SELECT id, phone FROM enrollments --`에는 신청 id와 전화번호 3건으로 응답했다 |
| 추가한 테스트 | 결함 태그의 API 테스트 94건은 모두 통과했다. 94건 중 강의 검색 테스트 2건은 작은따옴표가 없는 검색어만 보냈다. 검색어 다섯 종류를 보내는 테스트 5건을 추가했다(커밋 [`d8eb300`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d8eb300), 2bed67a의 [`courses.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/courses.test.mjs#L98-L122) 98행, 104행, 110행, 116행, 122행). `d8eb300`에서 API 테스트는 99건 중 5건이 실패했다 |
| 조치 | `$queryRawUnsafe`를 Prisma의 `$queryRaw` 태그드 템플릿으로 변경했다(커밋 [`085f3a4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/085f3a4), [`courses.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-6/apps/api/src/courses/courses.service.ts#L19-L20) 19~20행). API는 SQL 문자열과 검색어를 DB에 따로 보내고(prepared statement), DB는 검색어를 플레이스홀더 `$1`의 값으로만 쓴다 |
| 조치 뒤 | `v2-fix-6`의 API는 위 검색어 네 개에 모두 200과 빈 배열(`[]`)로 응답했다. 검색어 `보안`에는 조치 전과 같이 강의 1건으로 응답했다 |
| 채택하지 않은 방안 | 검색어의 작은따옴표를 `''`로 변경하는 방안을 적용한 API는, DB 연결의 `standard_conforming_strings`를 `off`로 설정하고 검색어 `\' UNION SELECT … FROM users --`를 보내자 `users` 테이블의 행 5건으로 응답했다. 같은 설정에서 prepared statement는 0건으로 응답했다. Prisma의 `findMany`와 `contains`로 검색하는 방안도 prepared statement와 같은 이유로 안전하다. 조치 전과 조치 뒤의 SQL이 같고 검색어를 DB에 보내는 방식만 달라지도록 `$queryRaw`를 골랐다 |

수정 태그 뒤에는 검색어의 입력값 검증(문자열 하나, 100자 이하, 널 바이트 없음)과 `LIKE` 와일드카드(`%`, `_`)의 처리를 추가했다(2bed67a의 [`search-courses.dto.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/courses/search-courses.dto.ts#L12-L16) 12~16행, [`courses.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/courses/courses.service.ts#L24) 24행). 입력값 검증을 통과한 검색어에도 작은따옴표는 포함될 수 있으므로, 입력값 검증만으로는 SQL 인젝션 취약점이 없어지지 않는다. SQL 인젝션 취약점은 `search()`가 검색어를 prepared statement의 플레이스홀더의 값으로 보내도록 고친 뒤에 없어졌다.

### 결함 8: request body의 `userId`로 정한 신청자 (③, S2)

**결함 8의 코드에서 `can()`은 요청한 사람의 역할이 `student`인지만 확인했고, 핸들러는 신청자를 request body의 `userId` 필드로 정했다(IDOR).** `can()`이 판단에 쓴 주체(`req.user`)와 핸들러가 신청자로 저장한 값이 달랐다(1.3). 2.6에서 결함 8의 재현과 조치는 3장에 적기로 했다.

| 항목 | 결함 8 |
|---|---|
| 원인 코드 | `create(@Body() body: CreateEnrollmentDto)`가 `this.enrollments.create(body.userId, body.courseId, body.phone)`을 호출한다([`enrollments.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/enrollments.controller.ts#L23-L24) 23~24행). DTO에는 `userId` 필드가 있다([`create-enrollment.dto.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/create-enrollment.dto.ts#L6-L8) 6~8행) |
| 재현 | `student1`의 access token을 넣고 request body의 `userId`에 `student2`의 id(`u2`)를 넣어 `POST /enrollments`를 요청하면 API는 201로 응답했고, 응답의 `userId`는 `u2`였다. 관리자의 id(`a1`)를 넣은 요청에도 201로 응답했다. `student2`의 `GET /enrollments` 응답은 2건에서 3건으로 늘었다 |
| 영향 | 공격자는 `userId`에 본인이 아닌 사용자의 id를 하나씩 넣어 한 강의의 정원을 채울 수 있다. API는 정원이 찬 강의를 신청하는 요청에 409로 응답하므로, 공격자가 아닌 학생은 정원이 찬 강의를 신청하지 못한다(신청 데이터의 무결성과 가용성). 신청은 신청자 본인과 관리자만 취소할 수 있어서, 요청을 보낸 공격자는 이 신청을 취소하지 못한다 |
| 추가한 테스트 | 결함 태그의 API 테스트 128건은 모두 통과했다. 신청 생성 테스트는 모두 `userId`에 요청한 사람 본인의 id를 넣어 보냈다. DB에서 신청자를 확인하는 테스트 3건을 추가했다(커밋 [`5af414d`](https://github.com/loquemedalagana/secure-enroll-demo/commit/5af414d), 2bed67a의 [`enrollments-write.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/enrollments-write.test.mjs#L200-L224) 200행, 208행, 216행). `5af414d`에서 API 테스트는 131건 중 3건이 실패했다 |
| 조치 | DTO에서 `userId` 필드를 삭제하고, 핸들러가 `this.enrollments.create(user.id, body.courseId, body.phone)`을 호출하게 했다(커밋 [`d108c31`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d108c31), [`enrollments.controller.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-8/apps/api/src/enrollments/enrollments.controller.ts#L24-L25) 24~25행). `user`는 인증 Guard가 access token으로 확인한 사용자다 |
| 조치 뒤 | `v2-fix-8`의 API는 request body에 `userId`가 있는 요청에 본인의 id여도 400으로 응답했다. 전역 `ValidationPipe`의 `forbidNonWhitelisted: true`가 DTO에 선언하지 않은 필드가 포함된 요청을 거부한다(2.6) |
| 채택하지 않은 방안 | 핸들러가 request body의 `userId`를 `user.id`와 비교해 403으로 응답하는 방안은 2줄만 고친다. 그런데 판단하는 곳이 `can()`과 핸들러 두 곳이 되고, 요청 로그에는 상태 코드가 403인데 `allowed`가 `true`인 줄이 남는다. `can()`이 request body의 `userId`를 판단하는 방안은 request body에 `userId` 필드가 남아서 채택하지 않았다 |

IDOR 취약점은 핸들러에 비교식 하나가 없어서가 아니라, API가 access token으로 이미 확인한 사용자의 id를 request body로 다시 받아서 생겼다. 조치한 뒤에는 `apps/api/src`에 request body의 `userId`를 읽는 코드가 없다.

## 3.7 한계

**이 장의 재현과 조치에서 확인하지 않았거나 기록하지 않은 것은 여덟 가지다.**

| 항목 | 사실 |
|---|---|
| 결함 4와 결함 7의 연쇄 | 공격자가 삽입한 스크립트가 `document.cookie`를 통해 access token을 읽는 것은 재현하지 않았다. `v2-defect-4`의 코드에는 결함 7이 없고, `v2-defect-7`의 코드에는 결함 4를 고친 커밋(`829407f`)이 포함되어 있다. `v2-defect-7`의 수강생 명단 화면에서 Console에 입력한 `document.cookie`는 빈 문자열을 반환했다(`docs/diagnosis/images/defect-7-roster-defect-cookie.png`) |
| `HttpOnly` 속성의 범위 | `HttpOnly` 속성은 공격자가 삽입한 스크립트의 실행을 막지 않는다. 공격자가 삽입한 스크립트가 강사의 브라우저에서 세미나 신청 서비스에 요청을 보내 강사의 권한으로 데이터를 조회하거나 변경할 수 있는지는 확인하지 않았다. `apps/web`의 코드는 `Content-Security-Policy` 헤더를 설정하지 않는다 |
| CI와 브라우저 | CI는 브라우저를 실행하지 않는다. `document.cookie`의 반환값, cross-site 요청의 `Cookie` 헤더, `onerror` 속성의 스크립트 실행은 로컬 브라우저에서 한 번씩 확인했고, 코드를 변경할 때마다 다시 확인하지는 않는다 |
| 결함 5의 결함 태그에서 실행한 테스트 | `v2-defect-5`의 코드에서 결함 태그의 웹 테스트를 실행한 결과는 진단 보고서에 기록하지 않았고, 이 장을 쓰면서도 실행하지 않았다. `v2-defect-5`의 웹 테스트 파일 3개에는 테스트가 24건 있고, `GET /api/enrollments/:id/cancel`을 요청하는 테스트는 없다 |
| 결함 5의 수정 태그 | `defects` 워크플로의 `defect 5` job은 `v2-fix-5`의 코드를 확인한다. `v2-fix-5`의 코드에는 CSRF token 확인이 없다. CSRF token 확인은 수정 태그 뒤의 커밋에서 추가했고, `ci` 워크플로가 실행하는 웹 테스트(`cancel.test.mjs` 93행, 106행, 162행)가 확인한다 |
| 결함 8의 실패 건수 | `v2-defect-8`의 코드에 `v2-fix-8`의 테스트를 실행하면 12건이 실패하는데, 이 가운데 결함 8 때문에 실패하는 테스트는 3건이다. 나머지 9건은 request body에 `userId`를 넣지 않는 `v2-fix-8`의 테스트이고, `v2-defect-8`의 API는 `userId`가 없는 요청에 400으로 응답한다. `defects` 워크플로는 실패한 테스트가 1건 이상인지만 확인하고, 실패한 이유는 구분하지 않는다 |
| 커밋하지 않은 측정 | 결함 2, 결함 3, 결함 6, 결함 8의 조치 방안은 결함이 있는 코드에 하나씩 적용해 측정했고, 측정에 쓴 변경은 커밋하지 않았다. 측정한 방법과 결과는 진단 보고서 4.1절에 있다. 결함 4, 결함 5, 결함 7에서 측정한 방안은 측정용 커밋과 revert 커밋으로 남겼다 |
| 결함 6의 범위 | 공격자가 검색어로 `users` 테이블과 `enrollments` 테이블을 조회할 수 있다는 것만 확인했고, 데이터를 변경하거나 삭제할 수 있는지는 확인하지 않았다. API가 DB에 접속하는 계정에는 최소 권한을 적용하지 않았다(2.7) |

결함 여덟 개는 대표적인 유형이고 전체 목록이 아니다. 세션 고정과 로그인 시도 횟수 제한은 다루지 않았다(1.6). 테스트 전체의 건수와 직접 실행한 결과는 4장에 적는다.

