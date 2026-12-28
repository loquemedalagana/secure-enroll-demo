# 4. 검증과 한계

> 라벨 범례 — **[실무 경험]** 과거 프로젝트에서 직접 구축·운영한 내용 / **[직접 구현·검증]** 이 저장소에 구현하고 로컬과 GitHub Actions에서 직접 실행해 확인한 내용 / **[설계 제안]** 구현하지 않고 설계로만 적은 내용\
> 위협은 1.3의 번호(S1~S4)로, 보안 문제는 1.2의 번호(①~⑥)로 참조한다. 코드의 링크와 행 번호는 커밋 `2bed67a`를 기준으로 한다. 이 장에는 테스트와 패킷 캡처가 확인하는 것과 확인하지 못하는 것을 적고, 워크플로의 구성, 감사 게이트, 액션과 이미지의 고정은 5장에 적는다.

## 검증 개요

**테스트는 허용할 요청과 거부할 요청을 모두 보낸다.** 권한 표 테스트는 읽기 요청 9개를 사용자 6종으로 보내 54칸의 상태 코드를 확인하고, `guard-coverage` 테스트는 공개 목록(`PUBLIC_ROUTES`)에 없는 경로를 전부 `Authorization` 헤더 없이 요청한다(4.1~4.4).

**패킷 캡처는 암호화하지 않은 구간의 패킷에 어떤 값이 평문으로 포함되는지를 횟수로 확인한다.** Next.js 서버와 API 사이(구간 2)의 패킷에는 비밀번호, access token, refresh token이 평문으로 포함되고, API와 DB 사이(구간 3)의 패킷에는 포함되지 않는다(4.5).

**테스트와 패킷 캡처의 결과는 커밋 `2bed67a`의 코드, seed로 넣은 더미 데이터, 로컬과 GitHub Actions의 runner에서만 성립한다.** 지금의 검증이 보장하지 못하는 것은 4.6에 적고, 운영 환경에서 추가해야 할 통제는 4.7에 설계 제안으로 적는다.

## 4.1 테스트 구성 **[직접 구현·검증]**

**API 테스트 175건과 웹 테스트 37건은 모두 빌드한 결과물에 실행하고, API 테스트 175건 가운데 124건은 빌드한 API를 별도 프로세스로 띄워 PostgreSQL에 연결한 뒤 HTTP 요청을 보낸다.** `can()`을 직접 호출하는 테스트는 Guard가 적용되지 않은 결함 1의 코드에서도 통과했다(1.3). 그래서 인증과 인가는 인증 Guard, 인가 Guard, 핸들러를 모두 지나는 HTTP 요청으로 확인하고, 테스트에 mock을 쓰지 않는다.

![그림 15. 테스트가 띄우는 것과 요청을 보내는 곳](diagrams/04_test_layers.svg)

*그림 15. 테스트는 빌드한 함수를 직접 호출하거나, 빌드한 API나 Next.js 서버에 HTTP 요청을 보낸다. Next.js 서버에 보낸 요청도 API의 인증 Guard와 인가 Guard를 지난다. 브라우저에서 확인해야 하는 것은 CI가 실행하지 않고 로컬 브라우저에서 확인했다(점선).*

