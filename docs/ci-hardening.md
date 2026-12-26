# CI 하드닝: 파이프라인이 구조적으로 막는 것

> 의존성과 CI 설정의 변경을 사람이 매번 확인하지 않아도, 기준에 맞지 않는 변경은 CI가 실패해서 `main`에 병합되지 않도록 파이프라인을 구성했습니다. 각 통제가 무엇을 막고 어떤 비용이 드는지, 그리고 아직 남은 위험이 무엇인지 함께 적습니다.

## 1. 구성

| 잡 | 하는 일 | 권한 |
|---|---|---|
| `web` (v1의 `test`) | `apps/api`(Nest.js)를 빌드하고 runner 안의 PostgreSQL(service container)에 마이그레이션과 seed를 적용한 뒤, `apps/web`(Next.js)에서 `npm ci` → `npm run lint` → `npm run build` → `npm test` 37건(`matrix` 11건, `login` 6건, `refresh` 8건, `cancel` 8건, `memo` 1건, `roster` 3건) 실행 | `contents: read` |
| `api` | runner 안의 PostgreSQL(service container)에 `apps/api`의 마이그레이션과 seed를 적용하고 `npm test` 173건 실행 | `contents: read` |
| `packet-capture` | 도커 네트워크에 DB, API, Next.js 서버 컨테이너를 띄우고 [`.github/scripts/packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/83f00b8/.github/scripts/packet-capture.mjs)로 구간 2(Next.js 서버와 API 사이)와 구간 3(API와 DB 사이)의 패킷을 캡처. 비밀번호, access token, refresh token이 포함된 횟수를 세고, 기대한 결과와 다르면 실패. 결과 표는 Summary에 남김 | `contents: read` |
| `audit (web)`, `audit (api)` | `.github/scripts/audit-gate.mjs`로 앱별 `npm audit` 결과를 앱별 예외 목록과 대조 | `contents: read` |
| `netpol` | runner 안에 kind 클러스터를 만들고 `k8s/up.sh` → `k8s/verify/run.mjs`로 네트워크 정책과 앱 인가를 함께 확인. 앱의 이미지는 커밋 `a01429e`의 `apps/web`으로 빌드. 결과 표는 Summary에 남김 | `contents: read` |

```mermaid
flowchart LR
  trig(["push · PR<br/>main"])

  subgraph web["web · 웹 테스트 (Next.js)"]
    t1["npm ci"] --> t4["npm run lint"] --> t2["npm run build"] --> t3["npm test<br/>37건"]
  end
  subgraph api["api · API 테스트 (Nest.js)"]
    p1["npm ci"] --> p2["npm run build"] --> p3["PostgreSQL에<br/>마이그레이션과<br/>seed 적용"] --> p4["npm test<br/>173건"]
  end
  subgraph audit["audit · 의존성"]
    a1["audit-gate.mjs<br/>앱별 예외 목록과<br/>대조"]
  end
  subgraph netpol["netpol · 네트워크 정책"]
    n1["kind · Cilium CLI<br/>체크섬 확인"] --> n2["k8s/up.sh<br/>클러스터 · 배포"] --> n3["k8s/verify/run.mjs<br/>기준선 · 매트릭스"] --> n4["Summary에<br/>결과 표를 남김"]
  end
  subgraph pcap["packet-capture · 패킷 캡처"]
    c1["API 빌드<br/>웹 빌드"] --> c2["packet-capture.mjs<br/>구간 2와 구간 3의<br/>패킷에서 값을 셈"] --> c3["Summary에<br/>결과 표를 남김"]
  end

  trig --> t1
  trig --> p1
  trig --> a1
  trig --> n1
  trig --> c1

  classDef app fill:#ddf4ff,stroke:#0969da,color:#0a3069
  classDef supply fill:#fff1d6,stroke:#9a6700,color:#4d2d00
  classDef net fill:#d1f5dd,stroke:#1a7f37,color:#0b3d1b
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class t1,t4,t2,t3,p1,p2,p3,p4 app
  class a1 supply
  class n1,n2,n3,n4,c1,c2,c3 net
  class trig neutral
  style web fill:#ffffff,stroke:#57606a,color:#24292f
  style api fill:#ffffff,stroke:#57606a,color:#24292f
  style audit fill:#ffffff,stroke:#57606a,color:#24292f
  style netpol fill:#ffffff,stroke:#57606a,color:#24292f
  style pcap fill:#ffffff,stroke:#57606a,color:#24292f
```

GitHub Actions는 `web`, `api`, `packet-capture`, `audit`, `netpol` 잡을 서로 기다리지 않고 따로 실행합니다. GitHub Actions는 `audit` 잡을 `apps/web`과 `apps/api`에 한 번씩 실행합니다.

- 회색 상자는 CI를 시작하는 이벤트(`main`의 push와 pull request)를 나타냅니다.
- 파란색 상자는 `web`의 lint 단계와, `web`(Next.js)과 `api`(Nest.js)를 빌드하고 테스트하는 단계를 나타냅니다.
- 주황색 상자는 의존성을 확인하는 단계를 나타냅니다.
- 초록색 상자는 네트워크 정책을 확인하는 단계와 패킷을 캡처하는 단계를 나타냅니다.

- 트리거: `main`의 push와 pull request, 그리고 Actions 탭의 수동 실행(`workflow_dispatch`). v1 브랜치(`vulnerable`, `fixed`, `k8s-netpol`)는 ruleset `v1-frozen`이 변경을 금지하므로, v1 브랜치에서 push로 CI가 실행되는 일은 없습니다. `vulnerable`은 의도된 결함 때문에 테스트 4건이 실패하는 것이 정상이라 자동 실행 대상이 아닙니다.
- 잡을 나눠서, 하나가 실패해도 나머지 결과는 따로 보이게 했습니다.
- `netpol` 잡의 워크플로에는 도구 설치와 스크립트 호출만 두었습니다. 내용은 로컬에서도 그대로 실행할 수 있는 `k8s/`의 스크립트에 있습니다. 클러스터는 runner와 함께 사라집니다.

## 2. 통제와 비용

| 통제 | 막는 위협 | 비용 | 남은 위험 |
|---|---|---|---|
| 액션을 커밋 SHA로 고정(태그는 주석) | 태그가 다른 커밋으로 옮겨지거나 탈취되어 의도하지 않은 코드가 실행됨 | 새 버전이 나와도 자동으로 반영되지 않음. 갱신 자동화(Dependabot)를 넣지 않아, 직접 확인해 업그레이드하지 않으면 오래된 버전을 계속 쓰게 됨 | 고정한 커밋 자체의 결함 |
| 기본 토큰 권한 `{}`, 잡마다 `contents: read` | 토큰이 유출됐을 때 쓰기 권한이 남용됨 | 권한이 필요한 단계가 생길 때마다 명시해야 함 | 읽기 토큰으로 저장소를 읽을 수 있음(공개 저장소라 영향 작음) |
| checkout의 `persist-credentials: false` | 이후 단계(npm 스크립트 등)가 `.git/config`에 남은 토큰을 읽어 유출 | CI 안에서 git push를 못 함(필요 없음) | — |
| 시크릿 없음, `pull_request_target` 미사용 | 포크에서 온 PR이 시크릿이나 쓰기 토큰에 접근 | CI에서 배포나 외부 연동을 할 수 없음 | — |
| `npm ci`와 커밋된 잠금 파일 | 설치 시점에 의도하지 않은 버전이 설치됨 | 의존성을 바꿀 때마다 잠금 파일 갱신이 필수 | 잠금 파일에 고정된 버전의 권고 → 감사 게이트가 다룸 |
| 의존성 캐시 미사용 | 캐시 오염을 통한 변조 | 실행마다 설치 시간이 늘어남 | — |
| 감사 게이트: high 이상 차단, 권고 ID 단위 예외, 만료일 | 새 high 이상 권고가 확인되지 않은 채 포함됨, 수용한 위험이 기한 없이 방치됨 | 예외 목록 관리, 만료마다 다시 판단해야 함 | moderate·low 16건은 차단하지 않음. 예외 14건은 수용 중인 위험 |
| `apps/web`의 lint(oxlint) 규칙 세 개(`no-restricted-globals`, `no-restricted-properties`, `react/no-danger`) | `document.cookie`를 통해 브라우저에서 토큰을 바로 읽거나, `localStorage` 혹은 `sessionStorage`에 토큰을 저장하는 코드가 `main`에 병합됨. sanitize하지 않은 값을 `dangerouslySetInnerHTML`로 출력하는 코드가 `main`에 병합됨 | lock 파일(`apps/web/package-lock.json`)에 패키지 20개(oxlint 1개, 플랫폼별 실행 파일 19개)가 추가됨 | API의 코드에는 lint가 없음. 규칙에 적은 이름(`localStorage`, `sessionStorage`, `document.cookie`, `window.localStorage`, `window.sessionStorage`)을 쓰지 않고 토큰을 읽거나 저장하는 코드는 oxlint가 오류로 보고하지 않음 |
| 내려받는 도구(kind, Cilium CLI)를 버전과 SHA-256으로 고정 | 릴리스 파일이 바뀌거나 다른 파일로 바꿔치기됨 | 버전을 올릴 때마다 체크섬도 직접 갱신해야 함 | kind v0.33.0과 Cilium CLI v0.20.1 자체의 결함([`.github/workflows/ci.yml` 168~171행](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/.github/workflows/ci.yml#L168-L171)). runner에 미리 설치된 docker와 kubectl은 고정하지 않음 |
| 컨테이너 이미지를 다이제스트로 고정(Node 베이스, kind 노드) | 같은 태그가 다른 이미지를 가리키게 됨 | 베이스 이미지의 보안 패치가 자동으로 들어오지 않음 | Cilium 이미지는 직접 고정하지 않고, 고정한 버전(1.20.1)의 설치 차트가 지정한 다이제스트를 따름 |
| 앱 이미지를 레지스트리에 푸시하지 않고 `kind load`로만 전달 | 빌드한 이미지가 외부에 공개되거나 다른 곳에서 당겨짐 | runner마다 이미지를 새로 빌드해야 함 | — |
| `packet-capture` job이 pcap 파일을 임시 폴더에만 저장하고 끝나기 전에 삭제. artifact로 올리지 않음. 스크립트는 값을 출력하지 않고 횟수만 출력. 컨테이너 이미지 세 개(PostgreSQL, Node, `nicolaka/netshoot`)는 다이제스트로 고정([32\~34행](https://github.com/loquemedalagana/secure-enroll-demo/blob/83f00b8/.github/scripts/packet-capture.mjs#L32-L34)) | pcap 파일에 포함된 access token, refresh token, 비밀번호, 전화번호가 artifact나 로그로 공개됨 | 실패한 실행의 패킷을 나중에 열어 볼 수 없음 | `packet-capture`는 ruleset `main`의 필수 점검 5건에 없어서, 이 job이 실패해도 `main`에 병합할 수 있음. 구간 2의 패킷에 비밀번호와 토큰이 평문으로 포함되는 것은 그대로임([`v2-defects.md` 5절](v2-defects.md)) |
| `timeout-minutes`, `concurrency` | 멈춘 잡이 runner를 계속 점유함, 같은 브랜치의 중복 실행 | 오래 걸리는 정상 실행이 중단될 수 있음 | — |
| ruleset `main`이 pull request와 필수 점검 5건(`web`, `api`, `netpol`, `audit (web)`, `audit (api)`)을 요구하고 강제 푸시와 삭제를 금지 | CI가 실패한 변경이 `main`에 병합됨, `main`의 이력이 덮어써짐 | 문서 한 줄을 고칠 때도 pull request를 만들고 CI 통과를 기다려야 함 | 필요한 승인 수가 0이라 작성자가 혼자 병합할 수 있음 |
| ruleset `tags`와 `v1-frozen`이 태그와 v1 브랜치(`vulnerable`, `fixed`, `k8s-netpol`)의 변경과 삭제를 금지 | 결함 태그와 수정 태그, v1 브랜치가 다른 커밋을 가리키게 됨 | 잘못 만든 태그를 지우거나 옮길 수 없음 | — |

## 3. 감사 게이트 설계

**현재 상태.** `next`를 14.x 최신 패치인 14.2.35로 업그레이드해 권고가 36건에서 29건(critical 3, high 11, moderate 13, low 2)으로 줄었습니다(2026-10-24 기준). 이후 moderate 권고 1건이 새로 공개돼 2026-11-23 기준으로는 30건입니다. 게이트는 high 이상만 보므로 대상 건수는 그대로입니다. 남은 high 이상 14건은 15.5.x 이상으로 메이저 버전을 업그레이드해야 해결됩니다. 이 중 `postcss` 2건은 `next`가 내부에 고정한 `postcss@8.4.31`에서 옵니다. 이 앱을 로컬과 CI runner에서만 실행하고 외부에 노출하지 않으므로 이 14건을 예외로 두었습니다. 만료일(2027-01-31)에 다시 판단합니다.

**검토한 세 안.**
- 결과만 기록(report-only): 항상 통과하므로 가용성은 가장 높지만, 통제가 아니라 관찰입니다.
- critical만 차단: 현재 critical이 있어 CI가 계속 실패합니다. CI가 항상 실패하면, 새 권고가 공개되어도 CI의 결과가 달라지지 않습니다.
- **high 이상 차단 + 문서화된 예외 (채택):** 지금 아는 위험은 사유와 기한을 붙여 수용합니다. 예외 목록에 없는 high 이상 권고가 있으면 CI가 실패합니다.

**설계 판단.**
- **예외는 패키지가 아니라 권고 ID(GHSA) 단위입니다.** 패키지 단위로 예외를 적용하면 같은 패키지에 새 권고가 생겨도 드러나지 않습니다.
- **모든 예외에 만료일(2027-01-31)이 있습니다.** 만료되면 CI가 실패해서, 위험 수용을 다시 판단하게 만듭니다. 패치는 바로 적용합니다. 메이저 업그레이드는 계획을 세우고, 업그레이드할 때까지 해당 권고를 예외 목록에 둡니다.
- **판단할 수 없으면 실패합니다(fail-closed).** 레지스트리 장애 등으로 `npm audit`이 실패하면 CI도 실패합니다. 가용성을 일부 포기하는 대신, 권고를 확인하지 못한 채 CI가 통과하는 일을 없앴습니다.
- 목록에 있지만 더 이상 보고되지 않는 예외는 경고만 하고 통과시킵니다. 의존성을 올린 직후 CI가 실패하지 않게 하기 위해서입니다.

**patched 버전이 있는 권고.** patched 버전이 있는 권고는 예외 목록에 넣지 않고 버전을 올립니다. 2026-12-01에 공개된 GHSA-ghv9-86vm-4v8m(critical, `cross-spawn` 7.0.0 이상 7.1.0 미만)은 `apps/api`의 `prisma@7.10.1` → `@prisma/dev` → `foreground-child` → `cross-spawn@7.0.6`에서 보고됐습니다. `apps/api/package-lock.json`에서 `cross-spawn`만 `7.1.2`로 올렸습니다(커밋 [`e0f87df`](https://github.com/loquemedalagana/secure-enroll-demo/commit/e0f87df)). `apps/api/package.json`은 바꾸지 않았습니다. `effect`와 `mysql2`는 `overrides`로 버전을 바꿨습니다([`decisions.md`](decisions.md) 7번, 12번). `.github/audit-exceptions.api.json`의 `exceptions`는 빈 배열입니다.

## 4. 검증 (로컬에서 직접 실행)

| 경우 | 결과 |
|---|---|
| 현재 예외 목록 | 통과 (2026-11-23 실행: 권고 30건, 게이트 대상 14건, 예외 14건) |
| 예외 하나를 뺀 목록 | 실패: 목록에 없는 critical 권고 보고 |
| 만료일이 지난 예외 + 존재하지 않는 예외 | 실패: 만료 예외 보고, 존재하지 않는 예외는 경고 |
| 접근할 수 없는 레지스트리 | 실패: 결과를 읽지 못해 실패로 처리 |

- `npm ci`, `npm run build`, `npm test` 29건 통과 (Node 24)
- `actionlint` 1.7.12로 워크플로 정적 검사 통과
- GitHub Actions에서 `main`과 `fixed` 푸시 실행 모두 `test`·`audit` 통과 (2026-10-24)
- `netpol` 잡 추가 후: 로컬에서 클러스터를 지우고 처음부터 실행해 통과, `actionlint` 통과, GitHub Actions의 pull request 실행에서 `test`·`audit`·`netpol` 통과 (2026-11-15). runner에서 `netpol` 잡이 끝나는 데 약 2분 30초가 걸렸습니다.

## 5. 범위 밖과 확장 설계안 (구현하지 않음)

| 항목 | 이번에 넣지 않은 이유 | 넣는다면 |
|---|---|---|
| Next.js 15.5.x 이상으로 메이저 업그레이드 | React 19와 비동기 요청 API 대응이 필요해 별도 작업으로 분리 | 예외 14건을 대부분 지우는 가장 직접적인 해결 |
| Dependabot (actions·npm) | 작은 데모에서 갱신 PR 관리 비용이 큼 | actions만 주 단위로 갱신 PR을 받아, 고정한 버전이 오래 방치되는 문제를 줄임 |
| OSV-Scanner | `npm audit`과 같은 권고 데이터를 많이 공유해 이 규모에서 추가 이득이 작음 | 여러 생태계가 섞이면 두 번째 점검으로 |
| GitHub OIDC로 클라우드 역할 위임 | 배포·클라우드 설정은 이 저장소의 범위 밖 | 장기 액세스 키 없이 짧은 수명의 자격 증명으로 배포 |
| 환경 보호 규칙, 승인 단계 | 배포가 없음 | 운영 반영 전 사람의 승인을 강제 |
| SBOM, 빌드 출처 증명과 서명 | 배포 산출물이 없음 | 무엇으로 빌드했는지 증명하고 변조를 검증 |

---
작성: Claude Code 보조 · 검증: 감사 게이트 4가지 경우, 빌드·테스트, 네트워크 정책 매트릭스, actionlint, GitHub Actions 실행 결과를 직접 확인
