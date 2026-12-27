# secure-enroll-demo

[![ci](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/ci.yml/badge.svg?branch=main)](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/ci.yml)
[![defects](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/defects.yml/badge.svg?branch=main)](https://github.com/loquemedalagana/secure-enroll-demo/actions/workflows/defects.yml)

세미나 신청 서비스를 웹(Next.js), API(Nest.js), DB(PostgreSQL)로 나누어 만들고, 인증과 인가를 설계해 테스트와 CI로 검증하는 저장소입니다.
결함이 있는 경로를 따로따로 고치는 대신 인가 판단을 한 곳에 모아, 같은 종류의 접근통제 취약점이 다시 생기지 않게 했습니다. 그 과정은 코드와 테스트에 남아 있습니다.
같은 원칙(기본 거부 + 명시 허용)을 네트워크 계층에도 적용해 로컬 쿠버네티스 클러스터에서 검증한 구성이 `k8s/`에 있습니다.

일부러 넣은 결함은 `vulnerable` 브랜치(v1)와 결함별 태그(v2)에만 있고, `main`에는 수정된 코드만 있습니다. 사용자, 데이터, 시크릿은 모두 더미 값입니다.

## 구성

| 구성 | 위치 | 내용 |
|---|---|---|
| 웹 (Next.js 14) | `apps/web` | 로그인, 로그아웃, 신청 조회, 신청, 신청 취소, 수강생 명단 화면. Next.js 서버는 아이디와 비밀번호를 직접 확인하지 않고 API에 보냅니다. 신청 조회, 신청, 신청 취소도 API에 요청합니다. 토큰이 포함된 쿠키(`session`)는 `httpOnly`로 설정합니다. Next.js 서버는 상태를 변경하는 요청(로그인, 로그아웃, 신청, 신청 취소)에서 `Origin` 헤더를 확인합니다. 로그인, 로그아웃, 신청 요청에서는 `Content-Type` 헤더도 확인합니다. 신청과 신청 취소 요청에서는 CSRF token도 확인합니다. 로그아웃 요청에서는 `session` 쿠키의 access token이 유효하면 CSRF token을 확인합니다. lint(oxlint)는 `localStorage`, `sessionStorage`, `document.cookie`, `dangerouslySetInnerHTML`을 사용한 곳을 오류로 보고합니다. 테스트 37건 |
| API (Nest.js 12) | `apps/api` | 헬스 체크, 로그인, 로그아웃, JWT(HS256) 형식의 access token 발급·검증, refresh token 교체와 재사용 탐지, CSRF token 확인, 전역 인증·인가 Guard, 신청 조회·생성·취소, 강의 목록·검색과 수강생 명단, 요청 로그. 테스트 175건 |
| DB (PostgreSQL 18) | `compose.yaml`, `apps/api/prisma` | Prisma 마이그레이션과 더미 seed |
| CI | `.github/workflows/ci.yml`, `.github/workflows/defects.yml` | `ci`: `web`, `api`, `packet-capture`, `audit`(앱별), `netpol`. `defects`: 결함별로 결함 태그와 수정 태그의 API를 띄워 재현. 결함 4, 결함 5, 결함 7은 Next.js 서버도 띄움 |
| 네트워크 정책 | `k8s/` | kind와 Cilium으로 웹 앱에 적용해 검증 |

## v2의 의도된 결함

이 저장소는 결함과 취약점을 구분해서 씁니다. 결함은 코드나 설계에서 취약점이 생기게 하는 부분입니다. 결함은 CWE가 정의한 weakness에 해당합니다. 취약점은 결함 때문에 공격이 통하는 상태입니다. 구분하는 기준은 [docs/writing-guide.md](docs/writing-guide.md) 1절에 있습니다.

v2의 결함은 결함 태그(`v2-defect-N`)와 수정 태그(`v2-fix-N`) 한 쌍으로 확인합니다. 분류는 OWASP Top 10 2025와 CWE를 따릅니다.

| # | 결함 (원인) | 취약점 (결과) | 분류 | 결함 태그 | 수정 태그 | 진단 보고서 |
|---|---|---|---|---|---|---|
| 1 | 컨트롤러에 `@UseGuards`를 붙이지 않음 | 인증 없이 전체 신청 목록을 조회할 수 있음. 인증 누락 | A07 / CWE-306 | [`v2-defect-1`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-1) | [`v2-fix-1`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-1) | [결함 1](docs/diagnosis/defect-1.md) |
| 2 | 경로의 앞부분만 비교하는 공개 조건 | 인증 없이 수강생 명단을 조회할 수 있음. 인증 누락 | A07 / CWE-306 | [`v2-defect-2`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-2) | [`v2-fix-2`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-2) | [결함 2](docs/diagnosis/defect-2.md) |
| 3 | 헤더와 request body를 서버 로그에 기록 | 로그를 읽은 사람에게 비밀번호와 토큰이 노출됨 | A09 / CWE-532 | [`v2-defect-3`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-3) | [`v2-fix-3`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-3) | [결함 3](docs/diagnosis/defect-3.md) |
| 4 | Next.js 서버가 토큰이 포함된 쿠키를 `httpOnly` 없이 설정 | 페이지의 스크립트가 `document.cookie`를 통해 토큰을 읽을 수 있음 | A02 / CWE-1004 | [`v2-defect-4`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-4) | [`v2-fix-4`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-4) | [결함 4](docs/diagnosis/defect-4.md) |
| 5 | Next.js 서버가 신청 취소를 GET 요청으로 받음 | CSRF | A01 / CWE-352 | [`v2-defect-5`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-5) | [`v2-fix-5`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-5) | [결함 5](docs/diagnosis/defect-5.md) |
| 6 | 검색어를 SQL 문자열에 이어 붙임 | SQL 인젝션 | A05 / CWE-89 | [`v2-defect-6`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-6) | [`v2-fix-6`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-6) | [결함 6](docs/diagnosis/defect-6.md) |
| 7 | Next.js 서버가 신청 메모를 HTML sanitization 없이 출력함 | 저장형 XSS | A05 / CWE-79 | [`v2-defect-7`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-7) | [`v2-fix-7`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-7) | [결함 7](docs/diagnosis/defect-7.md) |
| 8 | 신청자를 request body에서 읽음 | IDOR | A01 / CWE-639 | [`v2-defect-8`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-8) | [`v2-fix-8`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-8) | [결함 8](docs/diagnosis/defect-8.md) |

```bash
git diff v2-defect-N v2-fix-N -- apps                # 결함 N을 어떻게 고쳤는지
git checkout v2-defect-N                             # 결함 N의 상태 재현
```

결함 하나를 다루는 방법과 결함마다 남는 것은 [docs/v2-defects.md](docs/v2-defects.md)에 있습니다.

## API의 권한 표

경로와 역할에 따라 응답의 상태 코드를 적은 표입니다. 이 표의 칸은 `apps/api/test/permission-matrix.test.mjs`(읽기)와 `apps/api/test/enrollments-write.test.mjs`(쓰기)가 전부 요청해서 확인합니다.

| 경로 | 비로그인 | 학생 | 강사 | 관리자 |
|---|---|---|---|---|
| `GET /health/live`, `GET /courses` | 200 | 200 | 200 | 200 |
| `GET /auth/me`, `GET /enrollments` | 401 | 200 | 200 | 200 |
| `GET /enrollments/:id` | 401 | 본인의 신청 200, 다른 사용자의 신청 403 | 담당 강의의 신청 200, 다른 강의의 신청 403 | 200 |
| `GET /courses/:id/enrollments` | 401 | 403 | 담당 강의 200, 다른 강의 403 | 200 |
| `GET /admin/enrollments` | 401 | 403 | 403 | 200 |
| `POST /enrollments` | 401 | 201 (본인의 이름으로만) | 403 | 403 |
| `DELETE /enrollments/:id` | 401 | 본인의 신청 204, 다른 사용자의 신청 403 | 403 | 204 |

인증 경로(`POST /auth/login`, `POST /auth/refresh`, `POST /auth/logout`, `POST /auth/verify-csrf`)와 `GET /health/ready`는 역할에 따라 응답이 달라지지 않아서 이 표에 넣지 않았습니다. 이 경로들은 `apps/api/test/auth.test.mjs`, `apps/api/test/refresh-token.test.mjs`, `apps/api/test/csrf-token.test.mjs`, `apps/api/test/skeleton.test.mjs`가 확인합니다.

`GET /enrollments`에는 API가 요청한 사람의 역할에 따라 다르게 응답합니다.

- 학생: 본인의 신청
- 강사: 담당 강의의 신청
- 관리자: 전체 신청

인가 판단은 `apps/api/src/authz/policy.ts`의 `can()` 한 곳에서 하고, 전역 Guard는 모든 요청에 적용됩니다.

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
Docker와 Node 24가 필요합니다. 웹 테스트는 API(`apps/api`, Nest.js)와 Next.js 서버(`apps/web`)를 같이 띄우므로, 먼저 위의 API 절대로 `apps/api`를 빌드하고 DB에 마이그레이션과 seed를 적용합니다.
```bash
cd apps/web
cp .env.example .env.local
npm ci
npm run lint    # oxlint. 규칙은 .oxlintrc.json
npm run build
npm test        # 37건. 테스트가 API와 Next.js 서버를 띄운다
npm run dev     # 수동 확인
```

데모 계정 (더미): `student1`/`student1-pass`, `student2`/`student2-pass`, `instructor1`/`instructor1-pass`, `instructor2`/`instructor2-pass`, `admin1`/`admin1-pass`

### 패킷 캡처 (`.github/scripts/packet-capture.mjs`)
Docker와 Node 24가 필요합니다. 패킷은 `nicolaka/netshoot` 컨테이너 안의 `tcpdump`로 캡처하므로 호스트에 `tcpdump`나 Wireshark를 설치하지 않아도 됩니다. 먼저 위의 API 절과 웹 절대로 `apps/api`와 `apps/web`을 빌드합니다.
```bash
node .github/scripts/packet-capture.mjs
```
스크립트는 도커 네트워크 하나에 DB, API, Next.js 서버 컨테이너를 띄우고, Next.js 서버와 API 사이(구간 2)와 API와 DB 사이(구간 3)의 패킷을 캡처합니다. 스크립트는 로그인에 쓴 비밀번호, access token, refresh token이 패킷에 포함된 횟수를 출력하고, 값은 출력하지 않습니다. 기대한 결과와 다르면 종료 코드 1로 끝납니다. 기대한 결과는 스크립트의 첫 주석에 있습니다.

pcap 파일에는 access token, refresh token, 비밀번호, 전화번호 값이 포함됩니다. 스크립트는 pcap 파일을 임시 폴더에만 저장하고 끝나기 전에 삭제합니다. `compose.yaml`의 PostgreSQL(127.0.0.1:5433)은 쓰지 않습니다. CI에서는 `packet-capture` job이 같은 스크립트를 실행합니다([docs/ci-hardening.md](docs/ci-hardening.md)).

## 공급망 메모
- 처음 기준 버전은 `next@14.2.24`였습니다. 이 버전에는 공개된 미들웨어 우회 보안 권고(CVE-2025-29927)가 있어, 수정 버전인 `14.2.25`로 업그레이드했습니다(커밋 "next 14.2.25로 상향"). 이 미들웨어 우회는 Next.js의 취약점입니다. `vulnerable` 브랜치의 결함 3(인증을 미들웨어에만 의존)이 있는 코드에서는 미들웨어를 우회한 요청이 인증과 인가 없이 핸들러까지 갑니다. 이 저장소에는 CVE-2025-29927을 재현하는 코드가 없습니다.
- 이후 14.x 최신 패치인 `14.2.35`로 다시 업그레이드해 공개 권고가 36건에서 29건으로 줄었습니다(2026-10-24 기준). 이후 moderate 권고 1건이 새로 공개돼 2026-11-23 기준으로는 30건입니다. 남은 high 이상 14건은 15.5.x 이상으로 메이저 버전을 업그레이드해야 해결되므로, 권고 ID 단위로 사유와 만료일을 붙여 예외로 관리합니다(`.github/audit-exceptions.json`).
- 예외 목록에 없는 high 이상 권고가 새로 나오거나 예외가 만료되면 CI가 실패합니다. 설계와 트레이드오프: [docs/ci-hardening.md](docs/ci-hardening.md)

## 네트워크 계층 검증 (`k8s/`)

앱 계층에서 적용한 "기본 거부 + 명시 허용"을 네트워크 계층에도 적용하고, 요청이 거부됐을 때 **어느 계층이 차단했는지**를 한 표에서 확인합니다. 로컬과 CI runner의 kind 클러스터에서만 실행하며, 레지스트리 푸시나 배포는 하지 않습니다.

### 구성
| 이름 | 역할 |
|---|---|
| `enroll-app` | 커밋 [`a01429e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a01429e)의 `apps/web` (`k8s/Dockerfile`로 빌드) |
| `gateway` | 앱에 접근이 허용된 유일한 출발지 |
| `bystander` | 같은 네임스페이스에 있지만 허용되지 않은 출발지 |
| `outsider` | 정책이 없는 다른 네임스페이스의 출발지 |

지금 `main`의 `apps/web`은 로그인 요청에 포함된 아이디와 비밀번호를 API에 보냅니다. kind 클러스터에는 API와 DB를 올리지 않았습니다. 그래서 `k8s/up.sh`는 API에 요청을 보내지 않는 커밋 `a01429e`의 `apps/web`으로 `enroll-app`의 이미지를 빌드합니다.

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

- 초록색 실선 화살표는 네트워크 정책이 허용하는 연결을 나타냅니다.
- 빨간색 점선 화살표는 네트워크 정책이 차단하는 연결을 나타냅니다.

네트워크 정책은 앱에서 `gateway`로 나가는 연결도 차단합니다. 이 연결은 그림에 그리지 않았습니다.

정책은 표준 `NetworkPolicy` 3장입니다(`k8s/policies/`). 네임스페이스의 모든 파드에 Ingress와 Egress를 기본 거부로 두고, `gateway → enroll-app:3000` 한 경로만 `gateway`의 Egress와 `enroll-app`의 Ingress에서 허용합니다. `enroll-app`에는 Egress 허용 규칙이 없어서, 앱에서 나가는 연결은 모두 차단됩니다. 정책 적용과 차단 기록은 Cilium과 Hubble이 맡습니다.

### 실행
docker, kind v0.33.0, kubectl, Cilium CLI v0.20.1이 필요합니다.
```bash
./k8s/up.sh                 # 이미지 빌드, 클러스터 생성, Cilium 설치, 앱·클라이언트 배포
node k8s/verify/run.mjs     # 기준선 → 정책 적용 → 매트릭스 → Hubble 기록 확인. 어긋나면 종료 코드 1
./k8s/down.sh               # 이 저장소가 만든 클러스터만 삭제
```

### 결과
정책을 적용하기 전에는 유효한 관리자 계정으로 보낸 요청이 `bystander`와 `outsider`에서도 200을 받고, 앱은 쿠버네티스 API 서버에 연결됩니다. 정책을 적용한 뒤의 결과는 다음과 같습니다.

| 출발지 | 사용자 | 요청 | 결과 | 차단한 계층 |
|---|---|---|---|---|
| `gateway` | 비로그인 | 관리자 API | 401 | 앱 |
| `gateway` | student1 | 관리자 API | 403 | 앱 |
| `gateway` | student1 | 본인 신청 | 200 | — |
| `gateway` | student1 | 다른 사용자의 신청 | 403 | 앱 |
| `gateway` | instructor1 | 다른 강사 강의의 신청 | 403 | 앱 |
| `gateway` | admin1 | 관리자 API | 200 | — |
| `bystander` | admin1 | 관리자 API | 시간 초과 | 네트워크 (Egress 정책) |
| `outsider` | admin1 | 관리자 API | 시간 초과 | 네트워크 (Ingress 정책) |
| `enroll-app` | — | 쿠버네티스 API 서버로 연결 | 시간 초과 | 네트워크 |
| `enroll-app` | — | `gateway` 3000번으로 연결 | 시간 초과 | 네트워크 |

- 유효한 관리자 계정으로 보낸 요청이라도 허용되지 않은 출발지에서 오면 앱에 도달하지 못합니다. 허용된 출발지에서 온 요청이라도 권한이 없으면 앱의 정책 함수가 거부합니다.
- 시간 초과만으로는 정책 때문인지 알 수 없어서, 네트워크에서 차단된 네 줄이 Hubble에 정책 거부(`POLICY_DENIED`)로 남았는지와 차단 방향을 함께 확인합니다.
- 서버가 없는 포트에 TCP로 연결하면, 정책을 적용하기 전에는 즉시 거절(`REFUSED`)되고 적용한 뒤에는 응답 없이 시간 초과가 됩니다. Cilium이 패킷을 응답 없이 폐기하기 때문입니다. 그래서 닫힌 포트와 정책 차단을 구분할 수 있습니다.

### 확인한 범위
- 로컬(arm64, 2026-11-15): 클러스터를 지우고 처음부터 실행해 기준선 4건, 두 계층 매트릭스 10건, Hubble 기록 4건이 모두 기대와 일치.
- GitHub Actions runner(amd64, 2026-11-15): pull request 실행에서 `netpol` job 통과.
- 기본 거부 정책에서 Egress를 일부러 뺐을 때 4건이 어긋나 종료 코드 1로 끝나는 것을 로컬에서 확인.

## 문서

| 문서 | 내용 |
|---|---|
| [docs/decisions.md](docs/decisions.md) | v2의 설계 결정과 채택하지 않은 대안 |
| [docs/v2-defects.md](docs/v2-defects.md) | v2에서 다루는 결함 목록과 남기는 방법 |
| [docs/diagnosis/](docs/diagnosis/) | 결함별 진단 보고서(재현 절차, 원인, 조치 방안 비교, 재확인) |
| [docs/ci-hardening.md](docs/ci-hardening.md) | CI가 막는 것과 그 비용 |
| [docs/zero-trust-mapping.md](docs/zero-trust-mapping.md) | v1 인가 구조와 NIST SP 800-207의 대응 |
| [docs/v1.md](docs/v1.md) | v1(단일 Next.js 앱)의 브랜치, 의도된 결함, `fixed` 브랜치 요약, 한계 |

## 한계

- 결함 여덟 개는 대표적인 유형이고 전체 목록이 아닙니다. v2는 세션 고정과 로그인 시도 횟수 제한을 다루지 않습니다.
- API는 refresh token을 폐기하지만 access token은 폐기하지 않습니다. 로그아웃한 뒤에도 access token은 만료(15분)될 때까지 유효합니다.
- v2는 HTTPS를 쓰지 않습니다. 브라우저와 Next.js 서버 사이, Next.js 서버와 API 사이(구간 2), API와 DB 사이(구간 3)의 패킷은 암호화되지 않습니다.
- 이 저장소는 배포한 환경이 없습니다. 결함 여덟 개는 로컬과 CI runner에서만 재현했습니다.
- CI는 브라우저를 실행하지 않습니다.
- v2의 한계 전체는 [docs/v2-defects.md](docs/v2-defects.md) 5절에, v1의 한계는 [docs/v1.md](docs/v1.md)에 있습니다.
- 네트워크 계층 검증은 단일 노드 로컬 클러스터(kind)에서 했습니다.
  - 검증한 앱은 지금 `main`의 `apps/web`이 아니라 커밋 `a01429e`의 `apps/web`입니다. kind 클러스터에는 API와 DB를 올리지 않아서, Next.js 서버와 API 사이, API와 DB 사이에는 네트워크 정책을 적용하지 않았습니다.
  - 정책은 주소와 포트 수준(L3/L4)입니다. 네트워크 정책은 어떤 사용자가 어떤 경로를 요청했는지 확인할 수 없습니다. 사용자와 경로에 따른 판단은 앱의 `can()`이 합니다.
  - `gateway`는 허용된 출발지를 나타내는 빈 파드입니다. 실제 게이트웨이처럼 인증이나 라우팅을 하지 않습니다.
  - 요청을 서비스 이름이 아니라 서비스 IP로 보내서 DNS 허용 규칙을 두지 않았습니다. 이름으로 호출하는 구성이라면 DNS 허용이 추가로 필요합니다.
  - 구간 암호화(mTLS 등), 노드가 여러 개인 경우, 정책 변경이 반영되는 시간, 처리량과 지연은 확인하지 않았습니다.
  - 노드(kubelet)가 보내는 준비 상태 확인이 정책 아래에서 어떻게 처리되는지는 따로 검증하지 않았습니다.

## v1

v1은 단일 Next.js 앱입니다. v1의 설명은 [docs/v1.md](docs/v1.md)에 있습니다. v1의 마지막 상태는 [`v1.4` 태그](https://github.com/loquemedalagana/secure-enroll-demo/tree/v1.4)에 있습니다.

---
작성: Claude Code 보조 · 검증: 테스트와 응답 점검을 직접 실행해 확인
