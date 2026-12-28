# CI 하드닝: 파이프라인이 구조적으로 막는 것

> 의존성과 CI 설정 변경을 매번 수동으로 검토하지 않아도, 기준에 어긋나는 변경은 CI가 실패해 `main`에 병합되지 않도록 파이프라인을 구성했습니다. 각 통제가 막는 위협과 비용, 남은 위험을 함께 정리합니다.

## 1. 구성

| job | 하는 일 | 권한 |
|---|---|---|
| `web` (v1의 `test`) | `apps/api` 빌드 및 PostgreSQL 마이그레이션·seed 후 `apps/web`에서 `npm ci` → `npm run lint` → `npm run build` → `npm test` 37건(`matrix` 11, `login` 6, `refresh` 8, `cancel` 8, `memo` 1, `roster` 3) 실행 | `contents: read` |
| `api` | PostgreSQL 마이그레이션·seed 후 `apps/api`에서 `npm test` 175건 실행 | `contents: read` |
| `packet-capture` | 임시 도커 네트워크에 DB·API·Next.js 컨테이너를 띄워 [`.github/scripts/packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/83f00b8/.github/scripts/packet-capture.mjs)로 구간 2(Next.js–API)와 구간 3(API–DB) 패킷을 캡처하고 민감 값 노출 횟수를 검증. 결과 표를 Summary에 기록 | `contents: read` |
| `audit (web)`, `audit (api)` | `.github/scripts/audit-gate.mjs`로 앱별 `npm audit` 결과를 예외 목록과 대조 | `contents: read` |
| `netpol` | 임시 kind 클러스터에서 `k8s/up.sh` → `k8s/verify/run.mjs`로 NetworkPolicy와 앱 인가를 함께 검증(앱 이미지는 커밋 `a01429e`의 `apps/web`). 결과 표를 Summary에 기록 | `contents: read` |

```mermaid
flowchart LR
  trig(["push · PR<br/>main"])

  subgraph web["web · 웹 테스트 (Next.js)"]
    t1["npm ci"] --> t4["npm run lint"] --> t2["npm run build"] --> t3["npm test<br/>37건"]
  end
  subgraph api["api · API 테스트 (Nest.js)"]
    p1["npm ci"] --> p2["npm run build"] --> p3["PostgreSQL에<br/>마이그레이션과<br/>seed 적용"] --> p4["npm test<br/>175건"]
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

- 5개 job(`web`, `api`, `packet-capture`, `audit`, `netpol`)은 병렬로 실행되며, `audit`은 `apps/web`과 `apps/api` 각각 실행됩니다. 하나가 실패해도 나머지 결과를 바로 확인할 수 있습니다.
- 트리거는 `main`의 push·PR과 수동 실행(`workflow_dispatch`)입니다. v1 브랜치(`vulnerable`, `fixed`, `k8s-netpol`)는 ruleset `v1-frozen`으로 변경을 막아 두었습니다.
- `netpol` job은 도구 설치와 스크립트 호출만 담당하고, 실제 클러스터 구성과 검증 로직은 로컬과 동일한 `k8s/` 스크립트에 두었습니다.

## 2. 통제와 비용

| 통제 | 막는 위협 | 비용 | 남은 위험 |
|---|---|---|---|
| 액션을 커밋 SHA로 고정(태그는 주석) | 태그 재지정·탈취로 의도치 않은 코드 실행 | Dependabot 미사용으로 수동 업그레이드 필요 | 고정한 커밋 자체의 결함 |
| 기본 토큰 권한 `{}`, job별 `contents: read` | 토큰 유출 시 쓰기 권한 남용 | 권한이 필요한 단계마다 명시 필요 | 읽기 토큰으로 저장소 열람 가능(공개 저장소라 영향 미미) |
| checkout `persist-credentials: false` | 후속 단계(npm 스크립트 등)가 `.git/config`의 토큰 탈취 | CI 내부에서 `git push` 불가(불필요) | — |
| 시크릿 미사용, `pull_request_target` 미사용 | 포크 PR의 시크릿·쓰기 토큰 접근 | CI에서 외부 연동·배포 불가 | — |
| `npm ci` + lock 파일 커밋 | 설치 시점의 의도치 않은 버전 유입 | 의존성 변경마다 lock 파일 갱신 필요 | 고정된 버전 자체의 권고 → 감사 게이트로 대응 |
| 의존성 캐시 미사용 | 캐시 오염을 통한 변조 | 실행마다 설치 시간 증가 | — |
| 감사 게이트: high 이상 차단, GHSA 단위 예외, 만료일 | 미확인 high 이상 권고 유입, 위험 수용 방치 | 예외 목록 관리 및 만료 시 재판단 | moderate·low 16건 미차단, 예외 14건 수용 중 |
| `apps/web` oxlint 보안 규칙 3종(`no-restricted-globals`, `no-restricted-properties`, `react/no-danger`) | 클라이언트 코드의 `document.cookie`·`localStorage`·`sessionStorage` 접근 및 미정제 `dangerouslySetInnerHTML` 병합 | `apps/web/package-lock.json`에 패키지 20개 추가(설치 스크립트 0개) | API에는 lint 미적용, 규칙에 없는 우회 패턴은 미탐지 |
| 도구(kind, Cilium CLI) 버전·SHA-256 고정 | 릴리스 파일 변조·치환 | 버전 상향마다 체크섬 수동 갱신 | 도구 자체의 결함([`ci.yml` 168~171행](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/.github/workflows/ci.yml#L168-L171)), runner 사전 설치 `docker`·`kubectl` 미고정 |
| 컨테이너 이미지 다이제스트 고정(Node, kind 노드) | 동일 태그의 이미지 교체 | 베이스 이미지 보안 패치 수동 반영 | Cilium 이미지는 설치 차트(1.20.1)가 지정한 다이제스트에 의존 |
| 앱 이미지를 레지스트리 대신 `kind load`로 전달 | 빌드 이미지 외부 노출·변조 | runner마다 이미지 재빌드 | — |
| `packet-capture`: pcap 임시 저장 후 삭제, artifact 미업로드, 값 대신 횟수만 출력, 이미지 다이제스트 고정([32~34행](https://github.com/loquemedalagana/secure-enroll-demo/blob/83f00b8/.github/scripts/packet-capture.mjs#L32-L34)) | pcap에 포함된 비밀번호·토큰·전화번호 유출 | 실패 시 패킷 사후 분석 불가 | ruleset `main` 필수 점검 5건에는 미포함, 구간 2 평문 통신 자체는 미해결([`v2-defects.md` 5절](v2-defects.md)) |
| `timeout-minutes`, `concurrency` | 멈춘 job의 runner 점유, 중복 실행 | 장시간 정상 실행이 중단될 수 있음 | — |
| ruleset `main`: PR 및 필수 점검 5건(`web`, `api`, `netpol`, `audit (web)`, `audit (api)`) 강제, 강제 푸시·삭제 금지 | CI 실패 코드 병합, 이력 덮어쓰기 | 문서 1줄 수정에도 PR과 CI 통과 필요 | 필수 승인 수 0(단독 병합 가능) |
| ruleset `tags`, `v1-frozen`: 태그·v1 브랜치 변경·삭제 금지 | 결함·수정 태그 및 v1 브랜치 변조 | 잘못 만든 태그 수정·삭제 불가 | — |

## 3. 감사 게이트 설계

**현재 상태.** `next`를 14.2.35로 업그레이드해 공개 권고를 36건에서 29건으로 줄였고(2026-10-24), 이후 moderate 1건이 추가되어 2026-11-23 기준 30건입니다. 남은 high 이상 14건은 Next.js 15.5.x 이상 메이저 업그레이드가 필요하며(`postcss` 2건 포함), 로컬·CI 전용 데모 특성상 사유와 만료일(2027-01-31)을 붙여 예외로 관리합니다.

**검토한 대안.**
- 결과만 기록(report-only): 가용성은 높지만 통제 기능이 없습니다.
- critical만 차단: 기존 critical 때문에 CI가 상시 실패해 새 권고 유입을 구분할 수 없습니다.
- **high 이상 차단 + 문서화된 예외(채택):** 기존 위험은 사유와 기한을 붙여 수용하고, 미등록 high 이상 권고만 차단합니다.

**핵심 설계.**
- **GHSA 단위 예외:** 패키지 단위로 예외를 걸면 같은 패키지에 새 권고가 생겨도 묻히므로 권고 ID 단위로 관리합니다.
- **만료일 강제(2027-01-31):** 기한이 지나면 CI가 실패해 위험 수용을 다시 판단하게 합니다.
- **Fail-closed:** 레지스트리 장애 등으로 `npm audit`이 실패하면 CI도 실패 처리합니다.
- **해소된 예외 경고:** 더 이상 보고되지 않는 예외는 경고만 출력해 의존성 업그레이드 직후 빌드가 깨지지 않게 했습니다.

**patched 버전이 있는 권고.** 예외로 넘기지 않고 버전을 올립니다. 2026-12-01 공개된 `GHSA-ghv9-86vm-4v8m`(critical, `cross-spawn`)은 `apps/api/package-lock.json`에서 `cross-spawn`만 `7.1.2`로 상향했고(커밋 [`e0f87df`](https://github.com/loquemedalagana/secure-enroll-demo/commit/e0f87df)), `effect`와 `mysql2`는 `overrides`로 교체했습니다([`decisions.md`](decisions.md) 7·12번). `.github/audit-exceptions.api.json`의 예외는 0건입니다.

## 4. 검증 (로컬 및 CI 실행)

| 시나리오 | 결과 |
|---|---|
| 현재 예외 목록 | 통과 (2026-11-23: 권고 30건, 게이트 대상 14건, 예외 14건) |
| 예외 1건 제거 | 실패 (미등록 critical 권고 보고) |
| 만료된 예외 + 존재하지 않는 예외 | 실패 (만료 예외 보고, 미존재 예외는 경고) |
| 레지스트리 접근 불가 | 실패 (fail-closed) |

- `npm ci`, `npm run build`, `npm test` 통과 (Node 24)
- `actionlint` 1.7.12 워크플로 정적 검사 통과
- GitHub Actions `netpol` job 포함 전체 워크플로 통과 확인 (2026-11-15, `netpol` 소요 약 2분 30초)

## 5. 범위 밖과 확장 설계안 (미구현)

| 항목 | 미구현 사유 | 확장 시 효과 |
|---|---|---|
| Next.js 15.5.x 이상 메이저 업그레이드 | React 19 및 비동기 요청 API 대응 필요 | 예외 14건 대부분 근본 해소 |
| Dependabot (actions·npm) | 소규모 데모에서 갱신 PR 관리 비용 과다 | 고정 액션의 노후화 완화 |
| OSV-Scanner | `npm audit`과 권고 데이터 중복 | 다중 생태계 프로젝트에서 2차 검증 |
| GitHub OIDC 클라우드 역할 위임 | 배포·클라우드 범위 밖 | 장기 키 없는 단기 자격 증명 배포 |
| 환경 보호 규칙·승인 단계 | 배포 환경 없음 | 운영 반영 전 수동 승인 강제 |
| SBOM·빌드 출처 증명(Provenance) | 배포 산출물 없음 | 산출물 무결성·출처 검증 |
