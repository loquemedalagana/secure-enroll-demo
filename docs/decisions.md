# 설계 결정 기록

v2에서 고른 것, 채택하지 않은 대안, 그 선택으로 감수하는 것을 적습니다. 결정이 바뀌면 지우지 않고 아래에 이어 적습니다.

## 1. 앱마다 독립된 package (npm workspaces를 쓰지 않음)

- **고른 것**: `apps/web`과 `apps/api`가 각자 `package.json`과 `package-lock.json`을 가집니다.
- **채택하지 않은 대안**: 루트에 lock 파일 하나를 두는 npm workspaces.
- **이유**: 두 앱이 공유하는 코드가 없습니다. lock 파일이 나뉘어 있으면 의존성 권고의 예외 목록을 앱별로 관리할 수 있고(웹 14건, API 0건), 이미지 빌드 컨텍스트가 앱 폴더 하나로 끝납니다.
- **감수하는 것**: 루트에서 한 번에 설치·테스트하는 명령이 없습니다. 역할 이름 같은 작은 타입은 양쪽에 따로 둡니다.

## 2. 토큰은 API가 발급하고 검증한다

- **고른 것**: API가 로그인 때 서명 토큰을 만들고 요청마다 직접 검증합니다. Next.js 서버는 토큰이 포함된 쿠키(`session`)를 `httpOnly` 옵션으로 설정하고, 요청마다 쿠키의 토큰을 `Authorization` 헤더에 넣어 API에 전달합니다. 서명 키는 API에만 있습니다.
- **채택하지 않은 대안**: 웹이 세션을 발급하고, API에는 웹이 서명한 짧은 수명의 토큰을 따로 보내는 방식.
- **이유**: 채택하지 않은 대안에서는 API가 "웹이 보냈다"는 것만 확인합니다. 그래서 Next.js 서버가 침해되면 공격자가 Next.js 서버의 서명 키로 임의의 사용자를 사칭할 수 있고, 모든 사용자의 데이터에 대해 기밀성과 무결성을 침해할 수 있습니다. 고른 방식에서는 서명 키가 API에만 있어서, Next.js 서버가 침해돼도 공격자가 토큰을 위조할 수 없습니다. 공격자가 쓸 수 있는 것은 Next.js 서버를 거쳐 간 토큰뿐이므로, 피해 범위가 침해된 기간에 Next.js 서버를 이용한 사용자로 한정됩니다.
- **감수하는 것**: 토큰이 유출되면, 공격자는 만료 전까지 클러스터 안 어디서든 그 토큰의 사용자를 사칭해 API에 요청할 수 있습니다. API는 호출한 쪽이 웹인지 확인하지 않습니다. 호출자 확인은 서비스 간 통제 단계에서 추가합니다.
- **2026-11-29 추가 (토큰의 형식)**:
  - **고른 것**: 토큰은 JWT(HS256) 형식입니다. 모양은 `<헤더 base64url>.<페이로드 base64url>.<서명 base64url>`입니다. API는 JWT 라이브러리 없이 `node:crypto`로 토큰을 발급하고 검증합니다([`apps/api/src/auth/token.ts`](../apps/api/src/auth/token.ts)).
  - **이유**: JWT 라이브러리를 의존성으로 추가하면 감사해야 하는 패키지가 늘어납니다. lock 파일에 추가되는 패키지는 `jose` 1개, `jsonwebtoken` 15개, `@nestjs/jwt` 38개입니다. API에 필요한 것은 HS256 토큰의 발급과 검증뿐이고, `node:crypto`의 `createHmac`과 `timingSafeEqual`로 구현할 수 있습니다. 그래서 JWT 라이브러리를 추가하지 않고 `apps/api/src/auth/token.ts`에 직접 구현했습니다.
  - **서명**: 서명은 `HMAC-SHA256(TOKEN_SECRET, "<헤더 base64url>.<페이로드 base64url>")`입니다. `verifyToken`은 서명을 다시 계산해 토큰의 서명과 비교합니다. 서명이 같으면 토큰의 헤더와 페이로드가 바뀌지 않았다는 것(무결성)과 `TOKEN_SECRET`을 가진 API가 토큰을 발급했다는 것(메시지 인증)을 확인할 수 있습니다.
  - **채택하지 않은 대안**: RS256(전자서명, 비대칭 키). 발급하는 서버가 개인 키로 서명하고, 검증하는 서비스가 공개 키로 검증하는 방식입니다. 검증하는 서비스는 공개 키만 가지므로 토큰을 만들 수 없습니다. 그래서 RS256은 부인 방지도 제공합니다. HS256은 발급과 검증에 같은 키를 쓰므로 부인 방지를 제공하지 않습니다. 토큰을 발급하는 서버와 검증하는 서비스가 다르면 RS256이 필요합니다. 이 저장소에서는 API가 토큰을 발급하고 API가 검증하므로 부인 방지가 필요하지 않고, 대칭 키(HS256)를 씁니다.
  - **페이로드**: 페이로드에는 `sub`(사용자의 id)와 `exp`(만료 시각)만 포함합니다. 페이로드는 base64url로 인코딩한 값이고 암호화하지 않았습니다. API에는 세션 저장소가 없고, `role`은 요청마다 DB에서 읽습니다.
  - **감수하는 것**: JWT 라이브러리가 하는 확인을 `verifyToken`이 직접 합니다. `verifyToken`은 세 부분이 아닌 토큰, 서명이 맞지 않는 토큰, 토큰의 헤더에 포함된 `alg`가 `HS256`이 아닌 토큰, 만료된 토큰을 거부합니다(테스트: [`apps/api/test/token.test.mjs`](../apps/api/test/token.test.mjs)). `verifyToken`은 HS256이 아닌 알고리즘과 서명 키의 교체를 지원하지 않습니다.

