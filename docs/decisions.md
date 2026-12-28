# 설계 결정 기록

v2에서 선택한 설계, 채택하지 않은 대안, 그리고 감수하는 트레이드오프를 기록합니다. 결정이 바뀌면 지우지 않고 아래에 이력을 이어 적습니다.

## 1. 앱마다 독립된 package (`npm workspaces` 미사용)

- **선택**: `apps/web`과 `apps/api`가 각각 독립된 `package.json`과 `package-lock.json`을 유지합니다.
- **대안**: 루트에 단일 lock 파일을 두는 `npm workspaces`.
- **이유**: 두 앱이 공유하는 코드가 없습니다. lock 파일이 분리되어 있으면 의존성 권고 예외 목록을 앱별로 관리할 수 있고(웹 14건, API 0건), 이미지 빌드 컨텍스트도 앱 폴더 하나로 끝납니다.
- **트레이드오프**: 루트에서 한 번에 설치·테스트하는 명령이 없고, 역할 이름 같은 작은 타입은 양쪽에 중복 선언합니다.

## 2. 토큰은 API가 직접 발급하고 검증한다

- **선택**: API가 로그인 시 서명 토큰을 발급하고 요청마다 직접 검증합니다. Next.js 서버는 `session` 쿠키를 `HttpOnly`로 설정하고, API 호출 시 쿠키 값을 `Authorization` 헤더로 전달합니다. 서명 키는 API에만 둡니다.
- **대안**: 웹이 세션을 발급하고 API에는 웹이 서명한 단기 토큰을 전달하는 방식.
- **이유**: 대안에서는 Next.js 서버가 침해될 경우 공격자가 웹의 서명 키로 임의의 사용자를 위조·사칭할 수 있습니다. 서명 키를 API에만 두면 웹이 침해돼도 토큰 위조가 불가능하며, 피해 범위가 침해 기간 중 웹을 거친 사용자로 한정됩니다.
- **트레이드오프**: 토큰이 유출되면 만료 전까지 클러스터 내부 어디서든 해당 사용자로 API를 호출할 수 있습니다(호출자 검증은 서비스 간 통제 범위).
- **2026-11-29 추가 (토큰 형식)**:
  - **선택**: JWT(HS256) 형식(`<헤더>.<페이로드>.<서명>`)을 외부 JWT 라이브러리 없이 `node:crypto`(`createHmac`, `timingSafeEqual`)로 직접 구현했습니다([`apps/api/src/auth/token.ts`](../apps/api/src/auth/token.ts)).
  - **이유**: 감사 대상 의존성을 줄이기 위해서입니다(`jose` 1개, `jsonwebtoken` 15개, `@nestjs/jwt` 38개 패키지 추가). 필요한 기능은 HS256 발급·검증뿐입니다.
  - **대안**: RS256(비대칭 키). 발급 서버와 검증 서버가 다르면 부인 방지를 위해 필요하지만, 이 저장소는 API가 발급과 검증을 모두 맡으므로 대칭 키(HS256)로 충분합니다.
  - **페이로드**: `sub`(사용자 id)와 `exp`(만료 시각)만 포함합니다(암호화 미적용). API는 세션 저장소를 두지 않고 `role`을 요청마다 DB에서 조회합니다.
  - **트레이드오프**: `verifyToken`이 형식·서명·`alg: "HS256"`·만료를 직접 검증합니다([`token.test.mjs`](../apps/api/test/token.test.mjs)). 다중 알고리즘이나 키 교체는 지원하지 않습니다.

## 3. API 테스트는 빌드 결과물을 띄워 `node --test`로 실행한다

- **선택**: `tsc`로 빌드한 `dist/main.js`를 별도 프로세스로 띄우고 실제 PostgreSQL에 연결해 `fetch`로 테스트합니다.
- **대안**: Nest.js 기본 템플릿의 vitest + supertest.
- **이유**: 테스트용 의존성이 늘지 않고, 배포 형태와 동일한 빌드 산출물을 검증할 수 있으며, 웹 테스트와 형식을 맞춰 v1 권한 매트릭스와 1:1 대응할 수 있습니다.
- **트레이드오프**: 테스트 전 빌드가 필요하고, Nest 테스트 모듈 기반의 의존성 모킹 단위 테스트는 쓰지 않습니다.
- **2026-11-27 추가**: 신청 생성·취소 테스트 추가 후 DB 동시 변경 충돌을 막기 위해 `--test-concurrency=1`로 순차 실행합니다(실행 시간 약 1.7초 → 4.7초).

