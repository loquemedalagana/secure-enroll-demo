# 5. CI와 공급망 통제

> 라벨 범례 — **[실무 경험]** 과거 프로젝트에서 직접 구축·운영한 내용 / **[직접 구현·검증]** 이 저장소에 구현하고 로컬과 GitHub Actions에서 직접 실행해 확인한 내용 / **[설계 제안]** 구현하지 않고 설계로만 적은 내용\
> 이 장은 1.2의 ⑥(의존성과 CI 설정)을 다룬다. 코드의 링크와 행 번호는 커밋 `2bed67a`를 기준으로 한다. GitHub 저장소의 설정은 커밋에 남지 않으므로, GitHub API로 조회한 날짜(2026-12-29)를 함께 적는다. 테스트와 패킷 캡처가 확인하는 내용은 4장에, `defects` 워크플로의 job이 하는 확인은 3.2에 있다.

## 통제 개요

**`main`에 병합하려면 PR을 만들고 필수 점검(required status check) 5개를 통과해야 한다.** CI는 PR마다 job 14개를 실행하고, ruleset `main`은 14개 가운데 5개의 통과를 요구한다(5.1, 5.6).

**CI의 job에는 최소 권한을 적용하고, CI가 내려받는 액션, 이미지, 도구, 의존성은 고정한다.** job의 `GITHUB_TOKEN`은 저장소를 읽을 수만 있고, 액션 14곳은 모두 전체 커밋 SHA로 고정했다(5.2, 5.3).

**고정한 의존성에 공개된 권고가 있는지는 감사 게이트가 확인한다.** 예외 목록에 없는 high 이상 권고나 만료된 예외가 있으면 `audit` job이 실패한다. `apps/web`의 예외 14건은 만료일(2027-01-31)까지 수용한 위험이고, `apps/api`의 예외는 0건이다(5.4).

## 5.1 워크플로 구성과 실행 조건 **[직접 구현·검증]**

**워크플로는 `ci`와 `defects` 두 개이고, `main`에 푸시한 커밋과 `main`으로 가는 PR마다 job 14개를 실행한다.** `ci` 워크플로가 6개를, `defects` 워크플로가 8개를 실행한다. job은 서로 기다리지 않고 따로 실행되므로, 한 job이 실패해도 나머지 job의 결과를 확인할 수 있다.

순서는 job 안의 단계에 있다. 앞 단계가 실패하면 GitHub Actions는 뒤의 빌드와 테스트를 실행하지 않고 job을 실패로 처리한다. `defects` 워크플로만 결함 태그의 단계가 실패해도 수정 태그의 단계를 실행한다(`defects.yml` 127~129행).

