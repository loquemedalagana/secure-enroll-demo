# 부록. 빠른 참조 색인

> 이 부록은 본문에 적은 내용을 저장소와 CI 기록에서 찾아 확인하는 데 쓰는 색인이다. 파일의 링크와 행 번호는 커밋 `2bed67a`를 기준으로 하고, 결함이 있는 코드와 수정한 코드의 링크는 결함 태그와 수정 태그를 기준으로 한다. "본문의 절" 열에는 관련된 내용을 설명한 장이나 절의 번호를 적었다.

## A.1 저장소 구조와 핵심 문서

**API와 웹의 코드는 `apps/`에, CI와 검증 스크립트는 `.github/`에, 설계 결정과 진단 보고서는 `docs/`에 있다.**

| 위치 | 역할 | 본문의 절 |
|---|---|---|
| [`apps/api/src`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/apps/api/src) | API(Nest.js)의 코드다. `auth/`에 인증 Guard와 access token·refresh token의 발급과 검증이, `authz/`에 인가 Guard와 `can()`이, `common/`에 요청 로그가 있다 | 2장 |
| [`apps/api/prisma`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/apps/api/prisma) | DB 스키마와 마이그레이션 6개다 | 2.5, 2.6 |
| [`apps/api/test`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/apps/api/test) | API 테스트 파일 12개(175건)다 | 4.1~4.4 |
| [`apps/web`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/apps/web) | 웹(Next.js)의 코드다. `app/`에 화면과 요청을 처리하는 코드가, `lib/`에 쿠키 설정과 CSRF 방어가 있다 | 2.4, 3.4, 3.5 |
| [`apps/web/tests`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/apps/web/tests) | 웹 테스트 파일 6개(37건)다 | 4.1, 4.4 |
| [`.github/workflows`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/.github/workflows) | `ci` 워크플로와 `defects` 워크플로다 | 3.2, 5.1 |
| [`.github/scripts`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/.github/scripts) | 감사 게이트, 패킷 캡처 스크립트, 결함별 재현 스크립트(`defects/`)다 | 3.2, 4.5, 5.4 |
| [`k8s`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/k8s) | kind 클러스터의 매니페스트와 네트워크 정책 3장이다 | 1.5 |
| [`compose.yaml`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/compose.yaml) | 로컬에서 쓰는 PostgreSQL의 설정이다 | 5.3 |

