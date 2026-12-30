# 결함 3 진단 보고서: 서버 로그의 비밀번호·토큰 노출 (헤더·request body 기록)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-3` 로컬 API (`http://127.0.0.1:4000`) 및 서버 로그 |
| 경로 | `POST /auth/login` 및 인증이 필요한 모든 경로 |
| 분류 | OWASP Top 10 2025 A09 Security Logging and Alerting Failures / CWE-532 (로그 파일에 민감 정보 기록) |
| 위험도 | 중간 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | 자격 증명 보호. PEP·PE는 정상 동작하지만 인증 Guard와 로그인 핸들러가 자격 증명을 표준 출력에 기록함 |
| 상태 | 조치 완료 (`v2-fix-3`) |

## 1. 요약

디버깅용 `console.log` 두 줄이 남아 로그인 요청의 request body(비밀번호 원문)와 인증 요청의 `Authorization` 헤더(토큰)가 서버 로그에 그대로 기록됩니다. HTTP 응답은 정상이라 클라이언트 측에서는 노출 사실을 알 수 없습니다.

| 구분 | 하향 요인 | 상향 요인 |
|---|---|---|
| 공통 | 서버 로그 접근 권한이 있어야 악용 가능 | 로그 열람자는 앱 접근통제를 우회해 해당 계정(관리자 포함)을 사칭 가능. 로그는 요청 종료 후에도 잔존 |
| 인증 Guard (토큰) | 토큰은 1시간 후 만료 | `@Public` 외 모든 요청마다 기록되며 조기 폐기 불가. 검증 전 기록하므로 잘못된 토큰도 남음 |
| 로그인 핸들러 (비밀번호) | 로그인 요청에서만 기록 | 해시가 아닌 원문 기록, 만료 없음. 검증 전 기록하므로 오타 비밀번호도 남음 |

서버 로그 접근이 전제되므로 위험도를 중간으로 두었습니다(로그를 여러 사람이 공유하는 환경이라면 높음).

## 2. 재현 절차

```bash
git checkout v2-defect-3
docker compose up -d --wait
cd apps/api
cp .env.example .env
npm ci --ignore-scripts
npm run db:generate && npm run build
npm run db:migrate && npm run db:seed
npm start > /tmp/api.log 2>&1 &
```

로그인 및 본인 정보 조회 요청:

```bash
curl -s -X POST -H 'content-type: application/json' \
  -d '{"username":"student1","password":"student1-pass"}' \
  http://127.0.0.1:4000/auth/login

curl -s -H 'authorization: Bearer <발급된 토큰>' http://127.0.0.1:4000/auth/me
```

서버 로그(`/tmp/api.log`, 민감 값 마스킹):

```text
login LoginDto { username: 'student1', password: '<비밀번호>' }
POST /auth/login 200 89ms
auth header Bearer <토큰>
GET /auth/me 200 2ms
```

재현 스크립트(`main` 기준):

```bash
node .github/scripts/defects/defect-3.mjs /tmp/api.log
```

```text
결함 3: 서버 로그의 비밀번호와 토큰
대상: http://127.0.0.1:4000
- POST /auth/login (student1)
    → 상태 200
- GET /auth/me (받은 토큰)
    → 상태 200
- 서버 로그에 추가된 줄: 4줄
    → 비밀번호 있음 (1줄) · 토큰 있음 (1줄)
판정: 취약
```

## 3. 원인

```mermaid
flowchart LR
  req1(["POST /auth/login<br/>body에 비밀번호"])
  req2(["GET /auth/me<br/>헤더에 토큰"])

  subgraph api["API"]
    g["인증 Guard<br/>Authorization 헤더 로그"]
    h1["로그인 핸들러<br/>request body 로그"]
    h2["본인 정보 핸들러"]
    m["요청 로그<br/>메서드·경로·상태·소요시간"]
  end

  log[("서버 로그")]

  req1 --> h1
  req2 --> g --> h2
  h1 -- "비밀번호" --> log
  g -- "토큰" --> log
  m -- "POST /auth/login 200 89ms" --> log
  h1 --> ok1(["200 · 토큰 발급"])
  h2 --> ok2(["200 · id와 역할"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  class h2,m,ok1,ok2 safe
  class g,h1 danger
  style api fill:none,stroke:#57606a
  linkStyle 3,4 stroke:#A32D2D,stroke-width:2px
```

### 3.1 원인 코드

