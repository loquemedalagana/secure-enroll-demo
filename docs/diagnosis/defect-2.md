# 결함 2 진단 보고서: 수강생 명단 조회의 인증 누락 (경로 접두사 기반 공개 조건)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-2` 로컬 API (`http://127.0.0.1:4000`) |
| 경로 | `GET /courses/:id/enrollments` |
| 분류 | OWASP Top 10 2025 A07 Authentication Failures / CWE-306 (중요 기능의 인증 누락) |
| 위험도 | 높음 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | PEP(정책 시행 지점). 전역 Guard가 적용되어 있으나 경로가 `/courses`로 시작하면 인증·인가를 건너뜀 |
| 상태 | 조치 완료 (`v2-fix-2`) |

## 1. 요약

공개 경로인 강의 목록(`GET /courses`)을 허용하려고 `isPublic()`에 "경로가 `/courses`로 시작하면 공개" 조건을 넣었습니다. 그 결과 `/courses`로 시작하는 수강생 명단(`GET /courses/:id/enrollments`)까지 인증·인가 없이 200으로 응답해 수강생 전원의 사용자 id와 전화번호가 노출됩니다.

| 위험도 근거 | 내용 |
|---|---|
| 높이는 쪽 | 인증 불필요. 공개된 `GET /courses`에서 모든 강의 id를 바로 얻을 수 있어 전체 수강생 명단 조회 가능 |
| 낮추는 쪽 | 조회 전용이라 데이터 변조는 불가. 한 요청당 강의 1개의 명단만 반환(단, 강의 목록으로 전체 순회 가능) |

## 2. 재현 절차

```bash
git checkout v2-defect-2
docker compose up -d --wait
cd apps/api
cp .env.example .env
npm ci --ignore-scripts
npm run db:generate && npm run build
npm run db:migrate && npm run db:seed
npm start
```

1) 공개 강의 목록에서 강의 id 확인(정상 동작):

```bash
curl -i http://127.0.0.1:4000/courses
# [{"id":"c1","title":"웹 보안 입문"},{"id":"c2","title":"시큐어 코딩 실습"}]
```

2) 토큰 없이 수강생 명단 조회:

```bash
curl -i http://127.0.0.1:4000/courses/c1/enrollments
```

```http
HTTP/1.1 200 OK
Cache-Control: no-store
Content-Type: application/json; charset=utf-8

[{"id":"e1","userId":"u1","courseId":"c1","phone":"010-****-****"},
 {"id":"e2","userId":"u2","courseId":"c1","phone":"010-****-****"}]
```

재현 스크립트(`main` 기준):

```bash
node .github/scripts/defects/defect-2.mjs
```

```text
결함 2: 수강생 명단(GET /courses/:id/enrollments)의 인증·인가
대상: http://127.0.0.1:4000
- GET /courses (토큰 없음, 공개가 맞음)
    → 상태 200 · 2건 · 필드: id, title
- GET /courses/c1/enrollments (토큰 없음)
    → 상태 200 · 2건 · 필드: courseId, id, phone, userId
- GET /courses/c1/enrollments (학생 토큰)
    → 상태 200 · 2건 · 필드: courseId, id, phone, userId
- GET /courses/c1/enrollments (다른 강의의 강사 토큰)
    → 상태 200 · 2건 · 필드: courseId, id, phone, userId
판정: 취약
```

정상이라면 비로그인 401, 학생 및 타 강의 강사는 403이어야 합니다.

## 3. 원인

```mermaid
flowchart LR
  req1(["GET /courses<br/>토큰 없음"])
  req2(["GET /courses/c1/enrollments<br/>토큰 없음"])
  req3(["GET /enrollments<br/>토큰 없음"])

  subgraph pep["전역 Guard · app.module.ts"]
    q{"isPublic()<br/>경로가 /courses로<br/>시작하는가"}
    g["토큰 확인<br/>권한 확인 · can()"]
    q -- "아니요" --> g
  end

  req1 --> q
  req2 --> q
  req3 --> q
  q -- "예" --> h1["강의 목록 핸들러"]
  q -- "예" --> h2["수강생 명단 핸들러<br/>토큰 확인과 권한 확인을<br/>건너뛰고 실행됨"]
  g -. "401" .-> out1(["거부"])
  h1 --> ok(["200 · 강의 2건<br/>의도한 공개 경로"])
  h2 --> bad(["200 · 명단 2건<br/>전화번호 포함"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef check fill:#FAEEDA,stroke:#854F0B,color:#412402
  class g,out1,h1,ok safe
  class h2,bad danger
  class q check
  style pep fill:none,stroke:#0F6E56
  linkStyle 5,8 stroke:#A32D2D,stroke-width:2px
```