| 문서 | 확인할 수 있는 것 | 본문의 절 |
|---|---|---|
| [`README.md`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/README.md) | 저장소의 구성, API의 권한 표, 실행 방법, 네트워크 계층의 검증 결과가 있다 | 1.5, 4.2 |
| [`docs/decisions.md`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/decisions.md) | 설계 결정 13개와 채택하지 않은 대안이 있다. access token은 2번, 행 잠금은 11번, 유예 시간은 13번 결정이다 | 2.4~2.6, 3.6, 4.1, 5.3~5.5 |
| [`docs/v2-defects.md`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/v2-defects.md) | 결함을 기록하는 방법(2절), 결함 목록(3절), v2의 한계(5절)가 있다 | 3.1, 3.2, 4.6 |
| [`docs/diagnosis/`](https://github.com/loquemedalagana/secure-enroll-demo/tree/2bed67a/docs/diagnosis) | 결함별 진단 보고서 8편과 로컬 브라우저의 캡처 14장이 있다. 보고서마다 위험도, 재현 절차, 원인, 조치 방안의 비교, 재확인 결과를 적었다 | 3장 |
| [`docs/ci-hardening.md`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/ci-hardening.md) | CI의 통제와 비용, 감사 게이트의 설계가 있다 | 5장 |
| [`docs/zero-trust-mapping.md`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/zero-trust-mapping.md) | v1의 접근통제 구조와 NIST SP 800-207의 대응이 있다 | 2.3 |
| [`docs/v1.md`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/v1.md) | v1의 브랜치, 의도된 결함, 한계가 있다 | 1.5 |

`main`에는 `2bed67a` 뒤에 주석과 문서의 문장을 고친 [PR 19](https://github.com/loquemedalagana/secure-enroll-demo/pull/19)와 [PR 20](https://github.com/loquemedalagana/secure-enroll-demo/pull/20)을 병합했고, 행 번호가 달라진 파일이 있다. 본문의 행 번호는 `main`이 아니라 `2bed67a`의 파일에서 확인해야 한다.

## A.2 태그와 CI 기록

**결함마다 결함 태그와 수정 태그가 하나씩 있고, 태그 16개가 가리키는 커밋은 모두 `2bed67a`의 커밋 기록에 포함되어 있다.**

| 결함과 취약점 | 결함 태그(커밋) | 수정 태그(커밋) | 보고서와 재현 스크립트 | 본문의 절 |
|---|---|---|---|---|
| **결함 1.** 관리자 컨트롤러에 `@UseGuards`가 없다. 인증 누락 | [`v2-defect-1`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-1)<br>([`5f800c0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/5f800c0)) | [`v2-fix-1`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-1)<br>([`fd7bea0`](https://github.com/loquemedalagana/secure-enroll-demo/commit/fd7bea0)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-1.md), [`defect-1.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-1.mjs) | 3.3 |
| **결함 2.** `isPublic()`이 주소의 앞부분만 비교한다. 인증 누락 | [`v2-defect-2`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-2)<br>([`1432e10`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1432e10)) | [`v2-fix-2`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-2)<br>([`11f1ae7`](https://github.com/loquemedalagana/secure-enroll-demo/commit/11f1ae7)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-2.md), [`defect-2.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-2.mjs) | 3.3 |
| **결함 3.** `console.log`가 비밀번호와 access token을 서버 로그에 기록한다. 서버 로그의 민감 정보 노출 | [`v2-defect-3`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-3)<br>([`a7ad913`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a7ad913)) | [`v2-fix-3`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-3)<br>([`2371126`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2371126)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-3.md), [`defect-3.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-3.mjs) | 3.6 |
| **결함 4.** `session` 쿠키의 옵션에 `httpOnly`가 없다. 페이지의 스크립트가 `document.cookie`를 통해 access token을 읽을 수 있음 | [`v2-defect-4`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-4)<br>([`1d32004`](https://github.com/loquemedalagana/secure-enroll-demo/commit/1d32004)) | [`v2-fix-4`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-4)<br>([`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-4.md), [`defect-4.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-4.mjs) | 3.6 |
| **결함 5.** Next.js 서버가 신청 취소를 GET 요청으로 받는다. CSRF | [`v2-defect-5`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-5)<br>([`183b405`](https://github.com/loquemedalagana/secure-enroll-demo/commit/183b405)) | [`v2-fix-5`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-5)<br>([`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-5.md), [`defect-5.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-5.mjs) | 3.4 |
| **결함 6.** 검색어를 SQL 문자열에 이어 붙인다. SQL 인젝션 | [`v2-defect-6`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-6)<br>([`2f6e5aa`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2f6e5aa)) | [`v2-fix-6`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-6)<br>([`085f3a4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/085f3a4)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-6.md), [`defect-6.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-6.mjs) | 3.6 |
| **결함 7.** 신청 메모를 sanitize하지 않고 출력한다. 저장형 XSS | [`v2-defect-7`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-7)<br>([`783071d`](https://github.com/loquemedalagana/secure-enroll-demo/commit/783071d)) | [`v2-fix-7`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-7)<br>([`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-7.md), [`defect-7.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-7.mjs) | 3.5 |
| **결함 8.** 신청자를 request body의 `userId`로 정한다. IDOR | [`v2-defect-8`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-defect-8)<br>([`933c4eb`](https://github.com/loquemedalagana/secure-enroll-demo/commit/933c4eb)) | [`v2-fix-8`](https://github.com/loquemedalagana/secure-enroll-demo/tree/v2-fix-8)<br>([`d108c31`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d108c31)) | [진단 보고서](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/docs/diagnosis/defect-8.md), [`defect-8.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2bed67a/.github/scripts/defects/defect-8.mjs) | 3.6 |

괄호 안의 해시는 태그가 가리키는 커밋의 해시다. 로컬에서는 `git rev-parse "v2-defect-1^{commit}"`으로 확인한다. `^{commit}`을 붙이지 않으면 `v2-defect-6`을 제외한 태그 15개에서는 커밋이 아니라 태그 객체의 해시가 출력된다.

| 기록 | 번호나 해시 | 확인할 수 있는 것 | 본문의 절 |
|---|---|---|---|
| 원고의 기준 커밋 | [`2bed67a`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2bed67a) | PR 18을 병합한 커밋이고, 본문의 코드 링크와 행 번호의 기준이다 | 5.6 |
| `2bed67a`의 `ci` 실행 | [52153739394](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739394) | job 6개가 모두 통과했다. 테스트의 건수, 패킷 캡처의 횟수, 감사 게이트의 건수가 job 로그에 있다 | 4.1, 4.5, 5.1, 5.4 |
| `2bed67a`의 `defects` 실행 | [52153739516](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52153739516) | job 8개가 모두 통과했다. 결함마다 재현 스크립트의 판정과 실패한 테스트의 건수가 있다 | 3.2, 4.3, 5.1 |
| PR 18의 `ci` 실행 | [52152076330](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52152076330) | 병합하기 전의 마지막 커밋 `87b19cc`에서 job 6개가 모두 통과했다 | 5.6 |
| PR 18의 `defects` 실행 | [52152076307](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/52152076307) | 병합하기 전의 마지막 커밋 `87b19cc`에서 job 8개가 모두 통과했다 | 5.6 |
| 결함 4를 다룬 PR | [PR 14](https://github.com/loquemedalagana/secure-enroll-demo/pull/14), [PR 16](https://github.com/loquemedalagana/secure-enroll-demo/pull/16) | PR 14는 수정 태그 `v2-fix-4`의 커밋을 병합했고, PR 16은 재현 스크립트와 진단 보고서를 추가했다 | 3.2 |
| kind 클러스터에 올린 앱 | [`a01429e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a01429e) | 네트워크 정책을 검증한 앱은 `a01429e`의 `apps/web`이다 | 1.5 |

CI 실행 네 개는 모두 2026-12-27(UTC)에 시작됐다. 2026-12-29에 조회한 저장소 설정에서 로그의 보관 기간은 90일이다. 보관 기간이 지나 job 로그를 열 수 없으면 A.3의 명령을 로컬에서 실행해 확인한다.

## A.3 로컬 실행과 재현 명령어

**Docker와 Node.js 24가 있으면 아래 표의 명령을 네트워크 정책의 검증만 제외하고 모두 실행할 수 있다.** 네트워크 정책의 검증에는 kind v0.33.0, kubectl, Cilium CLI v0.20.1도 필요하다(`README.md` 166행). 아래의 명령은 커밋 `2bed67a`의 파일과 대조했고, 이 부록을 쓰면서 실행하지는 않았다. 기대하는 결과는 저장소의 문서와 코드, 본문에서 옮겼다.

| 하려는 일 | 실행할 폴더 | 명령 | 기대하는 결과 | 출처(2bed67a) |
|---|---|---|---|---|
| 본문과 같은 코드를 준비한다 | 저장소 루트 | `git checkout 2bed67a` | 작업 폴더의 파일이 `2bed67a`의 파일로 변경된다 | 저장소의 문서에 없는 명령이다 |
| DB를 띄운다 | 저장소 루트 | `docker compose up -d --wait` | PostgreSQL이 `127.0.0.1:5433`에서 연결을 받는다 | `README.md` 75행 |
| API를 설치하고 빌드한다 | `apps/api` | `cp .env.example .env` → `npm ci --ignore-scripts` → `npm run db:generate && npm run build` | `dist/main.js`가 생긴다 | `README.md` 77~79행 |
| DB에 마이그레이션과 seed를 적용한다 | `apps/api` | `npm run db:migrate && npm run db:seed` | seed가 DB의 데이터를 삭제하고 더미 데이터를 넣는다 | `README.md` 80행 |
| API 테스트를 실행한다 | `apps/api` | `npm test` | 175건이 모두 통과한다 | `README.md` 81행 |
| API를 띄운다 | `apps/api` | `npm start` | API가 `http://127.0.0.1:4000`에서 요청을 받는다 | `README.md` 82행 |
| 웹을 설치하고 lint와 빌드를 실행한다 | `apps/web` | `cp .env.example .env.local` → `npm ci` → `npm run lint` → `npm run build` | lint가 오류를 보고하지 않고 `.next` 폴더가 생긴다 | `README.md` 89~92행 |
| 웹 테스트를 실행한다 | `apps/web` | `npm test` | 37건이 모두 통과한다 | `README.md` 93행 |
| DB, API, Next.js 서버를 한 번에 띄운다 | 저장소 루트 | `node .github/scripts/up.mjs` | API는 4000번 포트에서, Next.js 서버는 3000번 포트에서 요청을 받는다 | `up.mjs` 3행 |
| 패킷을 캡처한다 | 저장소 루트 | `node .github/scripts/packet-capture.mjs` | 구간 2와 구간 3의 횟수가 4.5의 기대한 결과와 같고 종료 코드가 0이다 | `README.md` 102행 |
| `apps/web`의 감사 게이트를 실행한다 | 저장소 루트 | `node .github/scripts/audit-gate.mjs .github/audit-exceptions.json apps/web` | 권고 30건, 예외 14건, 종료 코드 0이다(2026-12-29) | `ci.yml` 187행 |
| `apps/api`의 감사 게이트를 실행한다 | 저장소 루트 | `node .github/scripts/audit-gate.mjs .github/audit-exceptions.api.json apps/api` | 권고 0건, 예외 0건, 종료 코드 0이다(2026-12-29) | `ci.yml` 187행 |
| 네트워크 정책을 검증한다 | 저장소 루트 | `./k8s/up.sh` → `node k8s/verify/run.mjs` → `./k8s/down.sh` | 기준선 4건, 매트릭스 10건, Hubble 기록 4건이 기대와 일치한다 | `README.md` 168~170행 |
| DB를 삭제한다 | 저장소 루트 | `docker compose down -v` | DB 컨테이너와 데이터가 삭제된다 | `compose.yaml` 2행 |

웹 테스트를 실행하기 전에 `apps/api`를 빌드하고 DB에 마이그레이션과 seed를 적용해야 한다. 패킷 캡처 스크립트를 실행하기 전에는 `apps/api`와 `apps/web`을 모두 빌드해야 한다. 감사 게이트의 결과는 새 권고가 공개되거나 예외의 만료일(2027-01-31)이 지나면 달라진다. 로그인에는 seed의 더미 계정을 쓰고, 비밀번호는 `student1-pass`처럼 계정 이름 뒤에 `-pass`를 붙인 값이다(`README.md` 97행).

결함은 저장소 루트를 `2bed67a`로 둔 채로, 태그의 코드를 저장소 밖의 폴더에 내려받아 재현한다. 재현 스크립트 `defect-N.mjs`가 결함 태그 `v2-defect-N`의 코드에는 없기 때문이다. `N`에는 결함 번호를 넣는다.

| 순서 | 결함 1, 2, 3, 6, 8 | 결함 4, 5, 7 |
|---|---|---|
| 1. 결함 태그의 코드를 내려받는다 | `git worktree add --detach ../defectN-check v2-defect-N` | 왼쪽과 같다 |
| 2. 서버를 띄운다 | 저장소 루트에서 DB를 띄운다. `../defectN-check/apps/api`에서 위 표의 명령으로 API를 설치하고 빌드한 뒤, 마이그레이션과 seed를 적용하고 `npm start`를 실행한다. 결함 3은 `npm start > /tmp/api.log 2>&1 &`로 서버 로그를 파일에 저장한다 | 저장소 루트에서 `node .github/scripts/up.mjs ../defectN-check`를 실행한다 |
| 3. 재현 스크립트를 저장소 루트에서 실행한다 | `node .github/scripts/defects/defect-N.mjs --expect vulnerable`을 실행한다. 결함 3은 `defect-3.mjs` 뒤에 `/tmp/api.log`를 넣는다 | `node .github/scripts/defects/defect-N.mjs --expect vulnerable`을 실행한다 |
| 4. 결과를 확인한다 | "판정: 취약"이 출력되고 종료 코드가 0이다 | 왼쪽과 같다 |
| 5. 수정 태그의 코드로 다시 확인한다 | 서버를 종료하고 `docker compose down -v`로 DB를 삭제한다. `v2-fix-N`을 `../fixN-check`에 내려받아 2번과 3번을 다시 실행하고, `--expect`에는 `blocked`를 넣는다. "판정: 양호"가 출력된다 | Ctrl+C를 누르면 `up.mjs`가 서버를 종료하고, `up.mjs`가 띄운 DB도 삭제한다. `v2-fix-N`을 내려받은 뒤에 할 일은 왼쪽과 같다 |

태그마다 마이그레이션의 수가 다르므로, 한 태그에서 쓴 DB는 삭제한 뒤에 다음 태그의 코드를 띄운다. 결함을 고친 변경은 `git diff v2-defect-N v2-fix-N -- apps`로 확인한다(`README.md` 40행). `git worktree`로 내려받는 방법은 `docs/diagnosis/defect-5.md` 58~59행에, 결함마다 보내는 요청과 응답은 진단 보고서 2절에 있다.

## A.4 기호와 약어

**위협 S1~S4는 1.3에서, 보안 문제 ①~⑥은 1.2에서 정한 번호이고, 이 문서에서만 쓰는 분류다.**

| 기호 | 이름 | 해당 결함 | 처음 나온 절 | 다루는 절 |
|---|---|---|---|---|
| S1 | 인증받지 않은 요청 | 결함 1, 결함 2, 결함 6 | 1.3 | 2.2, 2.4, 3.3, 3.6, 4.2, 4.3 |
| S2 | 권한이 없는 요청 | 결함 8, v1의 결함 1·2 | 1.3 | 2.2, 2.3, 2.6, 3.6, 4.2 |
| S3 | 피해자의 브라우저를 통한 요청 | 결함 4, 결함 5, 결함 7 | 1.3 | 2.4, 2.5, 3.4~3.6 |
| S4 | 서버 로그를 읽은 사람의 사칭 | 결함 3 | 1.3 | 3.6 |
| ① | 인증·인가가 적용되지 않은 경로 | 결함 1, 결함 2 | 1.2 | 2.2, 3.3, 4.3 |
| ② | 거부할 요청을 보내지 않는 테스트 | 없음 | 1.2 | 4.2 |
| ③ | 클라이언트가 보낸 값을 그대로 쓰는 서버 | 결함 6, 결함 7, 결함 8 | 1.2 | 2.6, 3.5, 3.6 |
| ④ | 브라우저가 자동으로 하는 일 | 결함 4, 결함 5 | 1.2 | 2.4, 3.4, 3.6 |
| ⑤ | 서버 로그에 남는 민감 정보 | 결함 3 | 1.2 | 3.6 |
| ⑥ | 의존성과 CI 설정 | 없음 | 1.2 | 5장 |

약어는 처음 나온 장의 순서로 적었다.

| 약어 | 영문 이름 | 이 문서에서의 뜻 | 이 저장소에서의 상태 | 처음 나온 장 |
|---|---|---|---|---|
| PE | Policy Engine | 판단. 요청을 허용할지 정하는 구성 요소다(NIST SP 800-207) | `can()`으로 구현했다(2.3) | 0장 |
| PEP | Policy Enforcement Point | 시행 지점. 판단의 결과를 요청에 적용하는 구성 요소다(NIST SP 800-207) | 인증 Guard와 인가 Guard로 구현했다(2.2) | 0장 |
| RBAC | Role-Based Access Control | 사용자의 역할로 판단하는 규칙이다 | `can()`의 역할 규칙으로 구현했다(2.3) | 0장 |
| ABAC | Attribute-Based Access Control | 신청자와 담당 강사처럼 대상의 속성으로 판단하는 규칙이다 | `can()`의 속성 규칙으로 구현했다(2.3) | 0장 |
| JWT | JSON Web Token | access token의 형식이다 | API가 HS256으로 서명해 발급하고 검증한다(2.4) | 0장 |
| CVE | Common Vulnerabilities and Exposures | 공개된 취약점에 붙이는 번호다 | 공개된 CVE는 재현하지 않았다(1.6) | 0장 |
| GHSA | GitHub Security Advisory | GitHub이 공개한 권고의 ID다 | 감사 게이트의 예외를 적는 단위로 쓴다(5.4) | 0장 |
| OWASP | Open Worldwide Application Security Project | Top 10 2025를 발표한 단체다 | 결함을 분류하는 기준으로 썼다(3.1) | 1장 |
| CWE | Common Weakness Enumeration | 결함의 유형에 붙이는 번호다 | 결함을 분류하는 기준으로 썼다(3.1) | 1장 |
| CSRF | Cross-Site Request Forgery | 공격자가 만든 사이트에서 피해자의 브라우저로 요청을 보내게 하는 공격이다 | 결함 5로 재현하고 조치했다(3.4) | 1장 |
| TLS | Transport Layer Security | 구간을 암호화하는 프로토콜이다 | 적용하지 않았다. 설계 제안이다(4.7) | 1장 |
| DTO | Data Transfer Object | request body에 허용할 필드를 선언한 클래스다 | 전역 `ValidationPipe`와 함께 쓴다(2.6) | 2장 |
| IDOR | Insecure Direct Object Reference | 클라이언트가 보낸 식별자를 인가 없이 써서 생기는 취약점이다 | 결함 8로 재현하고 조치했다(3.6) | 2장 |
| XSS | Cross-Site Scripting | 공격자가 삽입한 스크립트가 피해자의 브라우저에서 실행되는 취약점이다 | 저장형 XSS를 결함 7로 재현하고 조치했다(3.5) | 3장 |
| CSP | Content Security Policy | 브라우저가 실행할 스크립트를 제한하는 응답 헤더의 정책이다 | 적용하지 않았다. 설계 제안이다(4.7) | 4장 |
| mTLS | mutual TLS | 양쪽이 서로의 인증서를 확인하는 TLS다 | 적용하지 않았다. 설계 제안이다(4.7) | 4장 |
| SAST | Static Application Security Testing | 코드를 실행하지 않고 보안 결함을 찾는 정적 분석이다 | 도구를 넣지 않았다. `apps/web`에 lint 규칙 세 개만 있다(5.5) | 5장 |
| OIDC | OpenID Connect | job마다 클라우드의 자격 증명을 짧은 수명으로 발급받는 데 쓰는 인증 프로토콜이다 | 적용하지 않았다. 설계 제안이다(5.8) | 5장 |
| SBOM | Software Bill of Materials | 이미지에 포함된 패키지의 목록이다 | 만들지 않았다. 설계 제안이다(5.8) | 5장 |