API 테스트 파일 12개 가운데 10개는 [`helpers.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/helpers.mjs#L12-L16) 12~16행의 `startServer()`로 `dist/main.js`를 띄운다. `npm test`는 테스트 파일을 하나씩 차례로 실행한다([`package.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/package.json#L13) 13행의 `--test-concurrency=1`). 신청하고 취소하는 테스트가 같은 DB의 행을 변경하기 때문이다(`docs/decisions.md` 3번 결정).

| API 테스트 파일 | 건수 | 테스트가 띄우는 것 | 확인하는 것 |
|---|---|---|---|
| `policy.test.mjs` | 40 | 없다. 빌드한 `can()`과 `enrollmentScope()`를 직접 호출한다 | 역할, 행위, 대상의 조합마다 `can()`의 반환값이 기댓값과 같은지 확인한다 |
| `token.test.mjs` | 11 | 없다. 빌드한 `issueToken()`과 `verifyToken()`을 직접 호출한다 | `verifyToken()`이 형식, 서명, access token의 헤더, 만료가 맞지 않는 access token을 거부하는지 확인한다 |
| `skeleton.test.mjs` | 9 | API, PostgreSQL | 헬스 체크, 오류 응답의 형식, 환경 변수가 없으면 API가 시작을 거부하는지, seed의 건수를 확인한다 |
| `auth.test.mjs` | 17 | API, PostgreSQL | 로그인, 입력값 검증, 유효하지 않은 access token에 대한 401, 서버 로그에 비밀번호와 access token이 없는지 확인한다 |
| `refresh-token.test.mjs` | 21 | API, PostgreSQL | refresh token의 교체, 재사용 탐지, 유예 시간, 로그아웃을 확인한다 |
| `csrf-token.test.mjs` | 8 | API, PostgreSQL | CSRF token의 발급과 `POST /auth/verify-csrf`의 응답을 확인한다 |
| `guard-coverage.test.mjs` | 3 | API, PostgreSQL | 공개 목록에 없는 경로가 `Authorization` 헤더 없는 요청에 401로 응답하는지 확인한다(4.3) |
| `permission-matrix.test.mjs` | 10 | API, PostgreSQL | 권한 표 54칸의 상태 코드를 확인한다(4.2) |
| `enrollments.test.mjs` | 7 | API, PostgreSQL | 신청 목록, 신청 한 건, 전체 신청 목록의 응답을 확인한다 |
| `enrollments-write.test.mjs` | 22 | API, PostgreSQL | 신청 생성과 신청 취소, 정원, 신청자, 쓰기 요청의 권한 표를 확인한다 |
| `courses.test.mjs` | 21 | API, PostgreSQL | 강의 목록, 강의 검색의 입력값 검증과 SQL 인젝션, 수강생 명단을 확인한다 |
| `request-log.test.mjs` | 6 | API, PostgreSQL | 요청 로그 한 줄에 정해진 필드만 있는지 확인한다 |

웹 테스트 파일 6개는 모두 [`helpers.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/helpers.mjs#L15-L25) 15~25행의 `startServers()`로 API와 Next.js 서버를 함께 띄우고, Next.js 서버에 쿠키를 넣은 HTTP 요청을 보낸다.

| 웹 테스트 파일 | 건수 | 확인하는 것 |
|---|---|---|
| `matrix.test.mjs` | 11 | 권한 매트릭스 테스트다. Next.js 서버가 API의 판단대로 401, 403, 200으로 응답하는지 확인한다 |
| `login.test.mjs` | 6 | 로그인 요청의 `Content-Type` 헤더와 `Origin` 헤더 확인, 로그인 응답의 쿠키 보안 속성을 확인한다 |
| `refresh.test.mjs` | 8 | 미들웨어의 refresh token 교체, 유예 시간 안에 온 이전 refresh token에 대한 응답, 로그아웃을 확인한다 |
| `cancel.test.mjs` | 8 | 신청 취소, 신청, 로그아웃 요청의 CSRF 방어와 `csrf` 쿠키의 속성을 확인한다 |
| `memo.test.mjs` | 1 | Next.js 서버가 `memo` 필드를 수정 없이 API에 전달하는지 확인한다 |
| `roster.test.mjs` | 3 | 수강생 명단 화면의 HTML에서 메모가 sanitize됐는지 확인한다 |

**커밋 `2bed67a`의 `ci` 워크플로 실행에서 API 테스트 175건과 웹 테스트 37건이 모두 통과했다.** 아래 건수는 [실행 52153739394](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739394)(2026-12-27)의 job 로그에서 읽었다. 로컬에서 직접 실행한 날짜는 0장에 적었다.
<!-- 확인 필요: 이 장을 쓰면서 확인한 것은 ci 실행 52153739394의 로그다. 0장의 "직접 실행 2026-12-28"은 로컬 실행의 기록이 저장소에 없어서 0장의 문장을 참조만 했다. -->

| job | 실행한 명령 | job 로그의 결과 |
|---|---|---|
| `api` | `apps/api`의 `npm test` | 175건 가운데 175건이 통과했다. 실패한 테스트와 건너뛴 테스트는 0건이다 |
| `web` | `apps/web`의 `npm test` | 37건 가운데 37건이 통과했다. 실패한 테스트와 건너뛴 테스트는 0건이다 |

브라우저에서만 확인할 수 있는 세 가지(`document.cookie`의 반환값, cross-site 요청의 `Cookie` 헤더, `onerror` 속성의 스크립트 실행)는 API 테스트 175건과 웹 테스트 37건에 포함되지 않는다. 로컬 브라우저에서 확인한 결과와 캡처는 3.2에 있다.

## 4.2 거부할 요청을 보내는 테스트: 권한 표 54칸 **[직접 구현·검증]**

**권한 표 테스트는 읽기 요청 9개를 사용자 6종으로 보내 54칸의 상태 코드를 기댓값과 비교하고, 54칸 가운데 21칸은 API가 거부해야 하는 요청이다.** ②(거부할 요청을 보내지 않는 테스트)와 S1, S2에 대응한다.

```
const WHO = ['비로그인', 'student1', 'student2', 'instructor1', 'instructor2', 'admin1'];

const MATRIX = [
  // [경로, 비로그인, student1, student2, instructor1, instructor2, admin1]
  ['/health/live', 200, 200, 200, 200, 200, 200],
  ['/courses', 200, 200, 200, 200, 200, 200],
  ['/auth/me', 401, 200, 200, 200, 200, 200],
  ['/enrollments', 401, 200, 200, 200, 200, 200],
  ['/enrollments/e1', 401, 200, 403, 200, 403, 200],
  ['/enrollments/e3', 401, 403, 200, 403, 200, 200],
  ['/courses/c1/enrollments', 401, 403, 403, 200, 403, 200],
  ['/courses/c2/enrollments', 401, 403, 403, 403, 200, 200],
  ['/admin/enrollments', 401, 403, 403, 403, 403, 200],
];
```

*코드 8. [`permission-matrix.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/permission-matrix.test.mjs#L11-L24) 11~24행이다. seed에서 `student1`은 신청 `e1`을, `student2`는 신청 `e2`와 `e3`을 신청했다. 강의 `c1`(`e1`, `e2`)의 담당 강사는 `instructor1`이고 강의 `c2`(`e3`)의 담당 강사는 `instructor2`다.*

54칸의 기댓값은 200이 33칸, 401이 7칸, 403이 14칸이다. 거부 21칸은 아래와 같이 인증 Guard, `can()`의 역할 규칙, `can()`의 속성 규칙을 나눠서 확인한다. 행 번호는 [`policy.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/policy.ts#L26-L59)의 행이다.

| 기댓값 | 칸 수 | API가 거부해야 하는 요청 | 확인하는 통제 |
|---|---|---|---|
| 401 | 7 | 공개 경로가 아닌 읽기 요청 7개를 `Authorization` 헤더 없이 보낸 요청이다 | 인증 Guard가 access token 없는 요청에 401로 응답한다(2.2) |
| 403 | 8 | 학생 2명과 강사 2명이 보낸 `GET /admin/enrollments` 요청 4칸과, 학생 2명이 보낸 `GET /courses/:id/enrollments` 요청 4칸이다 | 역할 규칙(RBAC)이다. `admin:read`는 `user.role === 'admin'`(36행)인 요청만 허용하고, `roster:read`는 학생의 요청을 허용하지 않는다(55행) |
| 403 | 6 | 신청자가 아닌 학생과 담당 강사가 아닌 강사가 보낸 `GET /enrollments/:id` 요청 4칸과, 담당 강사가 아닌 강사가 보낸 `GET /courses/:id/enrollments` 요청 2칸이다 | 속성 규칙(ABAC)이다. `resource.ownerId === user.id`(40행)와 `resource.instructorId === user.id`(41행, 55행)를 비교한다 |

속성 규칙을 확인하는 6칸이 있는 행에는 같은 역할의 요청을 허용해야 하는 칸이 함께 있다. `GET /enrollments/e1` 요청에 API는 신청자인 `student1`과 담당 강사인 `instructor1`에게 200으로, `student2`와 `instructor2`에게 403으로 응답해야 한다. 역할만 비교하는 코드는 `student1`과 `student2`에게 같은 상태 코드로 응답하므로, `student1`의 칸과 `student2`의 칸 가운데 한 칸에서 상태 코드가 기댓값과 달라진다.

```
for (const [path, ...expected] of MATRIX) {
  test(`권한 표: API가 GET ${path}에 응답한 상태 코드는 ${WHO.join(', ')} 순으로 ${expected.join(' ')}임`, async () => {
    const actual = [];
    for (const who of WHO) actual.push((await get(path, who)).status);
    // 어느 칸이 다른지 보이도록 이름을 붙여 비교한다.
    assert.deepEqual(Object.fromEntries(WHO.map((who, i) => [who, actual[i]])), Object.fromEntries(WHO.map((who, i) => [who, expected[i]])));
  });
}
```

*코드 9. `permission-matrix.test.mjs`의 [38~45행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/permission-matrix.test.mjs#L38-L45)이다. `MATRIX`의 행 하나가 테스트 1건이고, 테스트는 사용자 6종의 상태 코드를 사용자 이름과 함께 비교한다. 기댓값과 다른 칸이 있으면 실패한 테스트의 출력에 사용자 이름과 상태 코드가 남는다.*

**읽기 요청 54칸 밖의 권한은 테스트 파일 세 개가 확인한다.** 쓰기 요청은 요청마다 DB의 행이 변경되므로, 테스트는 칸마다 새로 신청하고 테스트가 남긴 신청을 DB에서 삭제한다.

| 테스트(2bed67a) | 보내는 요청 | 확인하는 것 |
|---|---|---|
| [`enrollments-write.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/enrollments-write.test.mjs#L228-L235) 228행 | `POST /enrollments`를 사용자 6종으로 보낸다 | API가 비로그인 요청에 401로, 학생 2명에게 201로, 강사 2명과 관리자에게 403으로 응답하는지 확인한다 |
| 같은 파일 [237행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/enrollments-write.test.mjs#L237-L247) | `student3`의 신청을 대상으로 `DELETE /enrollments/:id`를 사용자 6종으로 보낸다 | API가 비로그인 요청에 401로, 신청자와 관리자에게 204로, 신청자가 아닌 학생과 강사 2명에게 403으로 응답하는지 확인한다. 204가 아닌 칸에서는 DB에 신청이 남아 있는지도 확인한다(244행) |
| [`permission-matrix.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/permission-matrix.test.mjs#L47-L57) 47행 | 사용자 5명이 각각 `GET /enrollments`와 `GET /enrollments/e1`, `e2`, `e3`을 보낸다 | 사용자마다 목록에 포함된 신청의 id와 한 건 조회에서 200을 받은 신청의 id가 같은지 확인한다. `enrollmentScope()`와 `can()`의 `enrollment:read` 규칙이 서로 다른 함수이기 때문이다(2.3) |
| [`policy.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/policy.test.mjs#L61-L63) 61~63행 | HTTP 요청을 보내지 않고 `can()`을 39번 호출한다 | 알 수 없는 역할(`guest`, 29행), 규칙에 없는 행위(`enrollment:delete`, 30행), 대상 없이 호출한 경우에 `can()`이 `false`를 반환하는지 확인한다 |

쓰기 요청의 권한 표 12칸 가운데 8칸이 거부(401이 2칸, 403이 6칸)다. `policy.test.mjs`는 HTTP 요청으로 만들 수 없는 입력(알 수 없는 역할, 규칙에 없는 행위)에서 `can()`의 기본 거부를 확인하고, 권한 표 테스트는 Guard가 `can()`의 판단을 요청마다 시행하는지를 확인한다. 권한 표는 README와 테스트 두 곳에 같은 내용으로 적혀 있어서, 규칙을 변경하면 README의 표와 `MATRIX`를 함께 고쳐야 한다(`permission-matrix.test.mjs` 4행의 주석).

## 4.3 Guard가 적용되지 않은 경로를 찾는 테스트: 공개 목록에 없는 모든 경로 **[직접 구현·검증]**

**`guard-coverage` 테스트는 API가 등록한 경로를 서버 로그에서 전부 읽고, 공개 목록(`PUBLIC_ROUTES`) 6개에 없는 경로를 전부 `Authorization` 헤더 없이 요청한다.** ①(인증·인가가 적용되지 않은 경로)과 S1에 대응한다. 커밋 `2bed67a`의 API는 컨트롤러 5개에 경로 14개를 등록하므로, 테스트가 요청하는 경로는 8개다. 경로를 요청하고 401이 아닌 응답을 모으는 46~52행은 3장의 코드 2와 같은 코드이고, 아래는 요청하기 전에 하는 확인이다.

```
const PUBLIC_ROUTES = new Set(['GET /health/live', 'GET /health/ready', 'POST /auth/login', 'POST /auth/refresh', 'POST /auth/logout', 'GET /courses']);

  const routes = [...server.output().matchAll(/Mapped \{(\S+), (\w+)\} route/g)].map(([, path, method]) => ({ method, path }));
  // 기록 형식이 바뀌어 경로를 하나도 못 읽으면, 통과가 아니라 실패여야 한다.
  assert.ok(routes.length >= 6, `경로를 ${routes.length}개만 읽었습니다`);
  for (const key of PUBLIC_ROUTES) {
    assert.ok(routes.some((r) => `${r.method} ${r.path}` === key), `공개 목록의 경로가 등록돼 있지 않습니다: ${key}`);
  }
```

*코드 10. [`guard-coverage.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/guard-coverage.test.mjs#L9) 9행과 [39~44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/guard-coverage.test.mjs#L39-L44)이다. 테스트는 요청할 경로의 목록을 테스트 파일에 적어 두지 않고, Nest.js가 API를 시작하면서 서버 로그에 기록한 줄에서 읽는다. 읽은 경로가 6개보다 적으면 테스트가 실패한다.*

요청할 경로를 테스트 파일에 적어 두면, 컨트롤러를 추가한 개발자가 테스트 파일에 경로를 적지 않은 경우에 테스트는 추가한 경로를 요청하지 않는다. 그래서 테스트 파일에는 공개 경로만 적고, 요청할 경로는 실행 중인 API에서 읽는다. 아래 표에는 코드의 변경마다 `guard-coverage.test.mjs` 37행의 테스트가 실패하는지를 적었다.

| 코드의 변경 | 37행의 테스트 | 근거 |
|---|---|---|
| 컨트롤러에 Guard가 적용되지 않는다(결함 1) | 실패한다. `v2-defect-1`의 코드에 `v2-fix-1`의 테스트를 실행하면 실패하는 3건 가운데 1건이 공개 목록에 없는 경로를 전부 요청하는 테스트다 | `defects` 실행 52153739516의 `defect 1` job 로그에서 확인했다(3.2) |
| `isPublic()`이 `@Public`을 붙이지 않은 경로의 요청에 `true`를 반환한다(결함 2) | 실패한다. `v2-defect-2`의 코드에 `v2-fix-2`의 테스트를 실행하면 실패하는 6건 가운데 1건이 공개 목록에 없는 경로를 전부 요청하는 테스트다 | `defects` 실행 52153739516의 `defect 2` job 로그에서 확인했다(3.2) |
| 핸들러에 `@Public`을 붙이고 `PUBLIC_ROUTES`에는 적지 않는다 | 48행에서 건너뛰지 않고 49행에서 요청한다. `@Public`을 붙인 핸들러가 401이 아닌 상태 코드로 응답하면 52행에서 실패한다 | 테스트 코드를 읽어 적었다. 실행해서 확인하지는 않았다 |
| `PUBLIC_ROUTES`에 적은 경로의 핸들러를 삭제하거나 주소를 변경한다 | 43행에서 실패한다 | 테스트 코드를 읽어 적었다. 실행해서 확인하지는 않았다 |
| Nest.js가 서버 로그에 기록하는 줄의 형식이 달라져 경로를 6개보다 적게 읽는다 | 41행에서 실패한다 | 테스트 코드를 읽어 적었다. 실행해서 확인하지는 않았다 |

**37행의 테스트가 확인하는 것은 인증 Guard의 적용 범위이고, 인가는 확인하지 않는다.** 테스트는 경로의 `:id` 자리에 `x`를 넣어 요청하고 상태 코드가 401인지만 비교한다. 공개 목록에 없는 경로 8개의 인가는 4.2의 권한 표 테스트(읽기 5개, 쓰기 2개)와 [`csrf-token.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/csrf-token.test.mjs#L75-L102) 75~102행(`POST /auth/verify-csrf`)이 확인한다. `@Authorize`가 붙지 않은 핸들러의 요청에 인가 Guard가 403으로 응답하는지([`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/authz/authz.guard.ts#L37) 37행)와, `PUBLIC_ROUTES`에 적은 경로를 공개해도 되는지는 어느 테스트도 확인하지 않는다(4.6).

## 4.4 그 밖의 통제를 확인하는 테스트 **[직접 구현·검증]**

**정원, refresh token, CSRF, XSS, 서버 로그를 확인하는 테스트는 상태 코드와 함께 DB의 행, 서버 로그, 응답의 HTML, `Set-Cookie` 헤더를 읽는다.** 신청자를 확인하는 테스트 3건은 API가 400으로 응답하는지 403으로 응답하는지를 정하지 않고, 요청한 사람이 아닌 사용자의 이름으로 신청된 행이 DB에 없는지를 확인한다. 통제의 구조는 2장과 3장에 적었고, 아래 표에는 테스트가 무엇을 읽어 확인하는지만 적는다.

| 통제 | 테스트(2bed67a) | 테스트가 보내는 요청 | 상태 코드와 함께 확인하는 것 |
|---|---|---|---|
| 정원과 행 잠금(2.6) | [`enrollments-write.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/enrollments-write.test.mjs#L164-L183) 164행, 175행 | 정원이 1명인 강의에 학생 4명이 동시에 신청하는 요청과, 같은 학생이 같은 강의를 동시에 4번 신청하는 요청을 10회씩 반복한다 | 회마다 상태 코드가 201이 1건, 409가 3건이고 DB의 신청이 1건인지 확인한다 |
| 신청자(2.6, 결함 8) | 같은 파일 [185행, 200행, 208행, 216행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/enrollments-write.test.mjs#L185-L224) | `student3`의 access token을 넣고 request body의 `userId`만 변경해 `POST /enrollments`를 보낸다 | 요청한 사람(`u3`)이 아닌 사용자의 이름으로 신청된 행이 DB의 `enrollments` 테이블에 없는지 확인한다 |
| refresh token 교체와 재사용 탐지(2.5) | [`refresh-token.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/refresh-token.test.mjs#L111-L125) 111행, 163행, 234행 | refresh token을 교체하고(111행), 교체로 폐기된 refresh token을 유예 시간이 지난 뒤에 `POST /auth/refresh`로 다시 보낸다(163행). 234행의 테스트는 같은 `familyId`의 교체 트랜잭션을 커밋하기 전에 보낸다 | `refresh_tokens` 행의 `revokedAt`으로 같은 `familyId`의 refresh token만 폐기됐는지 확인한다 |
| 유예 시간(2.5) | 같은 파일 [204행, 214행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/refresh-token.test.mjs#L204-L222), [`refresh.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/refresh.test.mjs#L63) 63행 | 204행의 테스트는 같은 refresh token이 포함된 `POST /auth/refresh` 요청 두 개를 동시에 보내고, 5회 반복한다. 214행의 테스트는 30초를 기다리지 않고 DB의 `rotatedAt`을 31초 앞으로 옮긴다 | 200 응답으로 발급된 refresh token이 폐기되지 않았는지, 30초가 지난 뒤에는 폐기됐는지 확인한다. 웹 테스트는 Next.js 서버가 `refresh` 쿠키를 삭제하지 않는지 확인한다 |
| access token의 검증(2.4) | [`auth.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/auth.test.mjs#L137-L184) 137행, 145행, 152행, 159행, 167행, 172행 | 형식이 잘못된 `Authorization` 헤더, 페이로드의 `sub`를 변경한 access token, access token의 헤더를 `alg: none`으로 변경한 access token, 만료된 access token, API의 서명 키가 아닌 키로 서명한 access token을 `GET /auth/me`로 보낸다 | 모두 401인지 확인한다. 172행의 테스트는 DB에서 역할을 변경한 뒤 같은 access token의 다음 응답에 변경한 역할이 있는지 확인한다 |
| CSRF(결함 5) | [`cancel.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/cancel.test.mjs#L57-L118) 57행, 79행, 93행, 106행, 162행, [`login.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/login.test.mjs#L23-L34) 23행, 30행 | GET 요청, `Origin` 헤더가 `https://evil.example`인 요청, `X-CSRF-Token` 헤더가 없는 요청, `Content-Type` 헤더가 `text/plain`인 요청을 Next.js 서버에 보낸다 | 신청 취소 요청은 Next.js 서버가 거부한 뒤에 신청이 취소되지 않았는지, 로그인 요청은 415와 403 응답에 `Set-Cookie` 헤더가 없는지 확인한다 |
| 저장형 XSS(결함 7) | [`roster.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/roster.test.mjs#L61-L73) 61행, 65행, 69행 | 학생이 `onerror` 속성, `<script>` 태그, `href`가 `javascript:`인 `<a>` 태그가 포함된 메모로 신청하고, 담당 강사가 수강생 명단 화면을 요청한다 | 응답의 HTML에 `onerror` 속성이 있는 `<img>` 태그, `alert(1)`, `javascript:`가 없고 `<b>질문</b>`이 있는지 확인한다 |
| 쿠키 보안 속성(결함 4) | [`login.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tests/login.test.mjs#L41-L79) 41행, 62행, 71행, `cancel.test.mjs` 120행 | Next.js 서버에 로그인한다 | `Set-Cookie` 헤더에서 `session`, `refresh`, `csrf` 쿠키의 `HttpOnly`와 `refresh`, `csrf` 쿠키의 `SameSite=Lax`, `session` 쿠키의 `Max-Age`(870)를 확인한다. 쿠키의 값은 비교하지 않는다 |
| 서버 로그(결함 3) | `auth.test.mjs` 83행, 98행, `refresh-token.test.mjs` 261행, 330행, [`csrf-token.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/csrf-token.test.mjs#L60-L63) 60행, 104행, [`request-log.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/request-log.test.mjs#L43-L63) 43행, 58행 | 로그인, `GET /auth/me`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/verify-csrf`, 쿼리 문자열이 있는 `GET /courses`를 보낸다 | API의 서버 로그에 비밀번호, access token, refresh token, CSRF token, 검색어가 없고, 요청 로그 한 줄에 `RequestLogLine`의 필드만 있는지 확인한다 |
| DB에 저장하는 값(2.5) | `refresh-token.test.mjs` 55행, `csrf-token.test.mjs` 39행, [`skeleton.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/skeleton.test.mjs#L78-L97) 78행 | 로그인한 뒤에 DB를 조회한다. `skeleton.test.mjs`는 seed를 적용한 DB를 조회한다 | `refresh_tokens` 테이블에 refresh token과 CSRF token의 값이 포함된 행이 없고 SHA-256 해시가 있는지, `users` 테이블의 `passwordHash`에 비밀번호가 포함되어 있지 않은지 확인한다 |
| SQL 인젝션(결함 6) | [`courses.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/test/courses.test.mjs#L98-L131) 98행, 104행, 110행, 116행, 122행 | 작은따옴표, tautology 기반, UNION 기반 검색어를 `GET /courses?q=`로 보낸다 | 응답이 0건인지, 응답의 모든 행이 제목에 검색어가 포함된 강의인지 확인한다 |

테스트는 시간이 지나야 생기는 상태를 기다리지 않고 만든다. 유예 시간은 DB의 `rotatedAt`을 옮겨서 만들고(`refresh-token.test.mjs` 93~95행의 `passGrace()`), 만료된 access token은 발급 시각을 901초 전으로 지정한 `issueToken()`으로 만든다(`auth.test.mjs` 161행). 쿠키 보안 속성 가운데 `Secure` 속성을 확인하는 테스트는 없다. 웹 테스트는 `COOKIE_SECURE: 'false'`로 Next.js 서버를 띄운다(`apps/web/tests/helpers.mjs` 21행, 4.6).

## 4.5 구간별 패킷 캡처 **[직접 구현·검증]**

**패킷 캡처 스크립트는 Next.js 서버와 API 사이(구간 2), API와 DB 사이(구간 3)의 패킷을 캡처하고, 비밀번호, access token, refresh token이 패킷에 평문으로 포함된 횟수가 기대한 결과와 다르면 종료 코드 1로 끝난다.** v2는 HTTPS를 쓰지 않는다. 그래서 구간을 암호화하지 않은 구성에서 어느 구간의 패킷에 어떤 값이 포함되는지를 확인했다. 테스트(4.1~4.4)는 요청과 응답을 확인하고, 패킷 캡처는 서버와 서버 사이에 전달되는 값을 확인한다.

![그림 16. 패킷 캡처 스크립트가 띄우는 컨테이너와 패킷을 캡처하는 구간](diagrams/04_packet_capture.svg)

*그림 16. 패킷 캡처 스크립트는 도커 네트워크 하나에 Next.js 서버, API, PostgreSQL 컨테이너를 띄우고 브라우저의 역할로 Next.js 서버에 요청을 보낸다. `tcpdump`는 구간 2와 구간 3의 패킷만 캡처하고, 브라우저와 Next.js 서버 사이(구간 1)의 패킷은 캡처하지 않는다.*

| 순서 | [`packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/packet-capture.mjs)가 하는 일 | 행 |
|---|---|---|
| 1 | 도커 네트워크에 PostgreSQL 컨테이너를 띄우고, 패킷을 캡처하기 전에 마이그레이션과 seed를 적용한다. seed가 전화번호와 비밀번호 해시를 DB에 보내는 패킷은 캡처하지 않는다 | 138~150행 |
| 2 | `nicolaka/netshoot` 컨테이너를 `--net container:<이름>`으로 DB 컨테이너와 API 컨테이너의 네트워크에 붙여 `tcpdump`를 실행한다. 구간 3은 DB 컨테이너의 `tcp port 5432`를, 구간 2는 API 컨테이너의 `tcp port 4000`을 캡처한다 | 153~159행 |
| 3 | 브라우저의 역할로 `student1`로 로그인하고 `GET /enrollments`를 요청한다. 1.5초 뒤에 `session` 쿠키를 지우고 `refresh` 쿠키만으로 다시 요청해, Next.js 서버의 미들웨어가 refresh token을 교체하게 한다 | 166~181행 |
| 4 | 상태 코드 세 개가 모두 200이고 access token과 refresh token을 두 개씩 받았는지 확인한다. 아니면 오류를 throw한다 | 183~185행 |
| 5 | pcap 파일에서 읽은 TCP 패킷의 payload를 이어 붙이고, 값이 포함된 횟수를 센다. 값은 출력하지 않고 횟수만 출력한다 | 204~215행 |
| 6 | 컨테이너와 pcap 파일을 저장한 임시 폴더를 삭제한다. 패킷 캡처 스크립트가 실패한 경우와 `SIGINT`, `SIGTERM`을 받은 경우에도 삭제한다 | 126~135행, 221~223행 |

**커밋 `2bed67a`의 실행에서 구간 2와 구간 3의 결과가 모두 기대한 결과와 같았다.** 기대한 결과는 `packet-capture.mjs`의 [201~202행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/packet-capture.mjs#L201-L202)에 있고, 판정은 211행의 `const ok = expect === undefined || (expect === '0회' ? count === 0 : count >= 1);`이 한다. 아래 횟수는 `ci` 워크플로 [실행 52153739394](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739394)의 `packet-capture` job 로그에서 읽었다(구간 2는 패킷 51개, 구간 3은 패킷 54개).

| 패킷 캡처 스크립트가 세는 값 | 구간 2의 기대한 결과 | 구간 2의 횟수 | 구간 3의 기대한 결과 | 구간 3의 횟수 |
|---|---|---|---|---|
| 로그인에 쓴 비밀번호 | 1회 이상 | 1회 | 0회 | 0회 |
| access token 2개 | 1회 이상 | 7회 | 0회 | 0회 |
| refresh token 2개 | 1회 이상 | 3회 | 0회 | 0회 |
| refresh token의 SHA-256 해시(hex) | 판정하는 조건에 넣지 않았다 | 0회 | 1회 이상 | 6회 |
| 전화번호(`student1`의 신청 `e1`) | 판정하는 조건에 넣지 않았다 | 2회 | 판정하는 조건에 넣지 않았다 | 2회 |

비밀번호, access token, refresh token이 구간 2의 패킷에는 포함되고 구간 3의 패킷에는 포함되지 않는 이유는 2장의 코드에 있다.

| 값 | 구간 2에 포함되는 이유 | 구간 3에 포함되지 않는 이유 |
|---|---|---|
| 비밀번호 | Next.js 서버는 아이디와 비밀번호를 직접 확인하지 않고 API에 `POST /auth/login`으로 보낸다([`login/route.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/app/api/login/route.ts#L17-L20) 17~20행) | API는 DB에서 `passwordHash`를 조회하고, 비밀번호와 해시의 비교는 API가 한다([`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L35-L39) 35~39행) |
| access token | Next.js 서버는 요청마다 `session` 쿠키의 access token을 `Authorization` 헤더에 넣어 API에 보낸다(2.4) | API는 access token을 서명으로 검증하고 DB에 저장하지 않는다. DB에는 페이로드의 `sub`로 사용자의 `id`와 `role`을 조회하는 쿼리만 보낸다(`auth.service.ts` 158~162행) |
| refresh token | Next.js 서버의 미들웨어는 `refresh` 쿠키의 refresh token을 API에 `POST /auth/refresh`로 보낸다([`middleware.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/middleware.ts#L13) 13행) | API는 refresh token의 SHA-256 해시로 `refresh_tokens` 행을 조회하고 저장한다(`auth.service.ts` 69행, 90행). 구간 3의 패킷에는 해시만 포함된다 |

**패킷 캡처 스크립트가 확인하지 않는 것은 세 가지다.**

| 항목 | 사실 |
|---|---|
| 전화번호 | 패킷 캡처 스크립트는 전화번호가 포함된 횟수를 구간 2와 구간 3 모두 출력만 하고, 횟수가 달라져도 실패하지 않는다. 실행 52153739394에서 전화번호는 구간 2와 구간 3의 패킷에 2회씩 평문으로 포함됐다 |
| 브라우저와 Next.js 서버 사이(구간 1) | `tcpdump`를 Next.js 서버 컨테이너에는 붙이지 않았다. 패킷 캡처 스크립트가 Next.js 서버에 보내는 요청에는 비밀번호와 쿠키 세 개가 포함된다. 패킷 캡처 스크립트는 `COOKIE_SECURE=false`로 Next.js 서버를 띄우므로(161행) 쿠키에는 `Secure` 속성이 없다 |
| 세는 방법 | 패킷 캡처 스크립트는 값이 평문 그대로 포함된 횟수만 센다(93~98행의 `countIn()`). 세는 값은 로그인한 사용자 한 명(`student1`)의 비밀번호, access token 2개, refresh token 2개다 |

pcap 파일에는 access token, refresh token, 비밀번호, 전화번호가 포함된다. 그래서 패킷 캡처 스크립트는 pcap 파일을 임시 폴더에만 저장하고 끝나기 전에 삭제하며, CI는 pcap 파일을 artifact로 올리지 않는다. 실행 52153739394의 job 로그에는 "pcap 파일을 저장한 임시 폴더를 삭제했습니다: 예"가 있다. `packet-capture` job의 권한과 컨테이너 이미지의 고정은 5장에 적는다.

## 4.6 한계: 지금의 검증이 보장하는 것과 보장하지 못하는 것

**지금의 검증은 "커밋 `2bed67a`의 코드가 seed로 넣은 더미 데이터와 runner 안의 구성에서 권한 표대로 응답한다"까지 보장하고, 암호화하지 않은 구간, 브라우저의 동작, 배포한 환경에서의 결과는 보장하지 못한다.** 2.7과 3.7에 적은 항목과 `docs/v2-defects.md` 5절의 항목을 검증한 대상별로 묶었다.

| 검증한 대상 | 지금의 검증이 보장하는 것 | 보장하지 못하는 것 |
|---|---|---|
| 인증 Guard의 적용 범위(①, S1) | API가 등록한 경로 14개 가운데 공개 목록에 없는 8개는 `Authorization` 헤더 없는 요청에 401로 응답한다. 컨트롤러를 추가하면 `guard-coverage` 테스트가 추가한 경로도 요청한다 | `PUBLIC_ROUTES`에 적은 경로를 공개해도 되는지는 테스트가 판단하지 않는다. `@Authorize`가 붙지 않은 핸들러의 요청에 403으로 응답하는 `authz.guard.ts` 37행은 어느 테스트도 실행하지 않는다. API는 요청을 보낸 쪽이 Next.js 서버인지 확인하지 않는다(2.7) |
| 인가 판단(②, S2) | 읽기 요청 54칸과 쓰기 요청 12칸에서 API의 상태 코드가 기댓값과 같다. `can()`은 알 수 없는 역할과 규칙에 없는 행위에 `false`를 반환한다 | 권한 표의 행은 사람이 `MATRIX`에 적는다. 경로를 추가한 개발자가 `MATRIX`에 행을 추가하지 않으면, 추가한 경로의 인가는 권한 표 테스트가 확인하지 않는다. 로그인한 사용자는 응답이 404인지 403인지로 신청 id와 강의 id가 존재하는지 알 수 있다(2.7) |
| access token(S1, S3) | API는 서명, access token의 헤더, 만료가 맞지 않는 access token에 401로 응답한다. 역할은 요청마다 DB에서 읽는다 | API는 access token을 폐기하지 않는다. 유출된 access token과 로그아웃한 사용자의 access token은 만료(15분)까지 유효하고, refresh token의 `expiresAt`이 지난 뒤에도 유효할 수 있다(`docs/v2-defects.md` 5절). `verifyToken()`은 서명 키의 교체를 지원하지 않는다 |
| refresh token(S3) | API는 refresh token을 교체하고, 유예 시간이 지난 뒤에 폐기된 refresh token을 받으면 `familyId`가 같은 refresh token을 모두 폐기한다 | API는 교체한 지 30초 안에 온 이전 refresh token을 재사용으로 판단하지 않고, 같은 사용자의 다른 로그인에서 발급한 refresh token을 폐기하지 않는다. 테스트는 유예 시간을 DB의 `rotatedAt`을 옮겨서 만들고, 브라우저의 탭 두 개로 측정하는 스크립트는 저장소에 없다(2.7) |
| 브라우저를 거치는 위협(④, S3) | Next.js 서버는 `Set-Cookie` 헤더에 `HttpOnly` 속성을 포함하고, `Origin` 헤더나 CSRF token이 맞지 않는 요청에 403으로 응답하고, 수강생 명단 화면의 HTML에서 `onerror` 속성을 제거한다 | CI는 브라우저를 실행하지 않는다. `document.cookie`의 반환값, cross-site 요청의 `Cookie` 헤더, `onerror` 속성의 스크립트 실행은 로컬 브라우저에서 한 번씩 확인했고, 코드를 변경할 때마다 다시 확인하지는 않는다. 결함 4와 결함 7의 연쇄는 재현하지 않았다. `apps/web`의 코드는 `Content-Security-Policy` 헤더를 설정하지 않는다(3.7). `session` 쿠키의 `SameSite` 속성을 확인하는 테스트는 없다 |
| 구간의 패킷 | runner의 도커 네트워크에서 구간 3의 패킷에는 비밀번호, access token, refresh token이 포함되지 않고 refresh token의 SHA-256 해시만 포함된다 | v2는 HTTPS를 쓰지 않으므로 구간 1, 구간 2, 구간 3의 패킷은 암호화되지 않는다. 구간 2의 패킷에는 비밀번호, access token, refresh token이 평문으로 포함된다. 구간 1은 캡처하지 않았고, 전화번호는 판정하는 조건에 넣지 않았다. 로컬과 CI에서 쿠키 세 개에는 `Secure` 속성이 없고(`COOKIE_SECURE=false`), `Secure` 속성을 확인하는 테스트도 없다 |
| 신청 데이터와 DB | 정원이 1명인 강의에 동시에 온 신청 4건 가운데 1건만 저장된다(10회). 신청자는 access token의 사용자다. DB에는 refresh token과 CSRF token의 해시만 저장된다 | 부하 테스트는 하지 않았다. API가 DB에 접속하는 계정은 모든 테이블을 조회할 수 있고, 결함 6의 검색어로 데이터를 변경하거나 삭제할 수 있는지는 확인하지 않았다(3.7). v2의 API와 DB에는 네트워크 정책을 적용하지 않았다(1.5) |
| 다루지 않은 인증 기능 | 해당하는 검증이 없다 | 세션 고정과 로그인 시도 횟수 제한은 다루지 않았다(1.6). `apps/api/src`와 `apps/web`에는 로그인 시도 횟수를 제한하는 코드가 없고, 세션 고정을 확인하는 테스트도 없다 |
| 실행한 환경 | 커밋 `2bed67a`의 `ci` 실행과 `defects` 실행에서 테스트, 재현 스크립트, 패킷 캡처가 모두 통과했다 | 배포한 환경이 없다. 결함 여덟 개는 로컬과 runner 밖에서 재현하지 않았고, 운영 환경의 구성과 트래픽에서 같은 결과가 나오는지는 확인하지 않았다 |

결함 여덟 개는 대표적인 유형이고 전체 목록이 아니다. 이 장의 테스트가 모두 통과한다는 것은 권한 표와 공개 목록에 적은 기댓값대로 API가 응답한다는 뜻이고, 권한 표와 공개 목록에 적은 기댓값이 옳은지는 사람이 검토해야 한다.

## 4.7 운영 환경에서 추가해야 할 통제 **[설계 제안]**

**운영 환경으로 옮긴다면 구간의 암호화를 가장 먼저 추가해야 한다.** 구간 2의 패킷을 캡처할 수 있는 사람은 비밀번호와 access token을 읽고, 만료(15분)까지 access token을 발급받은 사용자를 사칭해 API에 요청할 수 있기 때문이다. 아래 표의 통제는 모두 구현하지 않았고, 추가할 순서대로 적었다.

| 순서 | 보완 과제 | 커밋 `2bed67a`의 사실 | 추가할 통제 | 대가와 새로 정할 것 |
|---|---|---|---|---|
| 1 | 구간 1의 HTTPS와 쿠키의 `Secure` 속성 | Next.js 서버는 `Secure` 속성을 `secure: process.env.COOKIE_SECURE === 'true'`로 정하고([`session.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/lib/session.ts#L31) 31행, 39행), [`.env.example`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/.env.example#L7) 7행의 값은 `COOKIE_SECURE=false`다 | 브라우저와 Next.js 서버 사이에 HTTPS를 적용하고 `COOKIE_SECURE=true`로 설정한다. 로그인 응답의 쿠키 세 개에 `Secure` 속성이 있는지 확인하는 테스트를 추가한다 | 인증서의 발급과 갱신을 관리해야 한다. 브라우저의 TLS 연결을 Next.js 서버 앞의 프록시가 받는 구성에서는, `rejectByOrigin()`이 비교하는 `Host` 헤더([`csrf.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/lib/csrf.ts#L9) 9행)가 브라우저가 보낸 값과 같은지 확인해야 한다 |
| 2 | 구간 2와 구간 3의 암호화, 요청을 보낸 쪽의 확인 | 구간 2의 패킷에 비밀번호, access token, refresh token이 평문으로 포함된다. API는 요청을 보낸 쪽이 Next.js 서버인지 확인하지 않는다 | Next.js 서버와 API 사이에 mTLS를 적용해 구간을 암호화하고, API가 Next.js 서버의 인증서를 확인하게 한다. API와 DB 사이의 연결에도 TLS를 적용한다. `packet-capture.mjs` 201행의 기대한 결과는 비밀번호, access token, refresh token 모두 0회로 변경한다 | 서비스마다 인증서를 배포하고 교체해야 한다. 구간을 암호화하면 패킷 캡처로 값을 확인할 수 없으므로, 4.5의 확인은 "평문이 0회"만 남는다 |
| 3 | API와 DB의 네트워크 정책 | kind 클러스터에 올린 앱은 커밋 `a01429e`의 `apps/web`이고, API와 DB는 클러스터에 올리지 않았다. 그래서 API와 DB에는 네트워크 정책을 적용하지 않았다(1.5) | API와 DB를 클러스터에 올리고 Ingress를 기본 거부로 둔다. API의 Ingress는 Next.js 서버에서 온 연결만, DB의 Ingress는 API에서 온 연결만 허용한다 | 허용할 연결을 먼저 확인하지 않고 차단하면 정상 요청도 응답 없이 시간 초과가 된다. 차단 기록을 확인하는 절차가 함께 필요하다 |
| 4 | DB 계정의 최소 권한 | API가 DB에 접속하는 계정은 모든 테이블을 조회할 수 있다. 강의 검색에 필요한 테이블은 `courses`뿐이다(`docs/diagnosis/defect-6.md`) | 마이그레이션에 쓰는 계정과 API가 쓰는 계정을 나누고, 공개 경로인 강의 검색에는 `courses` 테이블만 조회할 수 있는 계정을 쓴다 | DB 연결을 계정마다 따로 만들어야 한다. 최소 권한을 적용해도 SQL 인젝션 결함이 코드에 있으면 취약점은 그대로 생기고, 공격자가 조회할 수 있는 테이블만 줄어든다(피해 범위) |
| 5 | access token의 폐기 | API에 세션 저장소를 두지 않았고, `logout()`은 `familyId`가 같은 refresh token만 폐기한다(2.4). `authenticate()`는 요청마다 DB에서 사용자의 `id`와 `role`을 조회한다([`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/auth/auth.service.ts#L158-L162) 158~162행) | access token의 페이로드에 `familyId`를 포함하고, `authenticate()`가 `familyId`가 같은 refresh token 가운데 폐기되지 않고 만료되지 않은 행이 있는지 확인한다. 로그아웃과 재사용 탐지로 refresh token을 폐기하면 같은 로그인의 access token도 다음 요청부터 401을 받는다 | 요청마다 DB 쿼리가 하나 늘어난다. 페이로드는 암호화하지 않으므로 `familyId`를 읽은 사람이 같은 로그인의 요청을 구분할 수 있다. 채택하지 않는다면 만료 시간(15분)을 줄이는 방안이 남는다 |
| 6 | 로그인 시도 횟수 제한과 세션 고정의 확인 | 로그인 시도 횟수를 제한하는 코드가 없다. API는 존재하지 않는 아이디와 잘못 입력한 비밀번호에 똑같이 401로 응답한다(`auth.service.ts` 33~40행) | API의 `POST /auth/login`에 계정 단위의 실패 횟수 제한을 둔다. Next.js 서버를 거친 로그인 요청은 API에서 출발지가 모두 Next.js 서버이므로, 출발지 IP 단위의 제한은 Next.js 서버의 `POST /api/login`에 둔다. 로그인 요청에 포함된 기존 `session` 쿠키와 `refresh` 쿠키의 값이 로그인 응답의 쿠키에 그대로 남지 않는지 확인하는 테스트를 추가한다 | 공격자가 피해자의 아이디로 실패를 반복하면 피해자가 로그인하지 못한다(가용성). 제한하는 횟수와 해제하는 시간을 정해야 한다 |
| 7 | CSP(Content Security Policy, 콘텐츠 보안 정책) | `apps/web`의 코드는 `Content-Security-Policy` 헤더를 설정하지 않는다. 결함 7의 조치는 HTML sanitization 하나다(3.5) | Next.js 서버의 응답에 `Content-Security-Policy` 헤더를 추가해, HTML sanitization이 제거하지 못한 태그나 속성에 공격자가 삽입한 스크립트를 브라우저가 실행하지 않게 한다(심층 방어) | 페이지의 스크립트(Next.js가 페이지에 넣는 `<script>` 태그)를 허용하는 설정이 필요하다. 설정이 맞지 않으면 브라우저가 페이지의 스크립트도 실행하지 않으므로, 브라우저로 확인하는 테스트(8번)가 먼저 있어야 한다 |
| 8 | CI에서 브라우저 실행 | CI는 Next.js 서버의 응답만 확인한다. `document.cookie`의 반환값, cross-site 요청의 `Cookie` 헤더, `onerror` 속성의 스크립트 실행은 로컬 브라우저에서 한 번씩 확인했다(3.2) | 로컬 브라우저에서 한 확인 세 가지를 브라우저를 실행하는 테스트로 작성하고 `ci` 워크플로에서 실행한다 | 브라우저를 실행하는 의존성을 추가해야 하고, 브라우저 실행 파일도 액션과 이미지처럼 버전을 고정해야 한다(5장). 테스트 실행 시간이 늘어난다 |
| 9 | 배포한 환경에서의 확인과 인가 판단의 모니터링 | 배포한 환경이 없다. API의 요청 로그 한 줄에는 사용자의 id(`uid`), 행위(`action`), `can()`의 결과(`allowed`)가 있다([`request-log.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/src/common/request-log.ts#L7-L17) 7~17행) | 배포한 API에 권한 표 테스트와 `guard-coverage` 테스트를 실행하고, 요청 로그에서 `allowed`가 `false`인 줄과 상태 코드가 401인 줄을 수집해 건수가 늘면 알린다 | `guard-coverage` 테스트는 경로를 서버 로그에서 읽으므로, 배포한 API에 실행하려면 경로의 목록을 읽는 방법을 따로 정해야 한다. 로그의 보관 기간과 알림 기준도 정해야 한다 |

1번부터 4번까지는 애플리케이션 계층 밖의 통제(구간의 암호화, 네트워크 정책, DB 계정의 권한)이고, 5번부터 7번까지는 `apps/api`와 `apps/web`의 코드에 추가하는 통제다. 8번과 9번은 통제가 아니라 검증하는 범위를 추가한다. 4.2와 4.3의 테스트는 빌드한 결과물에 실행하므로 운영 환경으로 옮겨도 CI에서 그대로 실행한다. 워크플로의 구성, 감사 게이트, 액션과 이미지의 고정은 5장에 적는다.
