# secure-enroll-demo

[![ci](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/ci.yml)
[![defects](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/defects.yml/badge.svg?branch=main)](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/defects.yml)

세미나 신청 서비스를 웹(Next.js), API(Nest.js), DB(PostgreSQL)로 분리해 구현하고, 인증·인가와 공급망·네트워크 보안을 테스트와 CI로 검증하는 포트폴리오 데모입니다.

라우트마다 권한 검사를 중복 작성하는 대신 인가 판단을 `can()` 한 곳에 모아 접근통제 취약점이 재발하지 않도록 설계했습니다. 같은 원칙(기본 거부 + 명시 허용)을 네트워크 계층에도 적용해 로컬 쿠버네티스 클러스터(`k8s/`)에서 검증했습니다.

의도된 결함은 `vulnerable` 브랜치(v1)와 결함별 태그(v2)에만 남겨 두었고, `main`에는 수정된 코드만 유지합니다. 모든 계정, 데이터, 시크릿은 더미 값입니다.

## 구성

| 구성 | 위치 | 내용 |
|---|---|---|
| 웹 (Next.js 14) | `apps/web` | 로그인·로그아웃, 신청 조회·생성·취소, 수강생 명단 화면. `HttpOnly` 쿠키(`session`, `refresh`), 상태 변경 요청의 `Origin`·`Content-Type`·CSRF token 검증, oxlint 보안 규칙 적용. 테스트 37건 |
| API (Nest.js 12) | `apps/api` | 로그인·로그아웃, JWT(HS256) access token 발급·검증, refresh token 교체·재사용 탐지, CSRF token 검증, 전역 인증·인가 Guard, 신청·강의·수강생 API, 요청 로그. 테스트 175건 |
| DB (PostgreSQL 18) | `compose.yaml`, `apps/api/prisma` | Prisma 마이그레이션 및 더미 seed |
| CI | `.github/workflows/ci.yml`, `.github/workflows/defects.yml` | `ci`: `web`, `api`, `packet-capture`, `audit`(앱별), `netpol`. `defects`: 결함별 `v2-defect-N` / `v2-fix-N` 태그 자동 재현 및 회귀 검증 |
| 네트워크 정책 | `k8s/` | kind + Cilium 기반 기본 거부 및 명시 허용 검증 |

## v2의 의도된 결함

각 결함은 결함 태그(`v2-defect-N`)와 수정 태그(`v2-fix-N`) 쌍으로 추적하며, OWASP Top 10 2025와 CWE 기준으로 분류했습니다. (결함 = 코드·설계의 원인 / 취약점 = 공격이 통하는 결과)

| # | 결함 (원인) | 취약점 (결과) | 분류 | 결함 태그 | 수정 태그 | 진단 보고서 |
|---|---|---|---|---|---|---|
| 1 | 컨트롤러에 `@UseGuards` 누락 | 인증 없이 전체 신청 목록 조회 | A07 / CWE-306 | [`v2-defect-1`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-1) | [`v2-fix-1`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-1) | [결함 1](docs/diagnosis/defect-1.md) |
| 2 | 경로 접두사(`startsWith`) 기반 공개 조건 | 인증 없이 수강생 명단 조회 | A07 / CWE-306 | [`v2-defect-2`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-2) | [`v2-fix-2`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-2) | [결함 2](docs/diagnosis/defect-2.md) |
| 3 | 헤더와 request body를 서버 로그에 기록 | 로그를 통한 비밀번호·토큰 노출 | A09 / CWE-532 | [`v2-defect-3`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-3) | [`v2-fix-3`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-3) | [결함 3](docs/diagnosis/defect-3.md) |
| 4 | `session` 쿠키에 `httpOnly` 누락 | `document.cookie`로 access token 탈취 가능 | A02 / CWE-1004 | [`v2-defect-4`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-4) | [`v2-fix-4`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-4) | [결함 4](docs/diagnosis/defect-4.md) |
| 5 | 신청 취소를 `GET` 요청으로 처리 | CSRF | A01 / CWE-352 | [`v2-defect-5`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-5) | [`v2-fix-5`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-5) | [결함 5](docs/diagnosis/defect-5.md) |
| 6 | 검색어를 SQL 문자열에 직접 결합 | SQL 인젝션 | A05 / CWE-89 | [`v2-defect-6`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-6) | [`v2-fix-6`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-6) | [결함 6](docs/diagnosis/defect-6.md) |
| 7 | 신청 메모를 HTML sanitization 없이 출력 | 저장형 XSS | A05 / CWE-79 | [`v2-defect-7`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-7) | [`v2-fix-7`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-7) | [결함 7](docs/diagnosis/defect-7.md) |
| 8 | request body의 `userId`를 검증 없이 사용 | IDOR | A01 / CWE-639 | [`v2-defect-8`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-8) | [`v2-fix-8`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-8) | [결함 8](docs/diagnosis/defect-8.md) |

```bash
git diff v2-defect-N v2-fix-N -- apps   # 결함 N 수정 내역 확인
git checkout v2-defect-N                # 결함 N 상태 재현
```

결함 관리 절차와 전체 요약은 [docs/v2-defects.md](docs/v2-defects.md)에 있습니다.

## API 권한 매트릭스

아래 표의 모든 조합은 `apps/api/test/permission-matrix.test.mjs`(읽기)와 `apps/api/test/enrollments-write.test.mjs`(쓰기)에서 자동으로 검증합니다.

| 경로 | 비로그인 | 학생 | 강사 | 관리자 |
|---|---|---|---|---|
| `GET /health/live`, `GET /courses` | 200 | 200 | 200 | 200 |
| `GET /auth/me`, `GET /enrollments` | 401 | 200 | 200 | 200 |
| `GET /enrollments/:id` | 401 | 본인 200 / 타인 403 | 담당 강의 200 / 타 강의 403 | 200 |
| `GET /courses/:id/enrollments` | 401 | 403 | 담당 강의 200 / 타 강의 403 | 200 |
| `GET /admin/enrollments` | 401 | 403 | 403 | 200 |
| `POST /enrollments` | 401 | 201 (본인만) | 403 | 403 |
| `DELETE /enrollments/:id` | 401 | 본인 204 / 타인 403 | 403 | 204 |

- `GET /enrollments`는 역할에 따라 조회 범위가 달라집니다(학생: 본인 신청, 강사: 담당 강의 신청, 관리자: 전체 신청).
- 역할과 무관하게 동작하는 인증 경로(`POST /auth/login`, `/refresh`, `/logout`, `/verify-csrf`)와 `GET /health/ready`는 `auth.test.mjs`, `refresh-token.test.mjs`, `csrf-token.test.mjs`, `skeleton.test.mjs`에서 별도 검증합니다.
- 모든 인가 판단은 `apps/api/src/authz/policy.ts`의 `can()`에서 수행하며, 전역 Guard가 모든 요청에 적용됩니다.

## 실행

### API (`apps/api`)
Docker와 Node 24가 필요합니다.
```bash
docker compose up -d --wait        # PostgreSQL (127.0.0.1:5433, 더미 값)
cd apps/api
cp .env.example .env
npm ci --ignore-scripts
npm run db:generate && npm run build
npm run db:migrate && npm run db:seed
npm test                           # 175건
npm start                          # http://127.0.0.1:4000/health/ready
```

### 웹 (`apps/web`)
웹 테스트는 API와 Next.js 서버를 함께 띄우므로, 먼저 위 순서대로 `apps/api` 빌드와 DB 마이그레이션·seed를 완료해야 합니다.
```bash
cd apps/web
cp .env.example .env.local
npm ci
npm run lint    # oxlint (.oxlintrc.json)
npm run build
npm test        # 37건
npm run dev     # 수동 확인
```

데모 계정(더미): `student1`/`student1-pass`, `student2`/`student2-pass`, `instructor1`/`instructor1-pass`, `instructor2`/`instructor2-pass`, `admin1`/`admin1-pass`

### 패킷 캡처 (`.github/scripts/packet-capture.mjs`)
`nicolaka/netshoot` 컨테이너의 `tcpdump`를 사용하므로 호스트에 별도 도구를 설치하지 않아도 됩니다. `apps/api`와 `apps/web`을 먼저 빌드한 뒤 실행합니다.
```bash
node .github/scripts/packet-capture.mjs
```
임시 도커 네트워크에 DB·API·Next.js 컨테이너를 띄워 Next.js–API(구간 2)와 API–DB(구간 3) 패킷을 캡처하고, 비밀번호·access token·refresh token 노출 횟수만 검증합니다(원본 값 미출력). pcap 파일은 임시 폴더에 저장 후 종료 전에 삭제하며, CI의 `packet-capture` job에서도 동일하게 실행합니다([docs/ci-hardening.md](docs/ci-hardening.md)).

## 공급망 메모
- 초기 기준 버전(`next@14.2.24`)에 미들웨어 우회 취약점(CVE-2025-29927)이 공개되어 `14.2.25`로 상향한 뒤, 14.x 최신 패치인 `14.2.35`로 다시 업그레이드했습니다(이 저장소에는 CVE 재현 코드가 없습니다).
- `14.2.35` 기준 전체 보안 권고는 30건이며(2026-11-23 기준), 남은 high 이상 14건은 Next.js 15.5.x 이상 메이저 업그레이드가 필요해 `.github/audit-exceptions.json`에 권고 ID별 사유와 만료일을 적어 예외 관리합니다.
- 예외 목록에 없는 high 이상 보안 권고가 새로 생기거나 예외가 만료되면 CI가 실패합니다([docs/ci-hardening.md](docs/ci-hardening.md)).

## 네트워크 계층 검증 (`k8s/`)

앱 계층의 "기본 거부 + 명시 허용" 원칙을 네트워크 계층에도 적용해, 차단 시 **어느 계층이 거부했는지**를 검증합니다. 로컬과 CI runner의 kind 클러스터에서만 실행합니다.

| 이름 | 역할 |
|---|---|
| `enroll-app` | API 의존이 없는 커밋 [`a01429e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a01429e)의 `apps/web` (`k8s/Dockerfile` 빌드) |
| `gateway` | 앱 접근이 허용된 유일한 출발지 |
| `bystander` | 같은 네임스페이스의 비허용 출발지 |
| `outsider` | 정책이 없는 외부 네임스페이스 출발지 |

```mermaid
flowchart LR
  subgraph outside["네임스페이스 enroll-outside · 정책 없음"]
    outsider["outsider"]
  end
  subgraph enroll["네임스페이스 enroll · 기본 거부"]
    gateway["gateway<br/>허용된 출발지"]
    bystander["bystander"]
    app["enroll-app :3000<br/>can()이 인가 판단"]
  end
  api["쿠버네티스<br/>API 서버"]

  gateway == "허용<br/>앱이 200 · 401 · 403 응답" ==> app
  bystander -. "차단<br/>Egress 정책" .-x app
  outsider -. "차단<br/>Ingress 정책" .-x app
  app -. "차단<br/>Egress 허용 없음" .-x api

  classDef allow fill:#d1f5dd,stroke:#1a7f37,color:#0b3d1b
  classDef deny fill:#ffe1e0,stroke:#cf222e,color:#5c0a10
  classDef target fill:#ddf4ff,stroke:#0969da,color:#0a3069
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class gateway allow
  class bystander,outsider deny
  class app target
  class api neutral
  style enroll fill:#ffffff,stroke:#57606a,color:#24292f
  style outside fill:#ffffff,stroke:#57606a,color:#24292f,stroke-dasharray:4 3
  linkStyle 0 stroke:#1a7f37,stroke-width:3px
  linkStyle 1,2,3 stroke:#cf222e,stroke-width:2px
```

표준 `NetworkPolicy` 3개(`k8s/policies/`)로 네임스페이스 내 모든 파드의 Ingress·Egress를 기본 거부하고, `gateway → enroll-app:3000` 경로만 허용했습니다. `enroll-app`에는 Egress 허용 규칙이 없어 외부·API 서버·`gateway`로 나가는 연결이 모두 차단됩니다. Cilium으로 정책을 적용하고 Hubble로 차단 기록을 확인합니다.

### 실행
docker, kind v0.33.0, kubectl, Cilium CLI v0.20.1이 필요합니다.
```bash
./k8s/up.sh                 # 이미지 빌드, kind 클러스터 생성, Cilium 설치, 배포
node k8s/verify/run.mjs     # 기준선 → 정책 적용 → 매트릭스 → Hubble 기록 검증
./k8s/down.sh               # 클러스터 삭제
```

### 검증 결과
정책 적용 전에는 `bystander`·`outsider`에서도 관리자 API가 200을 반환하고 앱이 쿠버네티스 API 서버에 연결되지만, 정책 적용 후에는 아래와 같이 계층별로 차단됩니다.

| 출발지 | 사용자 | 요청 | 결과 | 차단 계층 |
|---|---|---|---|---|
| `gateway` | 비로그인 | 관리자 API | 401 | 앱 |
| `gateway` | student1 | 관리자 API | 403 | 앱 |
| `gateway` | student1 | 본인 신청 | 200 | — |
| `gateway` | student1 | 타인 신청 | 403 | 앱 |
| `gateway` | instructor1 | 타 강사 강의 신청 | 403 | 앱 |
| `gateway` | admin1 | 관리자 API | 200 | — |
| `bystander` | admin1 | 관리자 API | 시간 초과 | 네트워크 (Egress 정책) |
| `outsider` | admin1 | 관리자 API | 시간 초과 | 네트워크 (Ingress 정책) |
| `enroll-app` | — | 쿠버네티스 API 서버 연결 | 시간 초과 | 네트워크 |
| `enroll-app` | — | `gateway:3000` 연결 | 시간 초과 | 네트워크 |

단순 연결 장애와 정책 차단을 구분하기 위해, 시간 초과가 발생한 4건이 Hubble에 `POLICY_DENIED`와 예상 차단 방향으로 기록되었는지까지 함께 검증합니다. (로컬 arm64 및 GitHub Actions amd64 환경에서 기준선 4건·매트릭스 10건·Hubble 기록 4건 모두 일치 확인, 2026-11-15)

## 문서

| 문서 | 내용 |
|---|---|
| [docs/decisions.md](docs/decisions.md) | v2 설계 결정과 채택하지 않은 대안 |
| [docs/v2-defects.md](docs/v2-defects.md) | v2 의도된 결함 목록과 재현·검증 절차 |
| [docs/diagnosis/](docs/diagnosis/) | 결함별 진단 보고서 (재현, 원인, 조치 비교, 재확인) |
| [docs/ci-hardening.md](docs/ci-hardening.md) | CI 보안 통제 항목과 트레이드오프 |
| [docs/zero-trust-mapping.md](docs/zero-trust-mapping.md) | v1 인가 구조와 NIST SP 800-207 대응 |
| [docs/v1.md](docs/v1.md) | v1(단일 Next.js 앱) 브랜치 구성과 요약 |

## 한계

- 다룬 결함 8개는 대표 유형이며 모든 취약점을 포괄하지 않습니다(세션 고정, 로그인 시도 횟수 제한 미구현).
- 로그아웃 시 refresh token은 폐기하지만, 이미 발급된 access token은 만료(15분) 전까지 유효합니다.
- v2는 로컬·CI 전용이며 HTTPS(구간 암호화)를 적용하지 않았습니다.
- CI는 브라우저를 실행하지 않으며, 결함 재현은 로컬과 CI runner 환경에서만 수행했습니다. (세부 한계: [docs/v2-defects.md](docs/v2-defects.md) 5절, [docs/v1.md](docs/v1.md))
- 네트워크 정책 검증은 단일 노드 kind 클러스터에서 커밋 `a01429e`의 단일 웹 앱을 대상으로 수행했습니다. L3/L4(주소·포트) 수준만 검증했으며, API–DB 구간 정책, mTLS, DNS 허용 규칙, kubelet 헬스 체크, 멀티 노드 환경은 검증 범위에서 제외했습니다.

## 역할과 AI 도구 사용

- **AI 도구(Claude Code):** 애플리케이션 코드, 검증 스크립트, 진단 보고서의 초안 작성에 사용했습니다. 저장소 범위·보안 제약(더미 데이터 사용, 민감 정보·pcap 커밋 금지, GitHub Actions SHA 고정 및 `permissions: {}`)과 보고서 문체·사실 검증 기준(과장·상투어 배제, 실행 결과 일치)은 [`CLAUDE.md`](CLAUDE.md)로 명문화해 통제했습니다.
- **직접 수행·판단:** 점검 범위와 의도된 결함 8종·검사 항목 선정, 공격 실행 및 Burp Suite 수동 재현(SQL 인젝션·IDOR 등), 수정 대안 비교와 재공격 검증, 필수 CI 검사 5개 기준 확정 및 PR 리뷰·병합은 직접 수행했습니다.
- **커밋 표기 참고:** 커밋 히스토리 가독성을 위해 [`CLAUDE.md`](CLAUDE.md) 규칙으로 커밋 메시지 내 도구 서명은 생략하고, AI 활용 범위는 이 절에 별도로 기록합니다.

## v1

단일 Next.js 앱 기반의 v1 설명은 [docs/v1.md](docs/v1.md)에, 마지막 상태는 [`v1.4` 태그](https://github.com/loquemedalagana/secure-enroll-demo/tree/v1.4)에 있습니다.
