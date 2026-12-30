# v2의 의도된 결함

> v2에서 다루는 의도된 결함 8개의 목록과 재현·검증 절차를 정리한 문서입니다.

## 1. 범위

- v1에서 다룬 인가 결함(역할 확인 누락, 조회 시 소유자 확인 누락)은 반복하지 않고, API 분리 과정에서 새로 추가한 코드의 결함을 다룹니다.
  - 인증 계층: Guard 적용 범위, 요청 로그, 쿠키 보안 속성, HTTP 메서드 (결함 1~5)
  - 입력 처리: SQL 인젝션, 저장형 XSS, request body의 `userId` 신뢰 (결함 6~8)
- 역할·소유자 확인은 v1 `fixed` 브랜치의 정책 함수(`can()`) 방식을 API로 옮겨 테스트로 검증합니다.
- 결함 코드는 PR 브랜치의 커밋과 태그(`v2-defect-N`)로만 남기며, `main`에는 항상 수정된 상태만 유지합니다.
- 공개된 CVE 익스플로잇이나 취약한 의존성 버전 대신 이 데모 코드에 직접 결함을 넣었습니다. 모든 계정·토큰·전화번호는 더미 값입니다.

## 2. 결함 관리 절차

v2에서는 결함마다 같은 브랜치 안에서 아래 4단계로 진행하고, 결함 커밋(`v2-defect-N`)과 수정 커밋(`v2-fix-N`)에 태그를 붙입니다.

| 순서 | 작업 | 테스트 결과 | 태그 |
|---|---|---|---|
| 1 | 구현: 의도된 결함이 있는 상태로 기능 구현 | 기존 테스트 통과 (선행 테스트가 잡으면 실패) | `v2-defect-N` |
| 2 | 확인: 결함 태그의 앱을 로컬에서 띄워 재현하고 진단 보고서 작성 (결함 4·5·7은 Next.js 서버도 기동) | — | |
| 3 | 테스트: 결함을 잡는 테스트를 추가해 초안 PR 푸시 | 새 테스트 실패 (로컬·CI) | |
| 4 | 수정: 결함 수정 후 푸시 및 PR 병합 | 전체 통과 (로컬·CI) | `v2-fix-N` |

```mermaid
flowchart LR
  a["1 구현<br/>결함이 있는 기능"] --> b["2 확인<br/>재현, 진단 보고서"] --> c["3 테스트<br/>로컬·CI 실패"] --> d["4 수정<br/>로컬·CI 통과"] --> e(["PR 병합<br/>main은 수정된 상태"])
  a -.- t1[["태그 v2-defect-N"]]
  d -.- t2[["태그 v2-fix-N"]]

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef check fill:#FAEEDA,stroke:#854F0B,color:#412402
  class a,c,t1 danger
  class b check
  class d,e,t2 safe
```

