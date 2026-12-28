# 제로 트러스트 매핑: PDP/PEP로 읽는 접근통제 구조

> v1 `fixed` 브랜치의 접근통제 구조를 NIST SP 800-207 논리 구성요소에 대응시킨 설계 해설입니다. (`fixed` 브랜치의 경로는 아래 표에서 `apps/web/`을 뺀 경로이며, `apps/web/lib/policy.ts`·`data.ts`는 `main` 커밋 [`faebbef`](https://github.com/loquemedalagana/secure-enroll-demo/commit/faebbef)에서 삭제되었습니다.)
>
> v2에서는 PEP(인증·인가 Guard: [`auth.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/api/src/auth/auth.guard.ts), [`authz.guard.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/api/src/authz/authz.guard.ts))와 PE([`policy.ts` 25행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/api/src/authz/policy.ts#L25) `can()`)가 모두 API로 이동했습니다.

## 1. 요청 처리 흐름

```mermaid
flowchart TD
  req(["요청"]) --> np["네트워크 정책<br/>k8s/ 구성에만 있음"]
  np -- "허용되지 않은 출발지" --> drop["응답 없음<br/>시간 초과"]
  np -- "허용된 출발지 (gateway)" --> mw["apps/web/middleware.ts<br/>세션 확인 · 보조"]
  mw -- "세션 없음" --> unauth["API: 401<br/>페이지: /login으로 리다이렉트"]
  mw -- "세션 있음" --> pep["핸들러 · 페이지<br/>세션 재검증<br/>PEP · 시행"]
  pep -- "세션 없음" --> unauth
  pep -- "세션 유효" --> pdp["apps/web/lib/policy.ts<br/>can() 판단<br/>PE · 결정"]
  pdp -- "false" --> forbid["API: 403<br/>페이지: 안내 화면"]
  pdp -- "true" --> ok(["응답 200"])

  classDef allow fill:#d1f5dd,stroke:#1a7f37,color:#0b3d1b
  classDef netdeny fill:#ffe1e0,stroke:#cf222e,color:#5c0a10
  classDef appdeny fill:#fff1d6,stroke:#9a6700,color:#4d2d00
  classDef step fill:#ddf4ff,stroke:#0969da,color:#0a3069
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class ok allow
  class drop netdeny
  class unauth,forbid appdeny
  class np,mw,pep,pdp step
  class req neutral
```

- 최상단 네트워크 정책 단계는 `k8s/` 클러스터 구성에서만 동작합니다(`npm run dev`는 미들웨어부터 시작).
- **"결정은 한 곳, 시행은 여러 곳"**: 판단 규칙은 `can()` 한 함수에 모으고, 각 라우트와 페이지는 그 결과만 시행합니다.
- API 라우트는 401/403 상태 코드로 거부합니다. 페이지는 비로그인 시 `/login`으로 리다이렉트(307)하고, 권한이 없으면 "403 접근 권한 없음" 안내 화면을 HTTP 200으로 보여줍니다(데이터 미노출, 단 상태 코드 기반 도구에는 성공으로 보임).

## 2. 구성요소 대응

| 800-207 | 이 데모에서 | 위치 | 대응의 한계 |
|---|---|---|---|
| **PE** (접근 허용 결정) | [`can()`](https://github.com/loquemedalagana/secure-enroll-demo/blob/fixed/lib/policy.ts#L9-L24)이 역할(RBAC)과 객체 속성(소유자·담당 강사, ABAC)을 비교해 명시된 규칙만 허용(기본 거부) | `apps/web/lib/policy.ts` | 신뢰 점수·위협 정보 없이 `uid`, `role`, 행위, `ownerId`, `instructorId`만 사용 |
| **PA** (세션 발급·종료) | `POST /api/login`이 [`createSession()`](https://github.com/loquemedalagana/secure-enroll-demo/blob/fixed/lib/session.ts#L35)으로 HMAC 서명 쿠키(`session`) 발급 | `apps/web/app/api/login/route.ts`, `apps/web/lib/session.ts` | 발급만 지원. 로그아웃·조기 폐기·세션 중 재평가 없음(4절) |
| **PEP** (결정 시행) | 핸들러·서버 컴포넌트가 [`getSession()`](https://github.com/loquemedalagana/secure-enroll-demo/blob/fixed/lib/auth.ts#L5-L7)으로 세션 재검증 후 `can()` 호출. 미들웨어([`middleware.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/fixed/middleware.ts))는 세션 존재 여부만 보조 확인 | `apps/web/app/api/**`, `apps/web/app/admin`, `apps/web/app/enrollments`, `apps/web/middleware.ts` | 앱 프로세스 내부 시행. 네트워크 PEP는 `k8s/` 구성에만 존재(5절) |
| 판단 입력 (data sources) | 토큰 페이로드의 `uid`·`role`과 리소스 속성 `ownerId`·`instructorId` | `apps/web/lib/session.ts`, `apps/web/lib/data.ts` | `can()`이 속성을 직접 조회하지 않으므로 호출 측이 잘못된 값을 넘기면 오판 가능(4절) |

*참고: 800-207은 PE와 PA를 묶어 PDP라고 부르며, 이 데모의 `can()`은 그중 PE에 해당합니다.*

### 판단 입력: RBAC와 ABAC 속성

**RBAC 구성요소**

| 구성요소 | 의미 | 이 데모에서 | 위치 |
|---|---|---|---|
| 사용자 | 시스템을 쓰는 주체 | 더미 계정(`student1`, `instructor1`, `admin1` 등) | `apps/web/lib/data.ts`의 `users` |
| 역할 | 직무 단위 권한 묶음 | `student`, `instructor`, `admin` | `apps/web/lib/session.ts`의 `Role` |
| 허가 | 자원에 대한 행위 | `admin:read`, `enrollment:read` | `apps/web/lib/policy.ts`의 `Action` |
| 사용자–역할 할당 | 사용자에게 역할 부여 | 계정의 정적 `role` 필드 | `apps/web/lib/data.ts`의 `users` |
| 역할–허가 할당 | 역할에 허가 부여 | `can()` 내부 분기(별도 매핑 테이블 없음) | `apps/web/lib/policy.ts`의 `can()` |

**ABAC 속성 (NIST SP 800-162 분류)**

| 속성 | 의미 | 이 데모에서 | 출처 |
|---|---|---|---|
| 주체 | 요청 주체 | `uid`, `role` | [`verifySession()`](https://github.com/loquemedalagana/secure-enroll-demo/blob/fixed/lib/session.ts#L42-L55)이 `session` 쿠키의 서명·만료를 검증한 페이로드 |
| 객체 | 접근 대상 | 신청 `ownerId`, 강의 `instructorId` | 핸들러가 `data.ts`에서 조회해 전달([`route.ts` 14행](https://github.com/loquemedalagana/secure-enroll-demo/blob/fixed/app/api/enrollments/%5Bid%5D/route.ts#L14)) |
| 환경 | 시간·위치·기기 맥락 | 미사용 | — |

**`can()` 판단 규칙**

| 행위 | 허용 조건 | 모델 |
|---|---|---|
| `admin:read` | `role === 'admin'` | RBAC |
| `enrollment:read` | `role === 'admin'` | RBAC |
| | `role === 'student'` && `ownerId === uid` | RBAC + ABAC |
| | `role === 'instructor'` && `instructorId === uid` | RBAC + ABAC |
| 그 외 모든 경우 | 거부 | 기본 거부 |

`vulnerable`의 결함 2(소유자 확인 누락)는 역할만 보고 객체 속성(`ownerId`, `instructorId`)을 비교하지 않아 발생한 문제입니다.

### 컨트롤 플레인과 데이터 플레인

| 평면 | 이 데모에서 | 성격 |
|---|---|---|
| 컨트롤 | `can()` 정책 규칙, 로그인·세션 발급, 정책 변경 시 리뷰·테스트·CI | 정책 정의·변경. 드물고 신중하게 변경 |
| 데이터 | 요청별 세션 서명·만료 검증 및 `can()` 결과 시행 | 매 요청 실행. 네트워크 호출 없는 메모리 내 판정 |

- 800-207 표준에서는 PE·PA가 컨트롤, PEP가 데이터 플레인이지만, 이 데모는 두 평면이 단일 프로세스 안에 있어 PE 호출이 네트워크 통신 없이 함수 호출로 끝납니다.
- 정책은 코드(`apps/web/lib/policy.ts`)로 관리하며, `main` ruleset이 필수 점검 5건(`web`, `api`, `netpol`, `audit (web)`, `audit (api)`)을 강제해 검증되지 않은 정책 변경 병합을 막습니다([`ci-hardening.md`](ci-hardening.md) 2절).

## 3. 원칙별 적용 수준

| 원칙 | 상태 | 근거 |
|---|---|---|
| 모든 요청 개별 검증 | 적용 | 모든 보호 진입점이 요청마다 `getSession()`과 `can()` 호출 |
| 기본 거부 | 적용 | `can()`은 명시된 허용 외 `false`(미정의 역할·행위 거부 단위 테스트 포함) |
| 최소 권한 | 부분 | 학생은 본인 신청, 강사는 담당 강의 신청만 허용(행위는 읽기 2종뿐) |
| 네트워크 위치 비신뢰 | 부분 | `k8s/`에서 허용 출발지(`gateway`) 요청도 앱이 세션·권한을 재검증. 단, 출발지 제한 자체는 위치 기반이며 `gateway`가 요청자를 검증하지는 않음 |
| 지속 평가·모니터링 | 미적용 | 감사 로그·세션 중 재평가 없음 |
| 디바이스·환경 속성 | 미적용 | 시간·위치·기기 상태 미사용 |

## 4. 설계 판단과 트레이드오프

- **미들웨어 + 핸들러 이중 검증:** 요청당 HMAC 검증 비용이 1회 늘어나지만, 미들웨어가 우회되거나 누락돼도 진입점이 자체 차단합니다. 미들웨어는 비로그인 요청을 앞단에서 빠르게 `/login`으로 보내는 UX 용도로 유지했습니다.
- **순수 함수 `can()`:** 외부 저장소 의존이 없어 빠르고 단위 테스트가 쉽습니다. 대신 호출 측이 객체 속성을 잘못 넘길 위험이 있어 권한 매트릭스 통합 테스트로 보완합니다.
- **서명 쿠키(유효 1시간, 서버 상태 없음):** 단순하고 확장이 쉽지만 만료 전 즉시 폐기가 불가능합니다.
- **404와 403 순서(미해결):** `GET /api/enrollments/[id]`가 존재 여부(404)를 권한 확인(403)보다 먼저 검사해 로그인 사용자가 신청 ID 존재 여부를 구분할 수 있습니다. 디버깅 편의와 열거 방어 사이의 트레이드오프로 기록만 해 두었습니다.
- **네트워크 정책의 무응답 폐기(`k8s/`):** 표준 NetworkPolicy는 비허용 패킷을 거절 응답 없이 드롭해 공격자의 포트·대상 탐색을 막습니다. 대신 정상 호출 오설정 시에도 시간 초과만 보이므로, 원인은 Hubble의 `POLICY_DENIED` 기록으로 확인하도록 `k8s/verify/run.mjs`에 포함했습니다.

## 5. 범위 밖 및 확장 방향

**범위 밖(미구현):** 디바이스 상태 검증, 지속 신뢰 평가, 세션 폐기, 감사 로그, 서비스 간 마이크로세그멘테이션, mTLS, 분리된 정책 서비스, 클라우드 인프라 통제.

| 계층 | 이 데모 | 확장한다면 | 새로 생기는 판단 |
|---|---|---|---|
| PEP 위치 | 앱 내부(핸들러, 미들웨어) | ALB OIDC, API 게이트웨이, ZTNA 프록시(앱 `can()`은 2차 방어선 유지) | 앞단 우회(직접·내부 호출) 차단 방법 |
| PDP 위치 | 앱 내 순수 함수 `can()` | 별도 정책 서비스로 분리 | 장애 시 fail-closed vs fail-open, 속성 조회 주체 재설계 |
| 서비스 간 통제 | 단일 앱 Ingress/Egress만 NetworkPolicy 제한(`k8s/`) | 서비스 간 mTLS, 마이크로세그멘테이션 | 관측 후 단계적 차단 적용 |
| 환경 속성 | 미사용 | 기기 상태·위치·시간대 입력 추가 | 수집 에이전트 부담, 오탐 시 사용성 저하 |
| 지속 평가·감사 | 없음 | 인가 결정 로그, 세션 재평가·폐기 | 로그 보관·개인정보·알림 임계값 |
| 인프라 기준선 | 없음 | Terraform 등 IaC 기준선 코드화 및 드리프트 탐지 | 강제 범위와 예외 승인 절차 |

### 구현된 네트워크 계층 PEP (`k8s/`)

| 구성요소 | 앱 계층 | 네트워크 계층 |
|---|---|---|
| 정책 정의 | `apps/web/lib/policy.ts` `can()` | `k8s/policies/` NetworkPolicy 3장 |
| 시행 지점(PEP) | 핸들러·서버 컴포넌트 | 노드의 Cilium(커널 패킷 통과·폐기) |
| 판단 입력 | 세션 사용자·역할, 리소스 소유자·담당 강사 | 출발지·목적지 파드 라벨, 포트 |
| 기본값 | 명시 허용 외 거부 | `gateway → enroll-app:3000` 외 거부 |
| 거부 응답 | 401·403 | 무응답(시간 초과) + Hubble 정책 거부 기록 |
| 검증 | 권한 매트릭스(`apps/web/tests/matrix.test.mjs`) | 두 계층 매트릭스(`k8s/verify/run.mjs`) |

네트워크 정책은 사용자·경로를 모르고 앱은 출발지를 모르므로 두 계층은 서로 대체하지 않고 보완합니다.

## 6. 검증 근거

- **앱 계층 (`fixed` 브랜치 `npm test` 29건 통과):** 정책 단위 테스트 16건, 권한 매트릭스 10건(비로그인 401, 학생·강사 관리자 API 403, 타인 신청·타 강의 신청 403, 본인·담당·관리자 200), 로그인 CSRF 방어 3건(비JSON `Content-Type` 415, 외부 `Origin` 403 및 두 경우 모두 `Set-Cookie` 미포함).
- **네트워크 계층 (`node k8s/verify/run.mjs`):** 정책 적용 전 기준선 4건, 적용 후 두 계층 매트릭스 10건, Hubble 차단 기록 4건이 로컬과 GitHub Actions에서 모두 일치했습니다(2026-11-15).