| 위치 | 실행 시점 | 기록 내용 | 노출 값 |
|---|---|---|---|
| [`auth/auth.guard.ts` 22행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.guard.ts#L22) | `@Public` 외 모든 요청 (`authenticate()` 직전) | `console.log('auth header', header)` | **토큰** (유효·무효 모두) |
| [`auth/auth.controller.ts` 18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/auth/auth.controller.ts#L18) | `POST /auth/login` (`login()` 직전) | `console.log('login', body)` | **비밀번호 원문** |
| [`common/request-log.ts` 6~8행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-3/apps/api/src/common/request-log.ts#L6-L8) | 모든 요청 종료 시 | 메서드, `originalUrl`, 상태 코드, 처리 시간 | 없음 (단, 쿼리 문자열 포함) |

### 3.2 기존 테스트 탐지 및 회귀 테스트

- **기존 테스트 탐지**: `apps/api/test/auth.test.mjs`의 로그인 로그 검증 테스트가 비밀번호 노출을 잡아 `v2-defect-3`에서 실패했습니다(86건 중 1건 실패). 단, 해당 테스트는 발급 토큰으로 후속 요청을 보내지 않아 인증 Guard의 헤더 로그 노출은 잡지 못했습니다.
- **추가 회귀 테스트**: 커밋 [`223a7e4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/223a7e4)에서 유효·무효 토큰으로 `GET /auth/me`를 호출한 뒤 서버 로그를 검사하는 테스트 1건을 추가해 총 2건이 실패하도록 보강했습니다(실패 메시지에도 토큰 값이 남지 않도록 고정 문자열 지정).

## 4. 조치

### 4.1 조치 방안 비교 및 실험

| 기준 | 방안 1: `console.log` 2줄 삭제 | 방안 2: 삭제 + 구조화 로그(`RequestLogLine`, 채택) | 방안 3: 방안 2 + `no-console` lint |
|---|---|---|---|
| 변경 범위 | 2줄 | 파일 3개 | 방안 2 + lint 의존성·CI job |
| 허용 필드 관리 | 없음 (호출부마다 임의 출력) | `common/request-log.ts`의 `RequestLogLine` 타입 | 방안 2와 동일 |
| 쿼리 문자열 | `originalUrl`에 포함되어 로그에 남음 | `?` 이후 제거해 미기록 | 미기록 |
| 사용자 식별 | 불가 | `uid` 기록 | `uid` 기록 |

`v2-defect-3`에 방안 1과 방안 2를 적용해 `GET /courses?q=probe-query-value`를 보낸 결과:

```text
방안 1   GET /courses?q=probe-query-value 200 8ms
방안 2   {"time":"...","id":"...","method":"GET","path":"/courses","status":200,"ms":9}
```

- **채택 이유**: `console.log` 2줄만 지워도 당장 결함은 사라지지만, 허용 필드를 타입으로 고정해 새 필드 추가가 코드 리뷰 diff에 드러나도록 하고 쿼리 문자열 노출까지 차단하기 위해 방안 2를 택했습니다.
- **방안 3 미채택 이유**: API lint 도입은 별도 결정 사항([`decisions.md`](../decisions.md) 5번)이며, `no-console`만으로는 `process.stdout.write` 같은 우회를 막지 못하므로 로그 검사 테스트 2건이 본질적 방어선입니다.
- **트레이드오프**: `uid`(내부 id)와 쿼리 문자열을 뺀 `path`(`/enrollments/e1` 등)는 추적용으로 남기며, 이름·전화번호는 기록하지 않습니다.

### 4.2 적용 내역

| 커밋 | 변경 내용 |
|---|---|
| [`982b048`](https://github.com/loquemedalagana/secure-enroll-demo/commit/982b048) | `auth.guard.ts`, `auth.controller.ts`의 `console.log` 2줄 삭제 (취약점 해소) |
| [`2371126`](https://github.com/loquemedalagana/secure-enroll-demo/commit/2371126) (`v2-fix-3`) | [`common/request-log.ts` 7~15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-3/apps/api/src/common/request-log.ts#L7-L15): `RequestLogLine` JSON 한 줄 로그로 전환, `res.on('finish')`에서 `status`·`ms`·`uid` 기록 |

```json
{"time":"2026-11-26T09:52:57.261Z","id":"8f9e2e0e-a94e-494c-a56d-4030604bae33","method":"GET","path":"/auth/me","status":200,"ms":2,"uid":"u1"}
```

### 4.3 후속 보강 (A09 / CWE-778 대응)

수정 태그 이후 커밋 [`bcf5f19`](https://github.com/loquemedalagana/secure-enroll-demo/commit/bcf5f19)에서 보안 이벤트 기록(CWE-778)을 위해 인가 판단 결과(`action`, `allowed`)와 응답 헤더 `X-Request-Id`를 추가하고, `apps/api/test/request-log.test.mjs`로 허용 외 필드 유입을 검증합니다.

```json
{"time":"...","id":"...","method":"GET","path":"/courses/c1/enrollments","status":403,"ms":4,"uid":"u1","action":"roster:read","allowed":false}
```

## 5. 조치 뒤 재확인

```bash
node .github/scripts/defects/defect-3.mjs /tmp/api.log --expect blocked
```

```text
결함 3: 서버 로그의 비밀번호와 토큰
- POST /auth/login (student1)
    → 상태 200
- GET /auth/me (받은 토큰)
    → 상태 200
- 서버 로그에 추가된 줄: 2줄
    → 비밀번호 없음 · 토큰 없음
판정: 차단
```

| 확인 항목 | 결함 상태 (`v2-defect-3`) | 조치 후 (`v2-fix-3`) |
|---|---|---|
| 로그 내 비밀번호 / 토큰 | 있음 / 있음 | 없음 / 없음 |
| 로그 내 쿼리 문자열 (`probe-query-value`) | 있음 | 없음 |
| 요청 사용자 식별 (`uid`) | 불가 | 가능 |
| API 테스트 | 87건 중 2건 실패 | 87건 전체 통과 |

### CI 실행 기록

| 시점 | 커밋 | `api` job | 실행 |
|---|---|---|---|
| 결함 코드 푸시 | `78e3752` | 실패 (86건 중 1건) | [45789306932](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45789306932) |
| 회귀 테스트 추가 | `223a7e4` | 실패 (87건 중 2건) | [45791174560](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45791174560) |
| 수정 적용 | `2502f20` | 통과 (87건) | [45796468140](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45796468140) |
