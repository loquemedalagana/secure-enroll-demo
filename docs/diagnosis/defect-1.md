# 결함 1 진단 보고서: 전체 신청 목록 조회의 인증 누락 (`@UseGuards` 미적용)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-1` 로컬 API (`http://127.0.0.1:4000`) |
| 경로 | `GET /admin/enrollments` |
| 분류 | OWASP Top 10 2025 A07 Authentication Failures / CWE-306 (중요 기능의 인증 누락) |
| 위험도 | 높음 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | PEP(정책 시행 지점). `AdminController`에 인증·인가 Guard가 적용되지 않아 `can()`이 호출되지 않음 |
| 상태 | 조치 완료 (`v2-fix-1`) |

## 1. 요약

`AdminController`에 `@UseGuards`가 빠져 있어, `GET /admin/enrollments`가 토큰 검증 없이 모든 신청의 사용자 id, 강의 id, 전화번호를 반환합니다. 비로그인 요청이나 학생 토큰 요청 모두 동일한 200 응답을 받습니다.

| 위험도 근거 | 내용 |
|---|---|
| 높이는 쪽 | 인증 없이 경로(`GET /admin/enrollments`)만 알면 단일 요청으로 전체 신청자의 전화번호를 조회할 수 있음 |
| 낮추는 쪽 | 조회 전용 경로라 데이터 변조(무결성 침해)는 불가하고, 비밀번호 해시나 토큰은 포함되지 않음 |

## 2. 재현 절차

```bash
git checkout v2-defect-1
docker compose up -d --wait
cd apps/api
cp .env.example .env
npm ci --ignore-scripts
npm run db:generate && npm run build
npm run db:migrate && npm run db:seed
npm start
```

토큰 없이 요청:

```bash
curl -i http://127.0.0.1:4000/admin/enrollments
```

응답(전화번호 마스킹):

```http
HTTP/1.1 200 OK
Cache-Control: no-store
Content-Type: application/json; charset=utf-8

[{"id":"e1","userId":"u1","courseId":"c1","phone":"010-****-****"},
 {"id":"e2","userId":"u2","courseId":"c1","phone":"010-****-****"},
 {"id":"e3","userId":"u2","courseId":"c2","phone":"010-****-****"}]
```

재현 스크립트(`main` 기준):

```bash
node .github/scripts/defects/defect-1.mjs
```

```text
결함 1: 전체 신청 목록(GET /admin/enrollments)의 인증·인가
대상: http://127.0.0.1:4000
- GET /admin/enrollments (토큰 없음)
    → 상태 200 · 3건 · 필드: courseId, id, phone, userId
- GET /admin/enrollments (학생 토큰)
    → 상태 200 · 3건 · 필드: courseId, id, phone, userId
판정: 취약
```

정상이라면 비로그인 요청은 401, 학생 토큰 요청은 403이어야 합니다.

## 3. 원인

```mermaid
flowchart LR
  req1(["GET /enrollments/e2<br/>토큰 없음"])
  req2(["GET /admin/enrollments<br/>토큰 없음"])

  subgraph c1["EnrollmentsController · @UseGuards 있음"]
    g1["인증 Guard<br/>토큰 확인"] --> g2["인가 Guard<br/>권한 확인 · can()"] --> h1["핸들러"]
  end
  subgraph c2["AdminController · @UseGuards 없음"]
    h2["전체 신청 목록 핸들러<br/>토큰 확인과 권한 확인 없이<br/>실행됨"]
  end

  req1 --> g1
  g1 -. "401" .-> out1(["거부"])
  req2 --> h2
  h2 --> out2(["200 · 전체 신청 3건"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  class g1,g2,out1 safe
  class h2,out2 danger
  style c1 fill:none,stroke:#0F6E56
  style c2 fill:none,stroke:#A32D2D,stroke-dasharray:4 3
  linkStyle 4,5 stroke:#A32D2D,stroke-width:2px
```