## 3. API 테스트는 `node --test`로, 빌드한 결과물을 띄워서 한다

- **고른 것**: `tsc`로 빌드한 `dist/main.js`를 별도 프로세스로 띄우고 `fetch`로 요청합니다. DB는 실제 PostgreSQL입니다.
- **채택하지 않은 대안**: Nest.js 12 기본 템플릿의 vitest + supertest(테스트 안에서 Nest 앱을 직접 생성).
- **이유**: 테스트용 의존성이 늘지 않습니다. 빌드한 결과물을 그대로 테스트하고, 웹 테스트와 형식이 같아 v1 권한 매트릭스와 한 줄씩 대응시킬 수 있습니다.
- **감수하는 것**: 테스트 전에 빌드가 필요합니다. Nest의 테스트 모듈로 의존성을 바꿔 끼우는 단위 테스트는 하지 않습니다.
- **2026-11-27 추가**: 테스트 파일을 하나씩 차례로 실행합니다(`--test-concurrency=1`). 신청하고 취소하는 테스트가 생겼기 때문입니다. 여러 파일이 같은 DB를 동시에 변경하면 목록 전체를 비교하는 테스트가 실패합니다. 전체 실행 시간은 약 1.7초에서 4.7초가 됐습니다.

## 4. Nest CLI와 기본 템플릿의 부가 구성을 쓰지 않는다

- **고른 것**: 빌드는 `tsc`만 씁니다. 기본 템플릿의 `@nestjs/observe`(외부 관측 서비스 연동), `@nestjs/mau`, lint·포맷 도구, vitest는 넣지 않았습니다.
- **이유**: 외부 서비스를 쓰지 않는다는 저장소 규칙이 있고, 의존성 하나하나가 감사 대상입니다. API의 lock 파일은 263개 패키지이고 high 이상 권고 예외가 없습니다.
- **감수하는 것**: `nest generate`, `nest start --watch` 같은 편의 명령이 없습니다.

## 5. lint는 `apps/web`에만 넣었다 (oxlint, 보안 규칙 세 개)