*(예외: 결함 4는 [PR 14](https://github.com/loquemedalagana/secure-enroll-demo/pull/14)에서 수정 태그 `v2-fix-4`를 먼저 병합한 뒤, [PR 16](https://github.com/loquemedalagana/secure-enroll-demo/pull/16)에서 재현 스크립트와 진단 보고서를 추가했습니다.)*

결함마다 저장소에 남는 산출물:
- 진단 보고서: `docs/diagnosis/defect-N.md`
- 재현 스크립트(`취약`/`양호` 판정): `.github/scripts/defects/defect-N.mjs`
- 회귀 테스트: `apps/api/test/` 또는 `apps/web/tests/`
- CI 자동 재현 job: `.github/workflows/defects.yml` (`defect N`)

```bash
git diff v2-defect-N v2-fix-N -- apps   # 수정 내역 확인
git checkout v2-defect-N                # 결함 상태 재현
```

### CI 자동 재현 (`defects.yml`)

`defects.yml`은 결함 1~8마다 독립된 job을 실행해 `v2-defect-N`에서 `취약`·회귀 테스트 실패를, `v2-fix-N`에서 `양호`·회귀 테스트 전체 통과를 확인합니다. 결함 4·5·7은 Next.js 서버 결함이므로 웹 서버도 함께 띄우고 `apps/web/tests`를 실행합니다. 앱 코드는 각 태그의 것을, 재현 스크립트는 현재 커밋의 것을 사용하며, Summary와 로그에는 민감 값(전화번호·토큰·비밀번호)을 출력하지 않습니다.

## 3. 결함 목록

분류는 OWASP Top 10 2025와 CWE 기준입니다.

### 위험도 기준

위험도는 전제 조건과 피해 범위를 함께 보고 정했습니다. CVSS 점수는 매기지 않았습니다.

| | 피해 있음 | 피해 없음 |
|---|---|---|
| **전제 조건 없음** | 높음 | 낮음 |
| **전제 조건 있음** | 중간 | 낮음 |

- 전제 조건 없음: 비인증 요청이나 일반 계정의 요청만으로 악용할 수 있습니다.
- 전제 조건 있음: 피해자의 행동이나 별도의 침해·접근이 먼저 있어야 악용할 수 있습니다.
- 피해: 자격 증명·개인정보 유출, 상위 권한 세션 침해, 다른 사용자 데이터의 상태 변조·가용성 침해.

결함 8개 가운데 낮음에 해당하는 결함은 없습니다. 결함별 위험도와 상향 요인·하향 요인은 진단 보고서 1절에 적었습니다.

### 조치 우선순위

결함 8개는 기능을 구현한 브랜치에서 하나씩 넣고 수정했으므로, 수정한 순서는 구현한 순서(1, 2, 3, 6, 8, 4, 5, 7)입니다. 여러 결함이 함께 발견됐다면 아래 순서로 비교해 먼저 수정할 결함을 정합니다.

| 순서 | 비교하는 것 | 앞서는 쪽 |
|---|---|---|
| ① | 위험도 | 높음 → 중간 → 낮음 |
| ② | 악용에 필요한 조건 | 비인증 → 일반 계정 → 피해자의 행동 → 별도 침해·접근 |
| ③ | 피해 범위 | 자격 증명 유출 → 개인정보 대량 유출 → 상위 권한 세션 침해 → 상태 변조·가용성 |

②에서 조건이 둘 이상 필요한 결함은 뒤쪽 조건으로 봅니다. 결함 8개에 적용한 결과는 다음과 같습니다.

| 우선순위 | 결함 | ① | ② | ③ |
|---|---|---|---|---|
| 1 | 6 | 높음 | 비인증 | 자격 증명 유출 |
| 2 | 1, 2 | 높음 | 비인증 | 개인정보 대량 유출 |
| 3 | 8 | 높음 | 일반 계정 | 상태 변조·가용성 |
| 4 | 7 | 중간 | 피해자의 행동 | 상위 권한 세션 침해 |
| 5 | 5 | 중간 | 피해자의 행동 | 상태 변조·가용성 |
| 6 | 3, 4 | 중간 | 별도 침해·접근 | 자격 증명 유출 |

### 결함 1. 컨트롤러에 `@UseGuards` 누락 (인증 누락)
- **분류**: A07 Authentication Failures / CWE-306
- **원인**: 전역 Guard 대신 컨트롤러별 `@UseGuards`를 쓰면서 `AdminController`에 누락. 핸들러에 `@Authorize('admin:read')`가 있어도 Guard가 실행되지 않아 `GET /admin/enrollments`가 인증·인가 없이 응답함.
- **위험**: 비로그인 상태로 전체 신청자의 전화번호 노출. 관리자 계정으로만 테스트하면 발견되지 않음.
- **수정**: 인증·인가 Guard를 `APP_GUARD`로 전역 등록하고 공개 경로에만 `@Public` 적용 (`v2/05-authorization`).
- **검증**: 비로그인 401, 학생 403, `@Public` 외 모든 경로 비로그인 401 확인.

### 결함 2. 경로 접두사(`startsWith`) 기반 공개 조건 (인증 누락)
- **분류**: A07 Authentication Failures / CWE-306
- **원인**: `GET /courses`를 공개하려고 `/courses`로 시작하는 경로를 모두 공개 처리해 `GET /courses/:id/enrollments`도 인증을 건너뜀.
- **위험**: 수강생 전원의 전화번호 노출. 향후 `/courses` 하위 경로가 추가될 때마다 동일 결함 재발.
- **수정**: 경로 문자열 비교를 제거하고 핸들러의 `@Public` 메타데이터로만 공개 여부 판단 ([결함 2 보고서](diagnosis/defect-2.md) 4.1절, `v2/05-authorization`).
- **검증**: 비로그인 `GET /courses` → 200, `GET /courses/c1/enrollments` → 401.

### 결함 3. 헤더와 request body를 서버 로그에 기록 (민감 정보 노출)
- **분류**: A09 Security Logging and Alerting Failures / CWE-532
- **원인**: 디버깅용 `console.log('auth header', header)`([`auth.guard.ts` 22행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.guard.ts#L22))와 `console.log('login', body)`([`auth.controller.ts` 18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.controller.ts#L18))가 남아 비밀번호와 토큰이 서버 로그에 기록됨.
- **위험**: 서버 로그 접근 권한만으로 타인 계정 사칭 및 로그인 가능.
- **수정**: 두 `console.log`를 제거하고 구조화된 요청 로그([`request-log.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/common/request-log.ts))에서 허용 필드(요청 id, 사용자 id, 메서드, 경로, 인가 결과, 상태 코드, 처리 시간)만 기록 (`v2/06-logging`).
- **검증**: 로그인 및 `GET /auth/me` 실행 후 서버 로그에 비밀번호·access token 문자열이 없음을 확인.

### 결함 4. `session` 쿠키에 `httpOnly` 누락 (스크립트의 토큰 접근 허용)
- **분류**: A02 Security Misconfiguration / CWE-1004
- **원인**: Next.js 서버가 로그인 응답의 `session` 쿠키에 `httpOnly: true`를 설정하지 않아 `document.cookie`로 access token 읽기 가능.
- **위험**: XSS 발생 시 공격자 스크립트가 access token을 탈취해 계정 사칭 가능.
- **수정**: `httpOnly: true` 추가(커밋 [`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f), `v2-fix-4`), oxlint로 `localStorage`·`sessionStorage`·`document.cookie` 사용 차단([`.oxlintrc.json`](https://github.com/loquemedalagana/secure-enroll-demo/blob/34781a3/apps/web/.oxlintrc.json), `v2/08-web-to-api`).
- **검증**: [`login.test.mjs` 41행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-4/apps/web/tests/login.test.mjs#L41)에서 `Set-Cookie`의 `HttpOnly` 속성 확인 + CI oxlint.

### 결함 5. 신청 취소를 `GET` 요청으로 처리 (CSRF)
- **분류**: A01 Broken Access Control / CWE-352
- **원인**: 신청 취소를 `GET /api/enrollments/:id/cancel`로 구현. `SameSite=Lax` 쿠키는 외부 사이트의 최상위 GET 이동에도 포함됨.
- **위험**: 로그인한 사용자가 외부 사이트 링크를 클릭하는 것만으로 본인 신청이 취소됨.
- **수정**: `GET` 취소 경로 제거 후 `DELETE /api/enrollments/:id`로 변경, `rejectByOrigin` 적용(커밋 [`b0e180e`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b0e180e), `v2-fix-5`), 후속 커밋 [`b7c8e15`](https://github.com/loquemedalagana/secure-enroll-demo/commit/b7c8e15)에서 CSRF token 검증(`rejectByCsrfToken`) 추가 ([결함 5 보고서](diagnosis/defect-5.md) 4.1절, `v2/09-web-enroll`).
- **검증**: [`cancel.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-5/apps/web/tests/cancel.test.mjs)에서 `GET` 취소 404/405, 정상 `DELETE` 204, 외부 `Origin` `DELETE` 403 확인. (API는 쿠키가 아닌 `Authorization` 헤더를 쓰므로 이 결함은 웹 계층에서 다룸)

### 결함 6. 검색어를 SQL 문자열에 직접 결합 (SQL 인젝션)
- **분류**: A05 Injection / CWE-89
- **원인**: 공개 경로인 강의 검색(`GET /courses?q=`)에서 검색어를 SQL 문자열에 직접 이어 붙여 실행.
- **위험**: 인증 없이 `UNION SELECT` 등으로 사용자 비밀번호 해시와 신청자 전화번호 조회 가능.
- **수정**: prepared statement로 전환해 검색어를 플레이스홀더 값으로 전달 (`v2/07-enroll-create`).
- **검증**: tautology·`UNION SELECT` 페이로드 전송 시 제목에 해당 문자열이 포함된 강의만 반환되는지 확인.

### 결함 7. 신청 메모를 HTML sanitization 없이 출력 (저장형 XSS)
- **분류**: A05 Injection / CWE-79
- **원인**: 수강생 명단 화면에서 학생이 입력한 메모를 정제 없이 HTML로 렌더링.
- **위험**: 메모에 삽입된 스크립트가 명단을 조회하는 강사·관리자 브라우저에서 실행됨.
- **수정**: `sanitize-html`(2.18.2) 허용 목록(`b`, `i`, `u`, `div`, `br`, 속성 없음)으로 정제 후 출력(커밋 [`a1c67ba`](https://github.com/loquemedalagana/secure-enroll-demo/commit/a1c67ba), `v2-fix-7`, [`page.tsx` 11행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/app/courses/%5Bid%5D/enrollments/page.tsx#L11)), oxlint `react/no-danger` 규칙 추가(커밋 [`388cb13`](https://github.com/loquemedalagana/secure-enroll-demo/commit/388cb13), 정제된 39행만 주석으로 예외 허용). 서식 유지 요구 때문에 단순 출력 인코딩은 채택하지 않음([결함 7 보고서](diagnosis/defect-7.md) 4.1절, `v2/09-web-enroll`).
- **검증**: [`roster.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-7/apps/web/tests/roster.test.mjs)에서 `<b>질문</b>`은 유지되고 `onerror`·`<script>`·`javascript:`는 제거됨을 확인.

### 결함 8. 신청자 `userId`를 request body에서 신뢰 (IDOR)
- **분류**: A01 Broken Access Control / CWE-639
- **원인**: `POST /enrollments`가 토큰 사용자가 아닌 request body의 `userId` 필드로 신청자를 결정.
- **위험**: 로그인한 학생이 `userId`만 바꿔 타인 명의로 신청하거나 강의 정원을 소진시킬 수 있음.
- **수정**: 신청자를 토큰(`req.user`)에서만 읽도록 변경하고, DTO에서 `userId` 제거 + 미선언 필드 400 거부 (`v2/07b-enroll-create`).
- **검증**: `u1` 토큰으로 `userId: "u2"` 전송 시 400 응답 및 `u2` 신청 미생성 확인.

## 4. 진행표

| # | 결함 (원인) | 취약점 (결과) | 브랜치 | 결함 태그 | 수정 태그 | 상태 |
|---|---|---|---|---|---|---|
| 1 | 컨트롤러에 `@UseGuards` 누락 | 인증 누락 (전체 신청 목록) | `v2/05-authorization` | `v2-defect-1` | `v2-fix-1` | 수정 완료 · [보고서](diagnosis/defect-1.md) |
| 2 | 경로 접두사 공개 조건 | 인증 누락 (수강생 명단) | `v2/05-authorization` | `v2-defect-2` | `v2-fix-2` | 수정 완료 · [보고서](diagnosis/defect-2.md) |
| 3 | 헤더·body 서버 로그 기록 | 비밀번호·토큰 로그 노출 | `v2/06-logging` | `v2-defect-3` | `v2-fix-3` | 수정 완료 · [보고서](diagnosis/defect-3.md) |
| 4 | `session` 쿠키 `httpOnly` 누락 | `document.cookie` 토큰 노출 | `v2/08-web-to-api` | `v2-defect-4` | `v2-fix-4` | 수정 완료 · [보고서](diagnosis/defect-4.md) |
| 5 | `GET` 신청 취소 | CSRF | `v2/09-web-enroll` | `v2-defect-5` | `v2-fix-5` | 수정 완료 · [보고서](diagnosis/defect-5.md) |
| 6 | SQL 문자열 검색어 결합 | SQL 인젝션 | `v2/07-enroll-create` | `v2-defect-6` | `v2-fix-6` | 수정 완료 · [보고서](diagnosis/defect-6.md) |
| 7 | 메모 미정제 HTML 출력 | 저장형 XSS | `v2/09-web-enroll` | `v2-defect-7` | `v2-fix-7` | 수정 완료 · [보고서](diagnosis/defect-7.md) |
| 8 | request body `userId` 신뢰 | IDOR | `v2/07b-enroll-create` | `v2-defect-8` | `v2-fix-8` | 수정 완료 · [보고서](diagnosis/defect-8.md) |

## 5. 한계

- 결함 8개는 대표 유형이며 전체 목록이 아닙니다(세션 고정, 로그인 시도 횟수 제한 미구현).
- 로그아웃 시 refresh token은 폐기하지만 access token은 만료(15분) 전까지 유효합니다([`token.ts` 28행](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/api/src/auth/token.ts#L28)). refresh token 만료 이후에도 남은 access token으로 `GET /auth/me`·`GET /enrollments`는 200을 반환하며, 만료된 refresh token에 묶인 CSRF token은 `POST /auth/verify-csrf`에서 403으로 거부됩니다([`auth.service.ts` 128행](https://github.com/loquemedalagana/secure-enroll-demo/blob/bc31980/apps/api/src/auth/auth.service.ts#L128)).
- 결함 4(`HttpOnly` 누락)와 결함 7(XSS)의 연쇄 탈취는 단일 태그에 두 결함이 동시에 들어 있지 않아 함께 재현하지 않았습니다(`v2-defect-7`에는 결함 4 수정 커밋 [`829407f`](https://github.com/loquemedalagana/secure-enroll-demo/commit/829407f)이 이미 포함됨).
- CI는 브라우저를 실행하지 않으므로 `document.cookie` 접근 여부는 로컬 브라우저 콘솔에서 별도 확인했습니다.
- v2는 로컬·CI 전용이며 HTTPS를 쓰지 않습니다. `COOKIE_SECURE=false`로 기동하므로 로컬·CI 쿠키에는 `Secure` 속성이 붙지 않습니다([`session.ts` 31·39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/apps/web/lib/session.ts#L31)).
- 구간 2(Next.js–API)는 평문 통신이므로 비밀번호·access token·refresh token이 패킷에 노출되며, CI `packet-capture` job은 이 노출 현황과 구간 3(API–DB)의 해시 저장(refresh token 평문 0회, SHA-256 해시 1회 이상)을 검증합니다([`packet-capture.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/blob/2769f84/.github/scripts/packet-capture.mjs)). 브라우저–Next.js 구간 패킷은 캡처하지 않았습니다.