### 3.1 원인 코드
- [`auth/is-public.ts` 7·14~15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/auth/is-public.ts#L7-L15): `path.startsWith('/courses')`로 공개 여부를 판정합니다.
- [`auth/auth.guard.ts` 18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/auth/auth.guard.ts#L18), [`authz/authz.guard.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/authz/authz.guard.ts#L27): 두 Guard 모두 `isPublic()`이 `true`면 즉시 통과시킵니다.
- 명단 핸들러에 `@Authorize('roster:read', { resource: 'course' })`([`courses.controller.ts` 17~18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/courses/courses.controller.ts#L17-L18))가 붙어 있어도 인가 Guard가 먼저 빠져나가 실행되지 않습니다. 향후 `/courses` 하위 경로를 추가할 때도 동일 결함이 반복됩니다.

### 3.2 기존 테스트 탐지 및 회귀 테스트

- **기존 테스트 탐지**: 결함 1에서 추가한 전체 경로 커버리지 테스트(`guard-coverage.test.mjs`)가 `v2-defect-2`에서 `GET /courses/:id/enrollments → 200`으로 즉시 실패했습니다(71건 중 1건 실패). 코드는 접두사만 비교하지만 테스트는 등록 경로 전체를 `PUBLIC_ROUTES`와 대조하기 때문입니다.
- **추가 회귀 테스트**: `apps/api/test/courses.test.mjs`에 5건을 추가해 4단계 검증을 고정했습니다(추가 커밋 [`410813e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/410813e)에서 76건 중 6건 실패).

```mermaid
flowchart LR
  req(["GET /courses/c1/enrollments"])

  subgraph guard["전역 Guard가 차례로 확인하는 것"]
    s1{{"1 공개 경로인가<br/>PEP"}}
    s2{{"2 토큰이 유효한가<br/>인증"}}
    s3{{"3 강의가 존재하는가<br/>객체 속성 (DB)"}}
    s4{{"4 can()이 허용하는가<br/>PE · RBAC, ABAC"}}
    s1 -- "아니요" --> s2 -- "예" --> s3 -- "예" --> s4
  end

  req --> s1
  s4 -- "예" --> h["명단 핸들러<br/>담당 강사, 관리자"]
  s2 -. "아니요" .-> r401(["401"])
  s3 -. "아니요" .-> r404(["404"])
  s4 -. "아니요" .-> r403(["403"])
  s1 == "예 (결함 2)" ==> h

  t5["테스트 5<br/>공개는 GET /courses 하나뿐"] -.- s1
  t1["테스트 1<br/>토큰 없이 401"] -.- r401
  t4["테스트 4<br/>없는 강의 id는 404"] -.- r404
  t2["테스트 2<br/>학생은 403"] -.- r403
  t3["테스트 3<br/>타 강의 강사는 403"] -.- r403

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef test fill:#E6F1FB,stroke:#185FA5,color:#0C2D50
  class s2,s3,s4,r401,r404,r403,h safe
  class s1 danger
  class t1,t2,t3,t4,t5 test
  style guard fill:none,stroke:#0F6E56
  linkStyle 8 stroke:#A32D2D,stroke-width:3px
```

| 테스트 | 검증 내용 | 보안 관점 |
|---|---|---|
| 1. 토큰 없이 401 | 비로그인 시 401 | 인증 |
| 2. 학생 403 | 수강 중인 학생도 403 | RBAC ([`policy.ts` 40~42행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/src/authz/policy.ts#L40-L42)) |
| 3. 타 강의 강사 403 | 담당 강사가 아니면 403 | ABAC (`resource.instructorId === user.id`) |
| 4. 미존재 강의 404 | 없는 강의 id 시 404 | DB 객체 속성 조회 여부 |
| 5. 공개 경로 한정 | `/courses` 하위 4개 경로 비로그인 시 200은 `GET /courses`뿐 | PEP 접두사 우회 방지 |

결함 1은 Guard 자체가 컨트롤러에 없었고, 결함 2는 전역 Guard가 적용됐지만 `isPublic()` 판정 조건이 잘못되어 `can()` 호출 전에 빠져나간 차이입니다([`policy.test.mjs` 39~44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-2/apps/api/test/policy.test.mjs#L39-L44) 단위 테스트는 통과).

## 4. 조치

### 4.1 조치 방안 비교 및 실험

`apps/api/src/auth/is-public.ts`를 수정하는 3가지 방안을 `v2-defect-2`에 직접 적용해 비교했습니다.

- **방안 1 (`path === prefix`)**: `startsWith`를 정확 일치 비교로 교체.
- **방안 2 (`@Public` 메타데이터만 사용, 채택)**: 경로 비교 코드를 제거하고 강의 목록 핸들러에 `@Public()` 추가.
- **방안 3 (`req.route.path` 목록 비교)**: `PUBLIC_ROUTES` 배열(`['GET /courses']`)과 라우팅된 경로 비교.

비로그인 요청 6종에 대한 실측 응답:

| 요청 | 매칭 핸들러 | 결함 상태 | 방안 1 | 방안 2 | 방안 3 |
|---|---|---|---|---|---|
| `GET /courses` | 강의 목록 | 200 | 200 | 200 | 200 |
| `GET /courses/` | 강의 목록 | 200 | **401** | 200 | 200 |
| `GET /Courses` | 강의 목록 | **401** | **401** | 200 | 200 |
| `GET /courses/c1/enrollments` | 수강생 명단 | **200** | 401 | 401 | 401 |
| `GET /courses/c1/enrollments/` | 수강생 명단 | **200** | 401 | 401 | 401 |
| `GET /COURSES/c1/enrollments` | 수강생 명단 | 401 | 401 | 401 | 401 |
| API 테스트 76건 | — | 6건 실패 | 전체 통과 | 전체 통과 | 전체 통과 |

```mermaid
flowchart TB
  subgraph A["방안 1 · Guard가 주소 문자열을 직접 비교"]
    direction LR
    a0(["GET /courses/"]) --> a1["라우터: 강의 목록 핸들러 매칭"] --> a2["강의 목록 핸들러"]
    a0 --> a3{{"Guard: '/courses/' === '/courses'?"}} -- "아니요" --> a4(["401"])
  end

  subgraph B["방안 2 · Guard가 핸들러 메타데이터(@Public)만 확인"]
    direction LR
    b0(["GET /courses/"]) --> b1["라우터: 강의 목록 핸들러 매칭"] --> b2["강의 목록 핸들러<br/>@Public"] --> b3{{"Guard: @Public 있음?"}} -- "예" --> b4(["200"])
  end

  A ~~~ B

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef check fill:#FAEEDA,stroke:#854F0B,color:#412402
  class a1,a2,b1,b2,b4 safe
  class a4 danger
  class a3,b3 check
  style A fill:none,stroke:#A32D2D,stroke-dasharray:4 3
  style B fill:none,stroke:#0F6E56
```

- **방안 1 미채택 이유**: Express/Nest 라우터는 끝 `/`와 대소문자를 구분하지 않지만 `path === prefix`는 문자열을 그대로 비교해 라우터와 Guard의 판단이 어긋납니다(`GET /courses/`, `GET /Courses`가 401). 운영 중 긴급 패치 외에는 구조적 해결이 아닙니다.
- **방안 3 미채택 이유**: 라우팅 결과(`req.route.path`)를 써서 불일치는 없지만, 공개 판정 방식이 `@Public`과 `PUBLIC_ROUTES` 두 갈래로 남고 테스트의 `PUBLIC_ROUTES`와 중복 관리됩니다.
- **방안 2 채택 이유**: 공개 여부를 `@Public` 하나로 단일화하고, 라우터가 선택한 핸들러 기준으로 판단해 URL 변형에 따른 불일치를 원천 제거합니다. `@Public`이 분산되는 단점은 `guard-coverage.test.mjs`의 전체 경로 테스트로 보완합니다.

### 4.2 적용 내역

단일 커밋 [`11f1ae7`](https://github.com/loquemedalagana/secure-enroll-demo/commit/11f1ae7)(태그 `v2-fix-2`)로 적용했습니다.

| 파일 | 변경 내용 |
|---|---|
| [`auth/is-public.ts` 7~9행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-2/apps/api/src/auth/is-public.ts#L7-L9) | `PUBLIC_PREFIXES`와 `path.startsWith` 제거, `marked === true`만 반환 |
| [`courses/courses.controller.ts` 12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-2/apps/api/src/courses/courses.controller.ts#L12) | 강의 목록 핸들러에 `@Public()` 추가 |
| `app.module.ts` | 관련 주석 1줄 갱신 |

## 5. 조치 뒤 재확인

```bash
node .github/scripts/defects/defect-2.mjs --expect blocked
```

```text
결함 2: 수강생 명단(GET /courses/:id/enrollments)의 인증·인가
- GET /courses (토큰 없음, 공개가 맞음)
    → 상태 200 · 2건 · 필드: id, title
- GET /courses/c1/enrollments (토큰 없음)
    → 상태 401 · 필드: error
- GET /courses/c1/enrollments (학생 토큰)
    → 상태 403 · 필드: error
- GET /courses/c1/enrollments (다른 강의의 강사 토큰)
    → 상태 403 · 필드: error
판정: 차단
```

| 확인 항목 | 결함 상태 (`v2-defect-2`) | 조치 후 (`v2-fix-2`) |
|---|---|---|
| `GET /courses` (비로그인) | 200 (2건) | 200 (2건) |
| 명단 — 비로그인 / 학생 / 타 강의 강사 | 모두 200 (2건) | 401 / 403 / 403 |
| 명단 — 담당 강사 / 관리자 | 200 | 200 |
| `GET /courses/`, `GET /Courses` (비로그인) | 200, 401 | 200, 200 |
| `GET /courses/c1/enrollments/` (비로그인) | 200 | 401 |
| API 테스트 | 76건 중 6건 실패 | 76건 전체 통과 |

### CI 실행 기록

| 시점 | 커밋 | `api` job | 실행 |
|---|---|---|---|
| 결함 코드 푸시 | `4fc176d` | 실패 (71건 중 1건, 결함 1 커버리지 테스트) | [45767152542](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45767152542) |
| 회귀 테스트 추가 | `410813e` | 실패 (76건 중 6건) | [45768924998](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45768924998) |
| 수정 적용 | `5d826a6` | 통과 (76건) | [45776323334](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45776323334) |