| job | 차례로 실행하는 단계 | 시간 제한 | 실행 시간 | 필수 점검 |
|---|---|---|---|---|
| `web`([`ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L21-L79) 21~79행) | `apps/api` 설치와 빌드, 마이그레이션, seed → `apps/web` 설치 → lint → 빌드 → 웹 테스트 | 15분 | 57초 | 예 |
| `api`([83~129행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L83-L129)) | `apps/api` 설치 → Prisma 클라이언트 생성 → 빌드 → 마이그레이션 → seed → API 테스트 | 15분 | 44초 | 예 |
| `netpol`([194~237행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L194-L237)) | kind와 Cilium CLI의 체크섬 확인 → `k8s/up.sh`로 클러스터 생성 → `k8s/verify/run.mjs`로 네트워크 정책 확인 | 20분 | 2분 15초 | 예 |
| `audit (web)`, `audit (api)`([165~190행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L165-L190)) | 감사 게이트를 앱마다 한 번씩 실행한다. 의존성을 설치하지 않고 lock 파일만 읽는다 | 10분 | 12초, 6초 | 예 |
| `packet-capture`([134~162행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L134-L162)) | `apps/api` 빌드 → `apps/web` 빌드 → 패킷 캡처 스크립트 | 15분 | 58초 | 아니오 |
| `defect 1`~`defect 8`([`defects.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/defects.yml#L26-L161) 26~161행) | 결함마다 3.2의 확인 네 가지를 실행한다 | 15분 | 44초~1분 56초 | 아니오 |

실행 시간은 커밋 `2bed67a`의 `ci` 실행([52153739394](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739394))과 `defects` 실행([52153739516](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739516))에서 job이 시작한 시각과 끝난 시각의 차이다(2026-12-27). job 14개는 모두 통과했다.

![그림 17. PR에서 실행되는 job 14개와 ruleset main의 필수 점검 5개](diagrams/05_ci_gate.svg)

*그림 17. ruleset `main`은 필수 점검 5개가 모두 통과한 PR만 `main`에 병합할 수 있게 한다. 점선 테두리의 상자는 필수 점검이 아닌 job이다. `packet-capture` job과 `defect 1`~`defect 8` job은 PR마다 실행되지만, 실패해도 PR을 병합할 수 있다(5.7).*

| 정한 것 | 설정 | 이유와 대가 |
|---|---|---|
| 트리거 | `main`에 푸시, `main`으로 가는 PR, 수동 실행(`workflow_dispatch`)이다(`ci.yml` 5~10행, `defects.yml` 11~16행) | 병합하기 전과 병합한 뒤에 같은 job을 실행한다. 정기 실행(`schedule`)은 두지 않았다(5.7) |
| 테스트 실패의 전달 | 테스트 출력을 `tee`로 파일에 저장하는 `web` job과 `api` job에 `shell: bash`를 지정했다(`ci.yml` 51행, 112행) | `shell: bash`를 지정하면 `pipefail`이 켜진다. `tee`가 정상으로 끝나도 테스트가 실패했으면 단계가 실패한다 |
| 시간 제한 | job마다 `timeout-minutes`를 10분, 15분, 20분 가운데 하나로 지정했다 | 멈춘 job이 runner를 계속 쓰지 않게 한다. 제한보다 오래 실행되는 정상 job도 중단된다 |
| 중복 실행 | `concurrency`의 `cancel-in-progress: true`로 같은 브랜치나 같은 PR의 이전 실행을 취소한다(`ci.yml` 15~17행) | runner를 덜 쓴다. `main`에 연달아 병합하면 먼저 병합한 커밋의 실행이 끝나기 전에 취소될 수 있다 |

## 5.2 job의 최소 권한 **[직접 구현·검증]**

**워크플로의 기본 권한은 `permissions: {}`이고, job에는 저장소를 읽는 `contents: read` 하나만 지정한다.** `GITHUB_TOKEN`은 GitHub Actions가 job마다 발급하는 토큰이고, API가 발급하는 access token(2.4)과는 관계가 없다. 기본 권한은 [`ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L13) 13행과 [`defects.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/defects.yml#L19) 19행에 있다. job에 권한을 적지 않으면 `GITHUB_TOKEN`에는 `contents: read`도 없다(기본 거부).

```
packet-capture:
  runs-on: ubuntu-24.04
  timeout-minutes: 15
  permissions:
    contents: read
  defaults:
    run:
      shell: bash
  steps:
    - uses: actions/checkout@3d3c42e5aac5ba805825da76410c181273ba90b1 # v7.0.1
      with:
        persist-credentials: false
```

*코드 11. [`ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L134-L145) 134~145행이다. `packet-capture` job의 권한은 `contents: read` 하나다. 액션은 태그가 아니라 전체 커밋 SHA로 적고, 사람이 읽을 버전은 주석으로 남긴다.*

**`packet-capture` job은 패킷을 캡처하지만 `GITHUB_TOKEN`의 권한은 나머지 job과 같다.** 실행 52153739394의 `packet-capture` job 로그에 기록된 권한은 `Contents: read`와, 워크플로에 적지 않아도 포함되는 `Metadata: read`다. 패킷을 캡처하는 데 필요한 권한은 `tcpdump`를 실행하는 컨테이너에만 `--cap-add NET_ADMIN`과 `--cap-add NET_RAW`로 지정한다([`packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/packet-capture.mjs#L153-L154) 153~154행). PostgreSQL, API, Next.js 서버 컨테이너에는 지정하지 않는다(139행, 158행, 161행).

| 통제 | 설정 | 대응하는 위협 | 대가 |
|---|---|---|---|
| job의 권한 | job 정의 6개에 모두 `contents: read`만 있다 | 액션이나 의존성의 코드가 `GITHUB_TOKEN`을 읽어 저장소에 커밋을 푸시한다 | 쓰기 권한이 필요한 단계를 추가하면 job에 권한을 따로 적어야 한다 |
| `persist-credentials: false` | `actions/checkout` 8곳에 모두 지정했다 | `actions/checkout`이 runner에 저장한 `GITHUB_TOKEN`을 뒤에 실행되는 npm 스크립트가 읽는다 | CI에서 `git push`를 할 수 없다 |
| 저장소 시크릿과 `pull_request_target`을 쓰지 않음 | DB 비밀번호와 서명 키는 runner 안에서만 쓰는 더미 값이다(`ci.yml` 33행, 45행) | 포크에서 온 PR의 코드가 시크릿이나 쓰기 권한이 있는 `GITHUB_TOKEN`을 읽는다 | CI에서 배포하거나 외부 서비스에 연동할 수 없다 |
| 의존성 캐시를 쓰지 않음 | `actions/cache`와 `actions/setup-node`의 `cache` 설정이 없다 | 캐시 오염(cache poisoning). 공격자가 변경한 캐시의 의존성을 이후의 실행이 설치한다 | job마다 의존성을 다시 내려받으므로 설치 시간이 늘어난다 |
| `strategy.matrix` 값의 전달 | 앱 이름과 결함 번호를 명령 문자열에 직접 넣지 않고 환경 변수로 전달한다(`ci.yml` 187~190행, `defects.yml` 59행) | 값에 포함된 문자열이 셸 명령으로 실행된다 | 단계마다 환경 변수를 적어야 한다 |

## 5.3 액션, 이미지, 도구, 의존성의 고정 **[직접 구현·검증]**

**액션은 전체 커밋 SHA로, 컨테이너 이미지는 다이제스트로, 내려받는 도구는 SHA-256 체크섬으로, 의존성은 lock 파일로 고정한다.** 태그를 게시한 쪽은 태그가 가리키는 커밋이나 이미지를 변경할 수 있다. 커밋 SHA, 다이제스트, 체크섬은 내용으로 계산한 값이므로 내용이 달라지면 값도 달라진다(무결성).

| 대상 | 고정한 값 | 위치 |
|---|---|---|
| 액션 14곳 | `actions/checkout` 8곳은 `3d3c42e5aac5ba805825da76410c181273ba90b1`(v7.0.1), `actions/setup-node` 6곳은 `949feb2413d6458794dcd2491c4babbbce0c15c1`(v7.1.0)이다 | `ci.yml` 10곳, `defects.yml` 4곳 |
| 내려받는 도구 2개 | kind v0.33.0과 Cilium CLI v0.20.1의 버전과 SHA-256 체크섬이다 | [`ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L200-L204) 200~204행 |
| 의존성 | `package.json`의 버전은 모두 범위 없이 적었다. lock 파일에 기록된 패키지(`apps/web` 71개, `apps/api` 262개)에는 모두 `integrity` 해시가 있다 | [`apps/web/package-lock.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/package-lock.json), [`apps/api/package-lock.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/package-lock.json) |

액션의 고정은 GitHub 저장소의 설정으로도 요구한다. 2026-12-29에 조회한 Actions 설정은 `sha_pinning_required: true`다. 커밋 SHA로 고정하지 않은 액션이 실제로 거부되는지는 실행해서 확인하지 않았다.

컨테이너 이미지는 다섯 종류다. 아래 표에는 다이제스트의 앞 12자리만 적었다.

| 이미지 | 다이제스트(`sha256:`) | 쓰는 곳 | 위치 |
|---|---|---|---|
| `postgres:18.7-alpine3.24` | `0115267ab5a5…` | `web`, `api`, `packet-capture`, `defect 1`~`defect 8` job과 로컬의 DB | `ci.yml` 29행, 91행, `defects.yml` 41행, [`packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/packet-capture.mjs#L32-L34) 32행, [`compose.yaml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/compose.yaml#L6) 6행 |
| `node:24.11.1-alpine3.22` | `2867d550cf9d…` | `packet-capture` job의 API와 Next.js 서버 | `packet-capture.mjs` 33행 |
| `nicolaka/netshoot:v0.14` | `7f08c4aff13f…` | `packet-capture` job의 `tcpdump` | `packet-capture.mjs` 34행 |
| `node:24.22.3-alpine3.24` | `116b800c3754…` | `netpol` job이 빌드하는 앱 이미지 | [`k8s/Dockerfile`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/k8s/Dockerfile#L6) 6행, 19행 |
| `kindest/node:v1.37.0` | `a1ed56cfb0e7…` | `netpol` job의 kind 클러스터 | [`k8s/kind-config.yaml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/k8s/kind-config.yaml#L11) 11행 |

앱 이미지는 레지스트리에 푸시하지 않고 `kind load`로 runner 안의 클러스터에만 전달한다. 액션이 아니라 `curl`로 내려받는 kind와 Cilium CLI는 실행하기 전에 체크섬을 비교한다.

```
curl -fsSL -o "$bin/kind" "https://github.com/kubernetes-sigs/kind/releases/download/${KIND_VERSION}/kind-linux-amd64"
echo "${KIND_SHA256}  $bin/kind" | sha256sum --check --strict
chmod +x "$bin/kind"
curl -fsSL -o "$RUNNER_TEMP/cilium.tar.gz" "https://github.com/cilium/cilium-cli/releases/download/${CILIUM_CLI_VERSION}/cilium-linux-amd64.tar.gz"
echo "${CILIUM_CLI_SHA256}  $RUNNER_TEMP/cilium.tar.gz" | sha256sum --check --strict
tar -xzf "$RUNNER_TEMP/cilium.tar.gz" -C "$bin" cilium
```

*코드 12. [`ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L220-L225) 220~225행이다. 체크섬이 맞지 않으면 `sha256sum`이 0이 아닌 종료 코드로 끝나고, `set -euo pipefail`(217행) 때문에 단계가 실패한다. kind에 실행 권한을 부여하는 222행과 Cilium CLI의 압축을 푸는 225행은 체크섬을 확인한 뒤에 실행된다.*

**`apps/api`의 의존성은 설치 스크립트(install script)를 실행하지 않고 설치한다.** 설치 스크립트는 `npm ci`가 패키지를 설치하면서 실행하는 코드다. 악성 코드가 포함된 버전이 게시되면, 앱의 코드가 패키지를 불러오지 않아도 설치하는 것만으로 runner에서 악성 코드가 실행될 수 있다.

| 앱의 폴더 | CI의 설치 명령 | lock 파일에서 설치 스크립트가 있는 패키지 |
|---|---|---|
| `apps/api` | `npm ci --ignore-scripts`(`ci.yml` 65행, 121행, 153행, `defects.yml` 87행, 132행) | 2개(`prisma`, `@prisma/engines`). 설치 스크립트를 실행하지 않아도 `prisma generate`와 `prisma migrate deploy`가 동작하는 것을 확인했다(`docs/decisions.md` 6번 결정) |
| `apps/web` | `npm ci`(`ci.yml` 70행, 159행, `defects.yml` 97행, 141행, `k8s/Dockerfile` 12행) | 0개. 설치 스크립트를 실행하지 않게 하는 옵션은 지정하지 않았다(5.7) |

`npm ci`는 lock 파일에 기록된 버전만 설치하고, `package.json`과 lock 파일이 맞지 않으면 실패한다. `--ignore-scripts`가 실행하지 않는 것은 설치 스크립트뿐이고, 빌드와 테스트가 불러온 패키지의 코드는 runner에서 실행된다. 패키지에 포함된 악성 코드가 실행되더라도 저장소에 커밋을 푸시하거나 저장소 시크릿을 읽지 못하도록 5.2의 통제를 함께 둔다(심층 방어).

## 5.4 감사 게이트와 예외 관리 **[직접 구현·검증]**

**감사 게이트는 앱마다 `npm audit`을 실행하고, high 이상 권고를 권고 ID(GHSA) 단위로 예외 목록과 비교한다.** lock 파일은 버전을 고정하지만, 고정한 버전에 새 권고가 공개되는 것은 알려 주지 않는다. 감사 게이트는 [`audit-gate.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/audit-gate.mjs) 한 파일이고, 외부 패키지 없이 Node.js의 내장 모듈만 쓴다.

![그림 18. 감사 게이트가 통과와 실패를 정하는 순서](diagrams/05_audit_gate.svg)

*그림 18. 감사 게이트는 권고 목록을 읽지 못한 경우, 예외 목록에 없는 high 이상 권고가 있는 경우, 만료된 예외가 있는 경우에 종료 코드 1로 끝난다. 종료 코드가 1이면 필수 점검인 `audit` job이 실패하므로 PR을 병합할 수 없다.*

```
const gated = [...advisories.values()].filter((a) => GATED.has(a.severity));
const unexpected = gated.filter((a) => !byId.has(a.id));
const expired = exceptions.filter((e) => advisories.has(e.id) && e.expires < today);
const stale = exceptions.filter((e) => !advisories.has(e.id));

const failed = unexpected.length > 0 || expired.length > 0;

if (failed) process.exit(1);
```

*코드 13. `audit-gate.mjs`의 [50~53행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/audit-gate.mjs#L50-L53), [63행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/audit-gate.mjs#L63), [84행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/audit-gate.mjs#L84)이다. `GATED`는 `high`와 `critical`이고(7행), `today`는 UTC 기준의 오늘 날짜다(11행). 더 이상 보고되지 않는 예외(`stale`)는 경고만 출력하고 실패로 처리하지 않는다.*

실패 조건이 동작하는지는 `2bed67a`의 감사 게이트에 예외 목록을 변경해 넣고 로컬에서 실행해 확인했다(2026-12-29). 실행에 쓴 예외 목록은 임시 폴더에 만들었고 커밋하지 않았다.

| 실행한 경우 | 감사 게이트의 출력 | 종료 코드 |
|---|---|---|
| `apps/web`과 지금의 예외 목록 | 권고 30건(critical 3, high 11, moderate 14, low 2), 게이트 대상 14건, 예외 14건 | 0 |
| `apps/api`와 지금의 예외 목록 | 권고 0건, 예외 0건 | 0 |
| 예외 하나를 삭제한 목록 | 예외 목록에 없는 critical 권고 `GHSA-2464-fhr4-w9xw`를 출력했다 | 1 |
| 예외 하나의 만료일을 지난 날짜로 변경한 목록 | 만료된 예외 `GHSA-2464-fhr4-w9xw`를 출력했다 | 1 |
| 예외 하나의 만료일을 실행한 날(UTC)로 변경한 목록 | 만료된 예외를 출력하지 않았다 | 0 |
| 접근할 수 없는 레지스트리 | `npm audit` 결과를 읽는 데 실패했다고 출력했다 | 1 |
| 보고되지 않는 권고 ID를 추가한 목록 | 더 이상 보고되지 않는 예외라고 경고했다 | 0 |

첫째 행과 둘째 행의 건수는 `ci` 실행 52153739394의 `audit (web)` job과 `audit (api)` job 로그에 기록된 건수와 같다.

### 예외 14건을 수용한 근거와 만료

**예외 14건은 `next` 14.2.35와 `next`가 고정한 `postcss`의 권고이고, 앱을 외부에 노출하지 않는다는 조건에서만 수용했다.** 예외 목록([`audit-exceptions.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/audit-exceptions.json#L3-L6))은 예외마다 권고 ID, 패키지, 심각도, 사유, 만료일을 적는다.

| 패키지 | 예외 | 예외 목록에 적은 사유 | 만료일 |
|---|---|---|---|
| `next` 14.2.35 | 12건(critical 3, high 9) | 14.x에는 권고를 고친 버전이 없고 15.5.x 이상으로 올려야 한다. React 19와 비동기 요청 API 대응이 필요해 별도 작업으로 분리했다. 앱은 로컬과 CI의 runner에서만 실행하고 외부에 노출하지 않는다 | 2027-01-31 |
| `postcss` 8.4.31 | 2건(high 2) | `next` 14.2.35가 내부에 고정한 버전이고, `next`의 메이저 버전을 올리지 않으면 변경할 수 없다 | 2027-01-31 |

감사 게이트는 `e.expires < today`로 비교하므로 만료일 당일까지 통과하고, 2027-02-01(UTC)에 실행한 `audit (web)` job부터 실패한다. 만료된 뒤에 병합하려면 Next.js를 올리거나, 예외의 사유와 만료일을 다시 판단해 커밋해야 한다.

| 방안 | 결과 | 채택 |
|---|---|---|
| 권고를 기록만 하고 항상 통과시킨다 | 새 권고가 공개되어도 PR을 병합할 수 있다 | 채택하지 않았다 |
| critical 권고만 실패로 처리한다 | 지금 critical 권고가 3건 있어서 CI가 항상 실패한다. 새 권고가 공개되어도 CI의 결과가 달라지지 않는다 | 채택하지 않았다 |
| high 이상 권고를 실패로 처리하고, 수용한 권고는 만료일이 있는 예외로 적는다 | 예외 목록에 없는 권고가 공개되면 CI의 결과가 통과에서 실패로 달라진다 | 채택했다 |

예외는 패키지가 아니라 권고 ID 단위로 적는다. `next` 패키지 전체를 예외로 두면 `next`에 새로 공개된 critical 권고도 통과하기 때문이다. 권고 목록을 읽지 못한 실행은 통과가 아니라 실패로 처리한다(판단할 수 없으면 실패, fail-closed). 대신 레지스트리에 장애가 나면 정상 변경도 병합할 수 없다.

### patched 버전이 있는 권고

**patched 버전(취약점을 고친 버전)이 있는 권고는 예외로 두지 않고 버전을 올린다.** 저장소의 문서와 커밋 메시지에 기록된 high 이상 권고 가운데 아래 5건은 버전을 올려 해결했다. `apps/api`의 3건은 Prisma CLI가 의존하는 패키지의 권고이고, `apps/web`의 2건은 `sanitize-html`이 의존하는 패키지의 권고다.

| 앱의 폴더 | 권고 | 패키지 | 조치 | 커밋 |
|---|---|---|---|---|
| `apps/api` | `GHSA-7589-6fvf-x4pw`(high) | `effect` 3.20.0 | `package.json`의 `overrides`로 3.22.5를 지정했다 | [`cba39fa`](https://github.com/loquemedalagana/secure-enroll-demo/commit/cba39fa) (2026-11-23) |
| `apps/api` | `GHSA-ghv9-86vm-4v8m`(critical) | `cross-spawn` 7.0.6 | lock 파일에서 7.1.2로 올렸다. `package.json`은 변경하지 않았다 | [`e0f87df`](https://github.com/loquemedalagana/secure-enroll-demo/commit/e0f87df) (2026-12-01) |
| `apps/api` | `GHSA-f763-mv98-7rv9`(high) | `mysql2` 3.24.4 | `package.json`의 `overrides`로 3.25.0을 지정했다 | [`214084c`](https://github.com/loquemedalagana/secure-enroll-demo/commit/214084c) (2026-12-25) |
| `apps/web` | `GHSA-42h4-gpjh-8xhf`(high), `GHSA-67qx-9g9r-35qr`(high) | `domutils` 4.0.2 | lock 파일에서 4.1.2로 올렸다. `package.json`은 변경하지 않았다 | [`1db453e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1db453e) (2026-12-25) |

`mysql2`와 `domutils`의 권고는 `audit` job이 실패해서 확인했다(커밋 `214084c`와 `1db453e`의 메시지). `overrides`로 지정한 버전은 Prisma가 고정한 버전이 아니다. 그래서 버전을 변경한 뒤에 `prisma generate`, `prisma migrate deploy`, API 테스트가 통과하는지 확인했다(`docs/decisions.md` 7번, 12번 결정).

**[실무 경험]** 소규모 비영리 조직(A)에서는 보안 담당자 없이 개발자 2명이 맡은 환경에서 배포 파이프라인과 인프라를 직접 구성했고, 위험도를 분류하고 우선순위를 정할 체계는 없었다(1.4). 이 저장소에서는 병합을 거부할 위험도(high 이상)를 코드로 정하고, 수용한 위험은 사유와 만료일을 붙여 저장소에 기록한다.

## 5.5 lint와 타입 검사 **[직접 구현·검증]**

**CI가 코드를 실행하지 않고 검사하는 것은 `apps/web`의 lint 규칙 세 개와 `apps/web`, `apps/api`의 타입 검사다.** lint와 타입 검사가 오류를 보고하면 필수 점검인 `web` job이나 `api` job이 테스트를 실행하기 전에 실패한다. 규칙을 추가한 이유는 3장의 결함 4(3.6)와 결함 7(3.5)에 있다.

| 검사 | CI의 단계 | 오류로 보고하는 것 | 검사하지 않는 것 |
|---|---|---|---|
| `apps/web`의 lint(oxlint 1.95.0) | `web` job의 `npm run lint`([`ci.yml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/workflows/ci.yml#L74) 74행). 빌드보다 먼저 실행한다 | `localStorage`, `sessionStorage`, `document.cookie`, `dangerouslySetInnerHTML`을 쓴 코드다([`.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/.oxlintrc.json#L10-L41) 10~41행) | 규칙 세 개에 해당하지 않는 코드다. oxlint가 기본으로 켜는 correctness 범주는 껐다(8행) |
| `apps/api`의 타입 검사 | `api` job의 `npm run build`가 `tsc`를 실행한다(`ci.yml` 123행) | `strict` 설정의 타입 오류다([`tsconfig.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/api/tsconfig.json#L8) 8행) | `apps/api`에는 lint를 넣지 않았다(`docs/decisions.md` 5번 결정) |
| `apps/web`의 타입 검사 | `web` job의 `npm run build`가 `next build`를 실행한다(`ci.yml` 75행) | `strict` 설정의 타입 오류다([`tsconfig.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/apps/web/tsconfig.json#L7) 7행) | 확장자가 `.mjs`인 테스트 파일은 타입 검사 대상이 아니다 |

**워크플로에는 lint 규칙 세 개 외에 보안 결함을 찾는 정적 분석(SAST) 도구와 시크릿 스캔(secret scanning) 단계를 넣지 않았다.** 시크릿 스캔은 GitHub 저장소의 설정으로만 켜져 있다. 2026-12-29에 조회한 설정에서 시크릿 스캔과, 시크릿이 포함된 푸시를 거부하는 push protection은 켜져 있고, 개인 키처럼 특정 서비스가 발급하지 않은 시크릿을 찾는 설정(`secret_scanning_non_provider_patterns`)은 꺼져 있다. 저장소에 있는 비밀번호와 서명 키는 모두 더미 값이다. 더미 값인 DB 연결 문자열(`DATABASE_URL`)과 서명 키(`TOKEN_SECRET`)는 워크플로 파일과 `apps/api/.env.example`에 커밋되어 있는데, 시크릿 스캔 경보는 0건이다(2026-12-30 조회). GitHub 문서의 패턴 목록에서 PostgreSQL 연결 문자열은 꺼져 있는 설정(`secret_scanning_non_provider_patterns`)의 대상이고, 형식이 정해지지 않은 서명 키는 custom pattern을 등록해야 찾는다.

## 5.6 저장소 보호: ruleset 세 개 **[직접 구현·검증]**

**ruleset `main`은 필수 점검 5개를 통과한 PR만 병합할 수 있게 하고, ruleset `tags`와 `v1-frozen`은 결함의 기록이 변경되지 않게 한다.** job이 실패해도 병합을 거부하는 설정이 없으면 감사 게이트와 테스트는 결과를 알려 주기만 한다. 아래 표는 2026-12-29에 조회한 설정이고, ruleset 세 개는 모두 활성 상태다.

| ruleset | 적용 대상 | 규칙 | 대응하는 위협 |
|---|---|---|---|
| `main` | 기본 브랜치 `main` | PR과 필수 점검 5개의 통과를 요구한다. 강제 푸시와 삭제를 금지한다 | CI가 실패한 변경이 `main`에 병합되거나, `main`의 커밋 기록이 강제 푸시로 변경된다 |
| `tags` | 모든 태그 | 이미 만든 태그의 변경과 삭제를 금지한다 | 결함 태그나 수정 태그가 가리키는 커밋이 변경된다. `defects` 워크플로는 태그의 이름으로 코드를 내려받으므로(`defects.yml` 71행, 76행) 3장의 재현 결과도 달라진다 |
| `v1-frozen` | `vulnerable`, `fixed`, `k8s-netpol` 브랜치 | 브랜치의 변경과 삭제를 금지한다 | v1의 결함이 있는 코드와 수정한 코드가 변경된다 |

ruleset `main`의 세부 설정은 아래와 같다.

| 설정 | 값(2026-12-29 조회) | 결과 |
|---|---|---|
| 필수 점검 | `web`, `api`, `netpol`, `audit (web, .github/audit-exceptions.json)`, `audit (api, .github/audit-exceptions.api.json)` | GitHub은 job을 이름으로 구분한다. 예외 목록의 파일 이름을 변경하면 `audit` job의 이름도 달라지므로 ruleset을 함께 변경해야 한다 |
| 최신 `main`의 반영 | 요구한다 | PR 브랜치에 최신 `main`을 반영하고 필수 점검을 다시 통과해야 병합할 수 있다 |
| 병합 방법 | 병합 커밋만 허용한다 | 결함이 있는 구현, 실패하는 테스트, 수정 커밋이 하나로 합쳐지지 않고 `main`에 남는다(3.2) |
| ruleset을 우회할 수 있는 계정 | 없다 | 저장소 소유자의 PR도 필수 점검 5개를 통과해야 한다 |
| 필요한 승인 수 | 0 | 작성자가 혼자 병합할 수 있다(5.7) |

커밋 `2bed67a`는 PR 18을 병합한 커밋이다. [PR 18](https://github.com/loquemedalagana/secure-enroll-demo/pull/18)의 마지막 커밋 `87b19cc`에서 `ci` 실행([52152076330](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52152076330))과 `defects` 실행([52152076307](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52152076307))이 통과한 뒤에 병합했다(2026-12-27).

## 5.7 한계

**이 장의 통제가 확인하지 않거나 거부하지 않는 것은 열두 가지다.**

| 항목 | 사실 |
|---|---|
| 필수 점검이 아닌 job | `packet-capture` job과 `defect 1`~`defect 8` job은 필수 점검이 아니다. 패킷 캡처의 결과가 기대와 다르거나 결함이 재현되지 않아도 PR을 병합할 수 있다 |
| 승인과 CI 설정의 변경 | 필요한 승인 수가 0이고, 작성자는 PR에서 워크플로 파일과 예외 목록도 변경할 수 있다. ruleset `main`은 필수 점검이 통과했는지만 확인하고, 워크플로 파일이 변경됐는지는 확인하지 않으므로, 작성자가 감사 게이트의 조건을 완화한 PR을 혼자 병합할 수 있다. 저장소 소유자는 ruleset도 변경할 수 있다 |
| `expires`가 없는 예외 | 감사 게이트는 `expires` 필드가 없는 예외를 만료로 판단하지 않아서, `expires`를 삭제한 예외 목록으로 실행하면 종료 코드 0으로 끝난다(2026-12-29). 예외 목록의 `policy`에는 사유와 만료일이 있을 때만 통과한다고 적혀 있다. 지금의 예외 14건에는 모두 `expires`가 있다 |
| 만료와 새 권고를 확인하는 시점 | 정기 실행이 없다. 예외가 만료되거나 새 권고가 공개되어도, 다음에 푸시하거나 PR을 만들거나 수동으로 실행하기 전까지 CI의 결과로 드러나지 않는다 |
| `postcss` 예외 2건의 사유 | 예외 목록에는 `next`의 메이저 버전을 올리지 않으면 변경할 수 없다고 적었다. `apps/api`에서는 `effect`와 `mysql2`를 `overrides`로 변경했는데, `postcss`에 `overrides`를 검토한 기록은 저장소에 없다 |
| `next` 예외 12건의 영향 | 예외 12건은 사유 하나를 함께 쓴다. 권고마다 이 앱이 영향을 받는지 확인한 기록은 저장소에 없다 |
| 실패로 처리하지 않는 권고 | `apps/web`의 moderate 권고 14건과 low 권고 2건은 건수만 출력한다 |
| `apps/web`의 설치 스크립트 | `apps/web`은 `--ignore-scripts` 없이 설치한다. 설치 스크립트가 있는 패키지가 의존성에 추가되면 CI가 설치 스크립트를 실행한다 |
| 고정하지 않은 것 | Node.js는 메이저 버전(`node-version: 24`)만 지정했다. runner에 설치된 docker와 kubectl은 고정하지 않았다. Cilium은 버전(1.20.1)만 지정했고, Cilium 이미지의 다이제스트는 Cilium 설치 차트가 정한다 |
| 고정한 버전의 갱신 | 액션과 이미지를 갱신하는 자동화를 두지 않았다. 고정한 커밋이나 이미지에 취약점이 공개되어도 사람이 확인해 변경해야 하고, 감사 게이트는 npm 의존성만 확인한다 |
| 정적 분석과 시크릿 스캔 | 워크플로에 정적 분석(SAST) 도구와 시크릿 스캔이 없고, `apps/api`에는 lint도 없다. 저장소 설정의 시크릿 스캔은 켜져 있지만 DB 연결 문자열과 서명 키는 찾지 않는다(5.5). CI가 애플리케이션 코드의 결함을 찾는 방법은 테스트, 재현 스크립트, 타입 검사, `apps/web`의 lint 규칙 세 개다 |
| 배포와 런타임 | 배포 파이프라인, 배포 승인, 배포한 환경의 모니터링이 없다. 앱 이미지를 레지스트리에 푸시하지 않으므로, 배포할 이미지가 어느 커밋에서 빌드됐는지 확인하는 통제도 두지 않았다 |

## 5.8 운영 환경에서 추가해야 할 통제 **[설계 제안]**

**운영 환경으로 옮긴다면 배포하기 전에 Next.js를 15.5.x 이상으로 올려 예외 14건을 다시 판단해야 한다.** 예외 14건은 앱을 외부에 노출하지 않는다는 조건에서 수용했는데, 운영 환경의 앱은 외부에 노출되기 때문이다. 아래 표의 통제는 모두 구현하지 않았고, 추가할 순서대로 적었다. 구간의 암호화와 애플리케이션 계층의 통제는 4.7에 있다.

| 순서 | 보완 과제 | 커밋 `2bed67a`의 사실 | 추가할 통제 | 대가와 새로 정할 것 |
|---|---|---|---|---|
| 1 | Next.js 메이저 업그레이드 | `next` 14.2.35의 권고 12건과 `postcss`의 권고 2건을 예외로 두었다. critical 권고가 3건이다 | Next.js를 15.5.x 이상으로 올리고, 해결된 권고를 예외 목록에서 삭제한다. 남는 권고는 앱이 영향을 받는지 권고마다 확인해 사유를 따로 적는다 | React 19와 비동기 요청 API에 맞게 `apps/web`의 코드를 고쳐야 한다. 웹 테스트를 다시 통과해야 하고, 로컬 브라우저에서 한 확인(3.2)도 다시 해야 한다 |
| 2 | 필수 점검과 승인 | job 14개 가운데 9개는 필수 점검이 아니고, 필요한 승인 수는 0이다 | `packet-capture` job과 `defect 1`~`defect 8` job을 필수 점검에 추가하고, 필요한 승인 수를 1 이상으로 변경한다. 워크플로 파일과 예외 목록의 변경은 작성자가 아닌 사람이 승인하게 한다 | 결함을 추가하거나 job의 이름을 변경하면 ruleset도 함께 변경해야 한다. 승인할 사람이 한 명 더 필요하다 |
| 3 | 감사 게이트의 정기 실행과 만료일 확인 | 정기 실행이 없고, `expires`가 없는 예외는 통과한다 | `schedule` 트리거로 감사 게이트를 매일 실행하고, 실패하면 담당자에게 알린다. `expires`가 없거나 날짜 형식이 아닌 예외가 있으면 실패하게 한다 | 알림을 받을 사람과 조치 기한을 권고의 심각도마다 정해야 한다 |
| 4 | 고정한 버전의 갱신 | 액션 14곳과 이미지 다섯 종류를 사람이 확인해 갱신한다 | Dependabot으로 액션의 갱신 PR을 주 단위로 받고, 이미지의 다이제스트와 도구의 체크섬을 갱신하는 주기를 정한다. `apps/web`에도 `npm ci --ignore-scripts`를 적용한다 | 갱신 PR을 검토하는 시간이 늘어난다. 새로 게시된 버전에 악성 코드가 포함될 수 있으므로, 게시된 뒤 며칠이 지난 버전부터 받을지 정해야 한다 |
| 5 | 배포 권한과 승인 | 배포하는 워크플로와 저장소 시크릿이 없다 | 배포 job을 따로 만들고, 클라우드의 자격 증명은 저장소 시크릿에 저장하지 않고 OIDC(OpenID Connect)로 job마다 짧은 수명으로 발급받는다. `id-token: write` 권한은 배포 job에만 지정하고, 배포하기 전에 사람이 승인하게 한다 | 클라우드에서 어느 저장소와 브랜치의 job에 자격 증명을 발급할지 정해야 한다. 급한 배포를 승인할 사람과 롤백 절차도 정해야 한다 |
| 6 | 배포할 이미지의 출처 확인 | 앱 이미지를 레지스트리에 푸시하지 않고 runner 안에서만 쓴다 | 이미지를 빌드하는 job에서 SBOM(Software Bill of Materials, 이미지에 포함된 패키지의 목록)과 빌드 출처 증명(provenance)을 만들고 이미지에 서명한다. 배포하는 환경은 서명을 확인한 이미지만 실행하고, 이미지는 태그가 아니라 다이제스트로 지정한다 | 서명을 확인하는 구성이 배포하는 환경에 필요하다. 서명을 확인할 수 없으면 배포도 멈춘다(가용성) |
| 7 | 정적 분석과 시크릿 스캔 | 워크플로에 정적 분석과 시크릿 스캔이 없고, `apps/api`에는 lint가 없다 | `apps/api`에 lint를 추가하고, 정적 분석을 PR마다 실행한다. 시크릿 스캔에는 DB 연결 문자열과 서명 키를 찾는 패턴을 추가한다 | 결함이 아닌 코드를 보고한 결과도 사람이 검토해야 한다. 필수 점검으로 둘 심각도의 기준을 정해야 한다 |
| 8 | 배포한 버전의 권고 확인 | 감사 게이트는 PR과 `main`의 lock 파일만 확인한다 | 배포한 이미지의 SBOM을 새로 공개된 권고와 매일 비교하고, 권고에 해당하는 이미지가 실행 중이면 알린다 | `main`과 배포한 버전이 다를 수 있으므로, 어느 버전이 실행 중인지 기록해야 한다. 인가 판단의 모니터링은 4.7의 9번에 적었다 |

1번부터 4번까지는 지금의 저장소에 바로 추가할 수 있고, 5번과 6번은 배포할 환경을 정한 뒤에 추가할 수 있다. 7번도 지금의 저장소에 추가할 수 있지만, 이미 알고 있는 critical 권고와 필수 점검의 범위를 먼저 다루려고 뒤에 두었다. 8번은 6번에서 만든 SBOM이 먼저 있어야 한다.

**5장의 통제는 애플리케이션의 결함을 고치지 않는다.** 코드가 변경된 뒤에도 2장의 구조와 4장의 테스트가 계속 적용되도록, ruleset과 CI는 테스트가 실패한 PR과 예외 목록에 없는 high 이상 권고가 있는 PR의 병합을 거부한다.