## 4. Nest CLI와 기본 템플릿 부가 구성을 쓰지 않는다

- **선택**: 빌드는 `tsc`만 사용하고, `@nestjs/observe`, `@nestjs/mau`, 기본 lint·포맷터, vitest는 제외했습니다.
- **이유**: 외부 서비스 미연동 원칙과 의존성 최소화 때문입니다(API lock 파일 263개, high 이상 권고 예외 0건).
- **트레이드오프**: `nest generate`, `nest start --watch` 같은 편의 명령이 없습니다.

## 5. lint는 `apps/web`에만 보안 규칙 3종으로 적용했다 (oxlint)

- **초기 상태 (2026-11-23, [`c373e10`](https://github.com/loquemedalagana/secure-enroll-demo/commit/c373e10))**: 코드 규모가 작아(API 파일 10개) lint 도입을 보류했습니다.
- **2026-11-29 추가 (`apps/web`에 oxlint 1.95.0 도입, [`34781a3`](https://github.com/loquemedalagana/secure-enroll-demo/commit/34781a3))**:
  - **선택**: `no-restricted-globals`(`localStorage`, `sessionStorage`), `no-restricted-properties`(`document.cookie`, `window.localStorage`, `window.sessionStorage`), 이후 `v2/09-web-enroll`([`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13))에서 `react/no-danger`를 추가했습니다([`apps/web/.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json)). 기본 `correctness` 범주는 끄고 명시한 보안 규칙만 CI에서 검사합니다.
  - **이유**: 결함 4·7의 재발 방지([결함 4 보고서](diagnosis/defect-4.md) 4.1절, [결함 7 보고서](diagnosis/defect-7.md) 4.1절). ESLint + TypeScript 파서(91개 패키지) 대비 oxlint(20개 패키지, 설치 스크립트 0개)가 의존성 부담이 훨씬 작습니다.
  - **트레이드오프**: 타입 정보가 필요한 `no-floating-promises`와 `eval` 계열 규칙은 넣지 않았고, API에는 아직 lint가 없습니다.

## 6. 의존성 설치 스크립트를 실행하지 않는다 (API)

- **선택**: API는 `npm ci --ignore-scripts`로 설치합니다.
- **이유**: 패키지 설치 시점의 임의 코드 실행을 막기 위해서입니다. 설치 스크립트가 있는 `prisma`와 `@prisma/engines` 없이도 `prisma generate`, `prisma migrate deploy`가 정상 동작함을 확인했습니다.
- **트레이드오프**: 네이티브 빌드 스크립트가 필수인 패키지를 추가할 때는 재검토가 필요합니다.

## 7. Prisma CLI 하위 의존성 `effect`를 patched 버전으로 고정한다

- **상황**: `prisma@7.10.1` → `@prisma/config@7.10.1`이 요구하는 `effect@3.20.0`에 high 권고(`GHSA-7589-6fvf-x4pw`, ReDoS)가 있어 감사 게이트가 실패했습니다.
- **선택**: `package.json`의 `overrides`로 patched 버전 `effect@3.22.5`를 고정하고 `prisma generate`, `migrate deploy`, 테스트 통과를 확인했습니다.
- **대안**: 개발용 CLI이므로 예외 목록에 등록할 수도 있었으나, patched 버전이 있어 직접 해결했습니다.
- **트레이드오프**: Prisma가 공식 검증하지 않은 조합이므로 Prisma가 의존성을 올리면 `overrides`를 제거합니다.

## 8. PostgreSQL은 18.7을 사용한다

- **선택**: `postgres:18.7-alpine3.24`를 다이제스트로 고정해 로컬 `compose.yaml`과 CI에서 동일하게 사용합니다.
- **대안**: 19.0(메이저 첫 릴리스라 제외).

## 9. v2 결함은 인증·입력 계층으로 정하고, 결함당 태그 2개로 남긴다

- **선택**: 인증 계층 5개 + 입력 처리 3개 총 8개 결함을 다루며, 결함마다 `결함 구현(v2-defect-N) → 재현·보고서 → 실패 테스트 → 수정(v2-fix-N)` 순서로 브랜치와 태그를 남깁니다([v2-defects.md](v2-defects.md)).
- **대안**: (1) v1의 인가 결함 재구현(중복이라 제외), (2) `vulnerable`/`fixed` 이중 브랜치 유지(의존성 관리 비용이 커서 제외).
- **트레이드오프**: 결함을 모아 보려면 태그 8쌍을 차례로 확인해야 합니다.

## 10. 문서에서 RBAC은 앱 역할을 뜻한다

- **선택**: 앱 역할(`student`, `instructor`, `admin`) 기반 규칙은 RBAC, 소유자·담당 강사 속성 비교는 ABAC으로 표기하며, 쿠버네티스 쪽은 항상 "쿠버네티스 RBAC"으로 구분합니다.

## 11. 동시 신청 정원 초과 방지에 행 단위 락을 쓴다

- **문제**: 신청 수를 조회한 뒤 삽입하는 구조는 동시 요청 시 둘 다 삽입 전 카운트를 읽어 정원을 초과합니다.

  | 순서 | 락 없음 (요청 A / 요청 B) | 행 단위 락 (요청 A / 요청 B) |
  |---|---|---|
  | 1 | A: 신청 수 조회(0명) | A: 강의 행 락(`SELECT … FOR UPDATE`) |
  | 2 | B: 신청 수 조회(0명) | A: 신청 수 조회(0명) / B: 락 대기 |
  | 3 | A: 삽입 | A: 삽입·커밋 / B: 락 대기 |
  | 4 | B: 삽입 (**정원 1명에 2명**) | B: 락 획득·조회(1명) → **409** |

- **선택**: 트랜잭션 안에서 강의 행에 `SELECT … FOR UPDATE`(pessimistic locking)를 걸고 정원 확인 후 삽입합니다(`enrollments.service.ts` `create`). 중복 신청은 `(userId, courseId)` 고유 제약 조건으로 막고 409를 반환합니다.
- **대안**: optimistic locking(버전 충돌 재시도), `SERIALIZABLE` 격리 수준 + 재시도, 신청 수 컬럼 + 조건부 `UPDATE`(정합성 이중 관리 부담). 세 대안은 구현하지 않았습니다.
- **검증**: 정원 1명 강의에 학생 4명이 동시 신청하는 테스트를 10회 반복해 매번 201 1건 + 409 3건을 확인했고, `FOR UPDATE` 제거 시 실패함도 확인했습니다(`enrollments-write.test.mjs`).
- **트레이드오프**: 같은 강의 신청은 직렬화됩니다(다른 강의는 영향 없음). 부하 테스트는 미수행.

## 12. Prisma CLI 하위 의존성 `mysql2`를 patched 버전으로 교체한다

- **상황**: `prisma@7.10.1`이 고정한 `mysql2@3.24.4`에 high 권고(`GHSA-f763-mv98-7rv9`, SQL injection)가 있어 `audit (api)` job이 실패했습니다.
- **선택**: `apps/api/package.json`의 `overrides`에 `"mysql2": "3.25.0"`을 추가했습니다(커밋 `214084c`). API 테스트 통과 및 `audit-gate.mjs` 권고 0건을 확인했습니다.
- **대안**: PostgreSQL만 사용하므로 예외 등록도 가능했으나 patched 버전으로 직접 해결. `prisma@8.0.1` 상향은 `@prisma/client`·`@prisma/adapter-pg`(7.10.1)와 버전이 어긋나 제외했습니다.
- **트레이드오프**: Prisma가 `mysql2@3.25.0` 이상으로 올리면 `overrides`를 제거합니다.

## 13. refresh token 교체에 30초 유예 시간을 두고, 유예 중 재요청에는 401만 반환한다

- **문제**: 폐기된 refresh token이 들어오면 같은 `familyId` 전체를 폐기합니다([`auth.service.ts` 144~154행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L144-L154)). 그런데 브라우저 탭 두 개가 동시에 refresh를 요청하면 두 번째 요청이 방금 폐기된 토큰을 보내 정상 세션까지 모두 폐기되는 문제가 발생했습니다.
- **도입 전 측정 (chrome-headless-shell, 각 5회)**:

  | 시나리오 | `POST /auth/refresh` 상태 코드 | 남은 활성 행 |
  |---|---|---|
  | 단일 탭 신청 후 내 신청 내역 이동 | 5회 모두 200 1건 | 1 |
  | 두 탭에서 `/enrollments`·`/enrollments/new` 동시 열기 | 5회 모두 200 + 401 | 0 |
  | 외부 페이지가 20ms 간격으로 최상위 GET 2회 발생 | 2회: 200 + 401 / 3회: 200 1건 | 200+401인 2회는 0 |

- **선택**: 교체 후 30초(`ROTATION_GRACE_SECONDS = 30`, Okta 기본값 참고 — [Okta Refresh tokens](https://developer.okta.com/docs/guides/refresh-tokens/main/)) 이내에 이전 refresh token이 오면 family를 폐기하지 않고 401만 반환합니다(새 토큰 미발급).
  - 교체 시각(`rotatedAt`) 기록과 유예 비교 모두 DB의 `now()`를 사용해 다중 API 인스턴스 간 시계 차이를 배제했습니다([`auth.service.ts` 84·136행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/src/auth/auth.service.ts#L84)).
  - Next.js 미들웨어는 API 401 응답 시 `refresh` 쿠키를 지우지 않습니다([`middleware.ts` 21행](https://github.com/loquemedalagana/secure-enroll-demo/blob/c2f3b8b/apps/web/middleware.ts#L21)).
- **도입 후 측정 (30초, 각 5회)**: 두 탭 동시 열기 시 5회 모두 활성 행 1개 유지(한 탭은 `/login` 이동), 외부 20ms 간격 요청 시 5회 모두 200 1건.
- **비교한 대안 (저장소 외부 측정 스크립트, 유예 10초, 각 12회)**:

  | 방식 | 동시 요청 2건 | 후속 요청 |
  |---|---|---|
  | 유예 없음 | 200 + 401 | 401 |
  | 유예 중 새 refresh token 재발급 | 200 + 200 | 200 (단, 1초 내 공격자 재사용에도 200 허용) |
  | **채택 방식 (유예 중 401, 미폐기)** | **200 + 401** | **200** |

- **검증**: [`refresh-token.test.mjs` 204·214행](https://github.com/loquemedalagana/secure-enroll-demo/blob/1b71179/apps/api/test/refresh-token.test.mjs#L204), [`refresh.test.mjs` 63행](https://github.com/loquemedalagana/secure-enroll-demo/blob/c2f3b8b/apps/web/tests/refresh.test.mjs#L63).
- **트레이드오프**:
  - 탈취된 refresh token이 교체 후 30초 이내에 사용되면 401로 거부되지만 family 폐기(재사용 탐지)는 30초 이후부터 동작합니다.
  - 동시 요청 시 401을 받은 탭은 페이지에서는 `/login`으로 이동하고, API 경로(`/api/admin/`, `/api/enrollments/`)에서는 401 오류("신청 실패 (401)" / "취소 실패 (401)")가 표시됩니다.
  - 재사용 탐지는 로그인별 `familyId` 단위로만 폐기하므로, 다른 기기나 이전 로그인으로 발급된 별도 family의 refresh token에는 영향을 주지 않습니다.
- **미확인 사항**: 유예 도입 후 브라우저 측정은 `familyId` 단위 폐기 전환 전(`userId` 단위) 코드로 수행했으며, 외부 비교 스크립트(10초)의 30초 재측정과 응답 도착 순서 기록은 생략했습니다.