- **현재**: 두 앱 모두 lint가 없습니다. 타입 검사는 `tsc`의 `strict`가 합니다.
- **넣을 것**: lint를 넣을 시점은 정하지 않았습니다. 넣을 때는 CI 잡으로 추가합니다. 대상 규칙은 `await` 누락(`no-floating-promises`), `eval` 계열 금지, React의 HTML 직접 삽입 금지(`no-danger`)입니다.
- **미룬 이유**: 이 결정을 적은 커밋([`c373e10`](https://github.com/loquemedalagana/secure-enroll-demo/commit/c373e10), 2026-11-23)에서 [`apps/api/src`](https://github.com/loquemedalagana/secure-enroll-demo/tree/c373e10/apps/api/src)의 파일은 10개였고, 컨트롤러는 `health.controller.ts` 하나였습니다. lint가 검사할 코드가 적어서 미뤘습니다. 도구(ESLint, oxlint)는 위 규칙을 지원하는지 확인한 뒤 고릅니다.
- **2026-11-29 추가 (`apps/web`에 oxlint를 추가)**:
  - **고른 것**: `apps/web`에 oxlint 1.95.0을 추가했습니다(커밋 [`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3)). 추가한 규칙은 `no-restricted-globals`(`localStorage`, `sessionStorage`)와 `no-restricted-properties`(`document.cookie`, `window.localStorage`, `window.sessionStorage`) 두 개입니다([`apps/web/.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json)). oxlint가 기본으로 on으로 설정하는 correctness 범주는 off로 만들었습니다(`"categories": { "correctness": "off" }`). oxlint는 설정 파일에 적은 규칙에 해당하는 곳만 오류로 보고합니다. CI의 `web` job에 `npm run lint` 단계를 `npm run build` 앞에 추가했습니다.
  - **이유**: 결함 4의 조치 방안 3입니다([결함 4 보고서](diagnosis/defect-4.md) 4.1절). 브라우저에서 실행되는 코드가 토큰을 `document.cookie`에서 읽거나 `localStorage`나 `sessionStorage`에 저장하는 코드를 CI에서 거부합니다. 도구를 oxlint로 고른 이유는 의존성의 수입니다. `apps/web`의 lock 파일에 추가되는 패키지가 oxlint는 20개(oxlint 1개와 플랫폼별 실행 파일 19개, 설치 스크립트가 있는 패키지는 0개)이고, ESLint와 TypeScript 파서는 91개입니다. 4번의 "의존성 하나하나가 감사 대상"과 같은 방향입니다.
  - **채택하지 않은 대안**: ESLint와 `@typescript-eslint/parser`. 규칙 이름은 ESLint의 이름 그대로이므로 oxlint에서도 같은 이름으로 적습니다.
  - **감수하는 것**: `no-floating-promises`는 타입 정보가 필요한 규칙이라 넣지 않았습니다. API의 lint는 그대로 없습니다. React의 HTML 직접 삽입 금지(`react/no-danger`)는 `v2/09-web-enroll` 브랜치에서 추가했습니다(커밋 [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13), [결함 7 보고서](diagnosis/defect-7.md) 4.1절의 방안 3). `eval` 계열 금지(`no-eval`, `no-implied-eval`, `no-new-func`)는 추가하지 않았습니다. `apps/web`의 코드에 `eval`, `new Function`을 쓴 곳이 없고, 결함 여덟 개 가운데 `eval`로 생기는 결함이 없기 때문입니다.

## 6. 의존성 설치 스크립트를 실행하지 않는다 (API)

- **고른 것**: API는 `npm ci --ignore-scripts`로 설치합니다.
- **이유**: 설치 스크립트는 패키지를 받는 순간 임의의 코드를 실행합니다. 설치 스크립트가 있는 패키지는 `prisma`와 `@prisma/engines` 둘이고, 실행하지 않아도 `prisma generate`, `prisma migrate deploy`가 동작하는 것을 확인했습니다.
- **감수하는 것**: 설치 스크립트가 필요한 패키지를 추가하게 되면 이 결정을 다시 봐야 합니다.

## 7. Prisma CLI의 하위 의존성 `effect`를 patched 버전으로 고정한다

- **상황**: `prisma@7.10.1` → `@prisma/config@7.10.1`이 `effect@3.20.0`을 정확한 버전으로 요구하고, 이 버전에 high 권고(GHSA-7589-6fvf-x4pw, 정규식 서비스 거부)가 있습니다. 감사 게이트가 이를 잡았습니다.
- **고른 것**: `package.json`의 `overrides`로 같은 메이저의 patched 버전(취약점을 고친 버전) `effect@3.22.5`를 씁니다. 그 뒤 `prisma generate`, `prisma migrate deploy`, 테스트가 통과하는 것을 확인했습니다.
- **채택하지 않은 대안**: 예외 목록에 사유와 만료일을 적고 통과시키기. `prisma`는 개발용 CLI이고 이 저장소의 설정 파일만 읽으므로 예외로 둘 근거는 있었지만, 고칠 수 있는 것은 고치는 쪽을 택했습니다.
- **감수하는 것**: Prisma가 시험하지 않은 버전 조합입니다. Prisma가 의존성을 올리면 `overrides`를 지웁니다.

## 8. PostgreSQL은 18.7을 쓴다

- **고른 것**: `postgres:18.7-alpine3.24`를 다이제스트로 고정합니다. 로컬 `compose.yaml`과 CI가 같은 값을 씁니다.
- **채택하지 않은 대안**: 19.0. 메이저의 첫 릴리스라 고르지 않았습니다.

## 9. v2의 결함은 인증 계층으로 정하고, 결함마다 커밋 세 개와 태그 두 개로 남긴다

- **고른 것**: 결함 다섯 개를 인증 계층(Guard의 적용 범위, 요청 로그, 토큰을 저장하는 곳, HTTP 메서드)에서 고릅니다. 결함마다 테스트, 결함, 수정 커밋을 같은 브랜치에 두고 결함 커밋과 수정 커밋에 태그(`v2-defect-N`, `v2-fix-N`)를 붙입니다. 결함은 그 결함이 들어갈 기능을 만드는 브랜치에서 다룹니다. 목록은 [v2-defects.md](v2-defects.md)에 있습니다.
- **채택하지 않은 대안 1**: v1의 인가 결함(역할 확인 누락, 소유자 확인 누락)을 Nest.js로 다시 구현하기.
- **채택하지 않은 대안 2**: v1처럼 `vulnerable`과 `fixed` 두 브랜치를 두기.
- **이유**: 대안 1은 v1의 반복입니다. v1에서는 세션이 위조되지 않았다는 것을 인가 판단의 전제로 두었고, 인증 계층에는 결함을 넣지 않았습니다. v2에서는 API를 분리하면서 인증 계층에 Guard, 요청 로그, 토큰 전달을 새로 추가했습니다. 그래서 v2의 결함은 새로 추가한 코드에 넣습니다. 대안 2는 의존성을 올릴 때마다 두 브랜치를 같이 고쳐야 하고, 결함이 있는 브랜치가 계속 남습니다.
- **감수하는 것**: v2에는 인가 결함이 없습니다. 소유자 확인은 v1 `fixed`의 정책 함수 방식을 API로 옮기고 테스트로만 검증합니다. 결함을 모아 보려면 태그 다섯 쌍을 차례로 봐야 합니다. 결함 커밋에서 테스트가 실패한다는 것은 CI 기록에 남지 않고 PR 설명에만 남습니다.
- **변경 1 (범위)**: 입력 처리 결함 세 개(SQL 인젝션, 저장형 XSS, request body의 사용자 id 신뢰)를 더해 여덟 개가 됐습니다. 마지막 것은 인가에 속하므로, 위의 "v2에는 인가 결함이 없습니다"는 "v1에서 다룬 두 유형(역할 확인 누락, 조회할 때 소유자 확인 누락)을 반복하지 않습니다"로 바뀝니다.
- **변경 2 (순서)**: "테스트 → 결함 → 수정"을 "결함이 있는 구현 → 확인 → 테스트 → 수정"으로 바꿨습니다. 제대로 만든 코드에 결함을 나중에 넣으면 수정 커밋이 되돌리기가 되고, 결함을 찾아서 고치는 흐름이 기록에 남지 않습니다. 바꾼 순서에서는 결함 태그의 코드로 API를 띄워 재현한 결과를 진단 보고서로 남깁니다. 태그는 그대로 결함마다 두 개입니다.

## 10. 이 저장소의 문서에서 RBAC은 앱의 역할을 뜻한다

- **고른 것**: 이 저장소의 문서에서 RBAC은 앱의 역할(학생, 강사, 관리자)로 허용 여부를 정하는 규칙을 뜻합니다. ABAC은 요청한 사람과 대상의 속성을 비교하는 규칙(요청한 사람이 신청자인가, 그 강의의 담당 강사인가)을 뜻합니다. 둘 다 `apps/api/src/authz/policy.ts`의 `can()`에 있습니다.
- **이유**: 쿠버네티스에도 RBAC(Role, RoleBinding)이 있고, 2단계에서 그것을 따로 다룹니다. 같은 낱말이 두 계층에 있어서, 쿠버네티스 쪽은 항상 "쿠버네티스 RBAC"이라고 적어 구분합니다.

## 11. 여러 명이 동시에 신청해도 정원이 초과되지 않도록 행 단위 락을 쓴다

- **문제**: 정원 확인을 "신청 수를 조회하고, 정원보다 적으면 삽입한다"로 만들면 두 요청이 동시에 올 때 정원을 넘습니다. 두 요청이 모두 삽입 전의 신청 수를 조회하기 때문입니다. 정원이 1명이고 신청이 없는 강의에 요청 A와 B가 동시에 왔을 때를 아래 두 표에 순서대로 적었습니다.

  락이 없을 때:

  | 순서 | 요청 A | 요청 B |
  |---|---|---|
  | 1 | 신청 수 조회: 0명 | |
  | 2 | | 신청 수 조회: 0명 |
  | 3 | 삽입 | |
  | 4 | | 삽입 |

  정원이 1명인 강의에 2명이 들어갑니다.

  행 단위 락을 쓸 때:

  | 순서 | 요청 A | 요청 B |
  |---|---|---|
  | 1 | 강의 행에 락 | |
  | 2 | 신청 수 조회: 0명 | 락 대기 |
  | 3 | 삽입, 커밋 | 락 대기 |
  | 4 | | 강의 행에 락, 신청 수 조회: 1명 |
  | 5 | | 409 |

  정원이 1명인 강의에 1명만 들어갑니다.

- **고른 것**: 신청을 받을 때 그 강의의 행에 행 단위 락(row-level lock)을 겁니다(`SELECT … FOR UPDATE`, pessimistic locking). 락을 건 요청이 끝날 때까지 같은 강의에 온 다른 요청은 기다립니다. 락, 신청 수 조회, 삽입은 트랜잭션 하나로 처리합니다. 코드는 `apps/api/src/enrollments/enrollments.service.ts`의 `create`입니다.
- **중복 신청**: 같은 학생이 같은 강의를 두 번 신청하면 DB가 `(userId, courseId)` 고유 제약 조건으로 두 번째 신청을 저장하지 않고, API는 두 번째 요청에 409로 응답합니다. 같은 학생이 같은 강의를 동시에 여러 번 신청해도 DB는 신청 한 건만 저장하고, API는 나머지 요청에 409로 응답합니다.
- **채택하지 않은 대안**:
  - 버전 번호로 충돌 감지 (optimistic locking): 락 없이 진행하고 충돌하면 다시 시도합니다. 신청이 한 강의에 몰리면 충돌과 재시도가 많아집니다.
  - 트랜잭션 격리 수준 SERIALIZABLE과 재시도: DB가 충돌을 감지해 한쪽을 실패시킵니다. 실패한 요청을 다시 시도하는 코드가 필요합니다.
  - 신청 수 컬럼과 조건부 `UPDATE`: 강의에 신청 수를 저장하고, 정원보다 적을 때만 1을 더하는 `UPDATE`를 실행합니다. 확인과 증가가 SQL 한 문장이라 가장 빠릅니다. 신청 수가 두 곳(컬럼, 신청 테이블의 행 수)에 있게 되어 취소할 때 함께 맞춰야 합니다.
  - 세 대안은 구현해 보지 않았습니다.
- **이유**: 처리 순서(락, 조회, 삽입)가 코드에 그대로 보입니다. 신청 수를 한 곳에만 저장합니다. 락이 DB에 있어서 API 인스턴스가 여러 개여도 적용됩니다.
- **확인**: 정원이 1명인 강의에 학생 4명이 동시에 신청하는 테스트를 10회 반복합니다(`apps/api/test/enrollments-write.test.mjs`). 매번 API는 요청 1건에 201로, 나머지 요청 3건에 409로 응답합니다. `FOR UPDATE`를 제거하면 이 테스트가 실패하는 것을 확인했습니다.
- **감수하는 것**: 같은 강의에 온 요청은 한 번에 하나씩 처리합니다. 다른 강의에 온 요청은 기다리지 않습니다. 부하 테스트는 하지 않았습니다.

## 12. Prisma CLI의 의존성 `mysql2`를 patched 버전으로 바꾼다

- **상황**: `prisma@7.10.1`은 `mysql2`를 `3.24.4`로 고정합니다. `npm audit`은 `mysql2@3.24.4`에 high 권고 GHSA-f763-mv98-7rv9(SQL injection)를 보고합니다. 권고의 patched 버전은 `3.25.0`입니다. 예외 목록 `.github/audit-exceptions.api.json`에 GHSA-f763-mv98-7rv9가 없으므로 CI의 `audit (api)` job이 실패했습니다.
- **고른 것**: `apps/api/package.json`의 `overrides`에 `"mysql2": "3.25.0"`을 추가했습니다(커밋 `214084c`). `prisma`는 `7.10.1`로 두었습니다. `overrides`를 추가한 뒤에 `npm ci --ignore-scripts`, `npm run db:generate`, `npm run build`, `npm run db:migrate`, `npm run db:seed`, `npm test`를 실행했고 API 테스트 173건이 통과했습니다. `node .github/scripts/audit-gate.mjs .github/audit-exceptions.api.json apps/api`는 "권고 0건"을 출력했습니다.
- **채택하지 않은 대안**:
  - 예외 목록에 사유와 만료일을 적기: `apps/api/prisma/schema.prisma`의 `provider`는 `postgresql`이고, `apps/api/src`에는 `mysql2`를 import하는 코드가 없습니다. 예외 목록에 적을 사유는 있습니다. patched 버전이 있으므로 예외 목록에 적지 않고 `overrides`로 버전을 바꿨습니다.
  - `prisma`를 `8.0.1`로 올리기: `prisma@8.0.1`은 `mysql2`를 `3.26.1`로 고정합니다. 2026-12-25에 npm 레지스트리에 있는 `@prisma/client`와 `@prisma/adapter-pg`의 최신 버전은 `7.10.1`입니다. `prisma`만 `8.0.1`로 올리면 `prisma`, `@prisma/client`, `@prisma/adapter-pg`의 버전이 서로 달라집니다.
- **감수하는 것**: 이 저장소는 `prisma@7.10.1`이 고정한 `3.24.4`가 아닌 `mysql2@3.25.0`을 씁니다. Prisma가 `mysql2`를 `3.25.0` 이상으로 고정한 버전을 내면 `prisma`를 올리고 `overrides`에서 `mysql2`를 지웁니다.

## 13. refresh token 교체에 유예 시간(30초)을 두고, 유예 시간 안에 온 이전 refresh token에는 401로만 응답한다

- **문제**: API는 폐기된 refresh token을 받으면 재사용으로 판단하고, `familyId`가 같은 refresh token을 모두 폐기합니다([`apps/api/src/auth/auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L144-L154) 144\~154행의 `revokeFamilyIfActive`). 브라우저의 탭 두 개가 같은 `refresh` 쿠키로 동시에 요청하면, API는 한 요청에서 refresh token을 교체(refresh token rotation)하고, 다른 요청에서는 방금 폐기한 refresh token을 받습니다. 유예 시간이 없으면 API는 둘째 요청을 재사용으로 판단하고, 첫째 요청에서 발급한 refresh token을 폐기합니다.
- **측정 (유예 시간을 두기 전의 코드)**: 실제 브라우저(chrome-headless-shell)에서 `student3`으로 로그인하고 `session` 쿠키를 삭제한 뒤, 경우마다 5번씩 실행했습니다. API의 요청 로그에서 `POST /auth/refresh`의 상태 코드를 세고, DB에서 `student3`의 폐기되지 않은 행의 수를 셌습니다.

  | 경우 | `POST /auth/refresh`의 상태 코드 | 폐기되지 않은 행 |
  |---|---|---|
  | 탭 하나에서 신청하는 화면을 열고 신청한 뒤 내 신청 내역 화면을 엶 | 5번 모두 200 한 번 | 1 |
  | 탭 두 개에서 `/enrollments`와 `/enrollments/new`를 동시에 엶 | 5번 모두 200과 401 | 0 |
  | 다른 사이트의 페이지가 20ms 간격으로 최상위 GET 이동을 두 번 일으킴 | 5번 가운데 2번은 200과 401, 3번은 200 한 번 | 200과 401인 2번은 0 |

- **고른 것**: 교체한 지 30초가 지나지 않은 이전 refresh token을 받으면, API는 어떤 refresh token도 폐기하지 않고 401로 응답합니다. 새 refresh token은 발급하지 않습니다.
  - 값: [`apps/api/src/auth/refresh-token.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/c2f3b8b/apps/api/src/auth/refresh-token.ts#L9) 9행 `ROTATION_GRACE_SECONDS = 30`. Okta의 "Grace period for token rotation"의 기본값과 같습니다. 기본값 30초와 범위 0\~60초는 같은 페이지의 "Enable refresh token rotation" 절차에 적혀 있습니다([Okta, Refresh tokens](https://developer.okta.com/docs/guides/refresh-tokens/main/)).
  - 교체한 시각의 기록: [`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L84) 84행 `UPDATE refresh_tokens SET "revokedAt" = now(), "rotatedAt" = now() WHERE id = ${row.id} AND "revokedAt" IS NULL`.
  - 유예 시간의 비교: [`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L136) 136행 `"rotatedAt" > now() - make_interval(secs => ${ROTATION_GRACE_SECONDS})`. 기록과 비교에 모두 DB의 `now()`를 씁니다. API 인스턴스가 여러 개이고 인스턴스의 시각이 서로 달라도 같은 시계로 비교합니다.
  - 적용한 곳: `auth.service.ts` [74행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L74)과 [100행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L100) `if (!(await this.inRotationGrace(row.id))) await this.revokeFamilyIfActive(row, nowMs);`.
  - Next.js 서버: [`apps/web/middleware.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/c2f3b8b/apps/web/middleware.ts#L21) 21행 `if (refreshed.status !== 401) res.cookies.set(REFRESH_COOKIE, '', { path: '/', maxAge: 0 });`. 미들웨어는 API가 401로 응답하면 `refresh` 쿠키를 삭제하지 않습니다.
- **측정 (유예 시간을 둔 뒤의 코드, 30초)**: 같은 방법으로 5번씩 실행했습니다.

  | 경우 | 결과 |
  |---|---|
  | 탭 두 개에서 `/enrollments`와 `/enrollments/new`를 동시에 엶 | 5번 모두 폐기되지 않은 행 1. 한 탭은 `/login`으로 이동함 |
  | 다른 사이트의 페이지가 20ms 간격으로 최상위 GET 이동을 두 번 일으킴 | 5번 모두 `POST /auth/refresh` 200 한 번 |

- **채택하지 않은 대안**: 세 방식을 환경 변수로 고르는 측정용 코드를 저장소 밖에 만들어 견주었습니다. 측정용 코드의 유예 시간은 10초이고, 교체로 폐기한 행은 `revokedReason` 열로 표시했습니다. 이 코드는 커밋하지 않았습니다.
  - 유예 시간을 두지 않기: 처음에 고른 방식입니다. 위의 측정에서 탭 두 개가 동시에 요청하면 폐기되지 않은 행이 0이 되어서 바꿨습니다.
  - 유예 시간 안에 온 이전 refresh token에 새 refresh token을 하나 더 발급하고 200으로 응답하기: 측정용 코드에서 API가 사용자의 refresh token을 교체한 직후(1초 안)에 공격자가 그 사용자의 이전 refresh token을 보내자, API는 200으로 응답했습니다. 공격자가 받은 access token으로 보낸 `GET /auth/me`에도 API는 200으로 응답했습니다. 같은 요청에 고른 방식은 401로 응답했습니다(방식마다 한 번).
  - 견준 결과(측정용 코드, 실제 브라우저에서 같은 `refresh` 쿠키로 `GET /api/enrollments/e1`을 두 번 동시에 보냄, 방식마다 12번):

    | 방식 | 동시에 보낸 두 요청 | 그다음 요청 |
    |---|---|---|
    | 유예 시간을 두지 않음 | 200과 401 | 401 |
    | 새 refresh token을 하나 더 발급 | 200과 200 | 200 |
    | 고른 방식 | 200과 401 | 200 |

  - 미들웨어가 API의 401에도 `refresh` 쿠키를 삭제하기: 측정용 코드에서 미들웨어가 실패한 응답을 500ms 늦게 보내게 하고 고른 방식으로 4번씩 실행했습니다. 쿠키를 삭제하면 4번 모두 브라우저에 `refresh` 쿠키가 없었고 그다음 요청은 401이었습니다. 삭제하지 않으면 4번 모두 그다음 요청은 200이었습니다.
  - API 인스턴스 두 개가 같은 DB를 쓰는 경우도 측정용 코드로 방식마다 한 번 실행했습니다. 결과는 API 인스턴스가 하나일 때와 같았습니다.
- **확인**: [`apps/api/test/refresh-token.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/test/refresh-token.test.mjs#L204) 204행과 214행의 테스트, [`apps/web/tests/refresh.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/c2f3b8b/apps/web/tests/refresh.test.mjs#L63) 63행의 테스트.
- **감수하는 것**:
  - 공격자가 훔친 refresh token을 교체한 지 30초 안에 보내면 API는 401로 응답하고, 재사용으로 판단하지 않습니다. 30초가 지난 뒤에 보내면 재사용으로 판단합니다.
  - 탭 두 개가 동시에 요청하면 401을 받은 탭은 `/login`으로 이동합니다.
  - 미들웨어가 적용되는 `/api/admin/`과 `/api/enrollments/` 경로([`apps/web/middleware.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/web/middleware.ts#L51) 51행의 `matcher`)의 요청은 `/login`으로 이동하지 않고 401을 받습니다([`apps/web/middleware.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/web/middleware.ts#L35-L37) 35\~37행 `if (req.nextUrl.pathname.startsWith('/api/')) { return NextResponse.json({ error: 'unauthorized' }, { status: 401 }); }`). 신청(`POST /api/enrollments`)과 신청 취소(`DELETE /api/enrollments/:id`)가 이 401을 받으면 Next.js 서버는 그 요청을 API에 보내지 않습니다. 신청하는 화면에는 "신청 실패 (401)"이 표시되고([`enroll-form.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/web/app/enrollments/new/enroll-form.tsx#L23) 23행), 취소 버튼은 `window.alert`로 "취소 실패 (401)"을 알립니다([`cancel-button.tsx`](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/web/app/enrollments/cancel-button.tsx#L8) 8행).
  - API가 교체한 뒤에 응답이 브라우저에 도착하지 않으면, 사용자는 다시 로그인해야 합니다.
  - 재사용 탐지는 `familyId`가 같은 refresh token만 폐기합니다([`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L152) 152행 `updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: now } })`). API는 로그인 요청마다 새 `familyId`를 저장합니다([`auth.service.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/api/src/auth/auth.service.ts#L48) 48행 `familyId: randomUUID()`). 그래서 같은 사용자가 다른 로그인으로 받은 refresh token은 폐기하지 않습니다. 다른 기기에서 로그인해 받은 것과, 같은 브라우저에서 다시 로그인하기 전에 받은 것이 모두 해당합니다. 공격자가 그 refresh token을 가지고 있으면, 재사용이 탐지된 뒤에도 그 refresh token의 `expiresAt`까지 교체할 수 있습니다.
- **확인하지 않은 것**:
  - 유예 시간을 둔 뒤의 측정에서 브라우저에 남은 `refresh` 쿠키가 교체한 refresh token인지는 확인하지 않았습니다.
  - 동시에 보낸 두 요청의 응답이 브라우저에 도착한 순서는 기록하지 않았습니다.
  - 위의 측정은 재사용 탐지가 `userId`가 같은 refresh token을 모두 폐기하던 코드로 했습니다. 폐기하는 범위를 `familyId`로 바꾼 뒤에는 브라우저로 다시 측정하지 않았습니다.
  - 측정용 코드로 한 측정은 30초로 다시 하지 않았습니다. 새 refresh token을 하나 더 발급하는 방식은 저장소의 코드로 측정하지 않았습니다.
  - 측정에 쓴 스크립트와 결과 파일은 저장소에 없습니다.