- Guard를 전역 등록하지 않고 컨트롤러마다 `@UseGuards(AuthGuard, AuthzGuard)`를 붙였습니다([`auth.controller.ts` 10행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/auth/auth.controller.ts#L10), [`enrollments.controller.ts` 8행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/enrollments.controller.ts#L8)).
- [`admin.controller.ts` 5행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts#L5)에 `@UseGuards`가 누락되었습니다. 핸들러에 `@Authorize('admin:read')`([11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts#L11))가 붙어 있어도 인가 Guard([`authz.guard.ts` 34~51행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/authz/authz.guard.ts#L34-L51)) 자체가 실행되지 않습니다.
- 결함 태그의 기존 테스트 59건 중 `GET /admin/enrollments` 테스트는 관리자 토큰으로 호출하는 1건뿐([`enrollments.test.mjs` 58행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/test/enrollments.test.mjs#L58))이라 결함을 놓쳤습니다.

### 3.1 회귀 테스트

`apps/api/test/guard-coverage.test.mjs`에 3건을 추가했습니다.

```mermaid
flowchart LR
  req(["GET /admin/enrollments"])

  subgraph guard["Guard가 차례로 확인하는 것"]
    s1{{"1 공개 경로인가<br/>PEP"}}
    s2{{"2 토큰이 유효한가<br/>인증"}}
    s3{{"3 can()이 허용하는가<br/>PE · RBAC"}}
    s1 -- "아니요" --> s2 -- "예" --> s3
  end

  req -- "Guard가 적용되면" --> s1
  s3 -- "예" --> h["전체 신청 목록 핸들러<br/>관리자"]
  s2 -. "아니요" .-> r401(["401"])
  s3 -. "아니요" .-> r403(["403"])
  req == "Guard가 적용되지 않으면 (결함 1)" ==> h

  t3["테스트 3<br/>API의 모든 경로에<br/>Guard가 적용되는가"] -.- s1
  t1["테스트 1<br/>토큰 없이 401"] -.- r401
  t2["테스트 2<br/>학생과 강사는 403"] -.- r403

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef test fill:#E6F1FB,stroke:#185FA5,color:#0C2D50
  class s1,s2,s3,r401,r403,h safe
  class t1,t2,t3 test
  style guard fill:none,stroke:#0F6E56
  linkStyle 6 stroke:#A32D2D,stroke-width:3px
```

| 테스트 | 검증 내용 | 보안 관점 |
|---|---|---|
| 1. 토큰 없이 401 | 비로그인 요청 시 401 및 `{ "error": "unauthorized" }` 반환 | 인증 및 PEP 적용 여부 |
| 2. 학생·강사 403 / 관리자 200 | 역할별 인가 결과 확인 | RBAC([`policy.ts` 28~29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/authz/policy.ts#L28-L29)) |
| 3. API 전체 경로 커버리지 | `PUBLIC_ROUTES` 외 모든 등록 경로가 비로그인 시 401 반환 | 신규 컨트롤러 포함 PEP 누락 방지 |

`v2-defect-1`에서 3건 모두 실패합니다. 반면 `can()`을 직접 호출하는 단위 테스트([`policy.test.mjs` 17~28행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/test/policy.test.mjs#L17-L28))는 통과합니다.

### 3.2 접근통제 구성 요소 분석

| 구성 요소 | 역할 | 결함 상태 (`v2-defect-1`) | 코드 위치 |
|---|---|---|---|
| 주체 | 토큰 검증 후 DB에서 역할 조회 | 인증 Guard 미실행 (`authenticate`, `req.user` 생략) | [`auth.guard.ts` 28~31행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/auth/auth.guard.ts#L28-L31) |
| 객체 | 전체 신청 목록 (id·강의·전화번호) | 핸들러가 `listAll()` 결과를 그대로 반환 | [`enrollments.service.ts` 26행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/enrollments.service.ts#L26) |
| 행위 | `@Authorize('admin:read')` | 인가 Guard 미실행으로 메타데이터 미참조 | [`admin.controller.ts` 11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts#L11) |
| 판단 (PE) | `can()` (RBAC: `admin`만 허용) | 호출되지 않음 (단위 테스트는 통과) | [`policy.ts` 28~29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/authz/policy.ts#L28-L29) |
| **시행 (PEP)** | 인증·인가 Guard | **컨트롤러에 `@UseGuards` 누락 (결함 원인)** | [`admin.controller.ts` 5행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/enrollments/admin.controller.ts#L5) |

결함이 `can()` 규칙이 아닌 호출 이전의 인증 누락에 있으므로 CWE-306으로 분류했습니다.

## 4. 조치

### 4.1 조치 방안 비교

`v2-defect-1` 기준 API에 등록된 경로는 7개이며(공개 3개: `GET /health/live`, `GET /health/ready`, `POST /auth/login` / 보호 4개: `GET /auth/me`, `GET /enrollments`, `GET /enrollments/:id`, `GET /admin/enrollments`), Guard가 전역 등록되지 않은 상태입니다([`auth.module.ts` 9~10행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-1/apps/api/src/auth/auth.module.ts#L9-L10)).

| 기준 | 방안 1: 컨트롤러에 `@UseGuards` 추가 | 방안 2: `APP_GUARD` 전역 등록 (채택) |
|---|---|---|
| 데코레이터 누락 시 | 해당 컨트롤러 전체가 비인증 공개됨 | 비로그인 401, `@Authorize` 누락 시 403 (fail-closed) |
| 신규 컨트롤러 추가 시 | 매번 `@UseGuards` 작성 필요 | 별도 작업 불필요 |
| 변경 범위 | 1개 파일 | 4개 파일 (모듈 1, 컨트롤러 3) |
| 관리 대상 목록 | 보호할 컨트롤러 전체 | 공개 경로만 (현재 3개) |

- **채택 이유**: 근본 원인은 누락 시 자동으로 공개되는 opt-in 구조입니다. 전역 등록으로 기본 거부를 강제하고, 운영 중인 긴급 패치 상황이 아니므로 방안 2를 바로 적용했습니다.
- **등록 위치**: 인증 모듈(`auth.module.ts`) 대신 최상위 모듈(`app.module.ts`)을 선택해 예외 필터, `ValidationPipe`, 전역 Guard 두 개를 한 파일에서 확인할 수 있게 했습니다.
- **트레이드오프**: 컨트롤러 파일만 봐서는 Guard 적용 여부가 드러나지 않으며, `@Public`을 잘못 붙이는 실수는 `guard-coverage.test.mjs`의 `PUBLIC_ROUTES` 대조 테스트로 방어합니다. 전역 Guard 순서(인증 → 인가)가 바뀌어도 `authz.guard.ts` 31~32행이 `req.user` 부재로 401을 던져 fail-closed를 유지합니다.

### 4.2 적용 내역

수정 커밋과 정리 커밋을 분리했습니다(`v2-fix-1`은 두 번째 커밋).

| 커밋 | 변경 내용 | 동작 변화 |
|---|---|---|
| [`03c73da`](https://github.com/loquemedalagana/secure-enroll-demo/commit/03c73da) | [`app.module.ts` 15~18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-1/apps/api/src/app.module.ts#L15-L18)에 `AuthGuard`, `AuthzGuard`를 `APP_GUARD`로 전역 등록 | `GET /admin/enrollments` 비로그인 401, 학생 403 |
| [`fd7bea0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/fd7bea0) | 컨트롤러·모듈의 중복 `@UseGuards` 및 Guard 등록 제거 | 없음 |

```mermaid
flowchart LR
  req1(["GET /enrollments/e2<br/>토큰 없음"])
  req2(["GET /admin/enrollments<br/>토큰 없음"])
  req3(["GET /health/live<br/>토큰 없음"])

  subgraph pep["전역 Guard · app.module.ts"]
    g1["인증 Guard<br/>토큰 확인"] --> g2["인가 Guard<br/>권한 확인 · can()"]
  end

  req1 --> g1
  req2 --> g1
  req3 --> g1
  g1 -. "401" .-> out1(["거부"])
  g1 -- "@Public" --> h3["Health 핸들러"]
  g2 --> h1["Enrollments · Admin 핸들러"]

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  class g1,g2,out1 safe
  style pep fill:none,stroke:#0F6E56
```

## 5. 조치 뒤 재확인

```bash
node .github/scripts/defects/defect-1.mjs --expect blocked
```

```text
결함 1: 전체 신청 목록(GET /admin/enrollments)의 인증·인가
- GET /admin/enrollments (토큰 없음)
    → 상태 401 · 필드: error
- GET /admin/enrollments (학생 토큰)
    → 상태 403 · 필드: error
판정: 차단
```

| 확인 항목 | 결함 상태 (`v2-defect-1`) | 조치 후 (`v2-fix-1`) |
|---|---|---|
| 비로그인 요청 | 200 (3건) | 401 |
| 학생 토큰 | 200 (3건) | 403 |
| 관리자 토큰 | 200 (3건) | 200 (3건) |
| 공개 경로 (`GET /health/live`) | 200 | 200 |
| API 테스트 | 62건 중 3건 실패 | 62건 전체 통과 |

### CI 실행 기록

| 시점 | 커밋 | `api` job | 실행 |
|---|---|---|---|
| 회귀 테스트 추가 | `fea395d` | 실패 (62건 중 3건) | [45597908796](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45597908796) |
| 수정 적용 | `a691eca` | 통과 (62건) | [45758558647](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45758558647) |

*(로그 보존 기간 90일 경과 후에도 `defects.yml` 워크플로에서 동일 결과를 재현할 수 있습니다.)*
