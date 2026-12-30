# 결함 6 진단 보고서: 강의 검색 SQL 인젝션 (검색어를 SQL 문자열에 직접 결합)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-6` 로컬 API (`http://127.0.0.1:4000`) |
| 경로 | `GET /courses?q=` (공개 경로) |
| 분류 | OWASP Top 10 2025 A05 Injection / CWE-89 (SQL Injection) |
| 위험도 | 높음 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | 객체(`courses` 테이블). Guard(PEP)는 정상 동작하지만, 검색어가 SQL 문자열에 결합되어 `users`·`enrollments` 등 다른 테이블까지 조회됨 |
| 상태 | 조치 완료 (`v2-fix-6`) |

## 1. 요약

강의 검색(`GET /courses?q=`)이 사용자 검색어를 SQL 문자열에 그대로 이어 붙여 실행합니다. 작은따옴표(`'`)를 포함한 검색어를 보내면 DB가 뒤따르는 구문을 값이 아니라 SQL 명령으로 해석합니다. 공개 경로이므로 인증 없이 요청 한 번만으로 `users` 테이블의 계정명·비밀번호 해시와 `enrollments` 테이블의 전화번호를 통째로 읽을 수 있습니다.

| 구분 | 근거 |
|---|---|
| 상향 요인 | 공개 경로여서 인증 토큰 없이 악용 가능 |
| 상향 요인 | 요청 1회로 임의 테이블 전체 행 조회 가능(계정 5건의 비밀번호 해시, 신청 3건의 전화번호 유출 확인) |
| 상향 요인 | 응답 상태 코드(200)와 필드(`id`, `title`)가 정상 강의 목록과 동일해 외형만으로 탐지하기 어려움 |
| 상향 요인 | API의 DB 접속 계정이 `courses` 외 모든 테이블 조회 권한을 보유 |
| 하향 요인 | 비밀번호는 평문이 아닌 scrypt 해시로 저장되어 별도 크래킹 필요 |
| 하향 요인 | 데이터 변경·삭제 가능 여부는 미확인(기밀성 침해만 검증) |

## 2. 재현 절차

```bash
git checkout v2-defect-6
docker compose up -d --wait
cd apps/api
cp .env.example .env
npm ci --ignore-scripts
npm run db:generate && npm run build
npm run db:migrate && npm run db:seed
npm start
```

### curl 확인

1. 정상 검색어(`보안`) → `[{"id":"c1","title":"웹 보안 입문"}]`:

```bash
curl -s -G --data-urlencode "q=보안" http://127.0.0.1:4000/courses
```

2. 작은따옴표(`'`) → `500` (`{"error":"internal_error"}`, 문자열 리터럴 구문 오류. 정상이라면 200과 `[]`):

```bash
curl -s -G --data-urlencode "q='" http://127.0.0.1:4000/courses
```

3. 항진 조건(tautology) → 제목에 "암호학"이 없는데도 전체 강의 2건 반환:

```bash
curl -s -G --data-urlencode "q=암호학' OR '%'='" http://127.0.0.1:4000/courses
```

4. `UNION SELECT` → 인증 없이 `users` 테이블 5건 반환(`id`에 계정명, `title`에 비밀번호 해시. 해시는 마스킹):

```bash
curl -s -G --data-urlencode "q=암호학' UNION SELECT username, \"passwordHash\" FROM users --" http://127.0.0.1:4000/courses
```

```json
[
  {"id":"student2","title":"scrypt$<가림>"},
  {"id":"admin1","title":"scrypt$<가림>"},
  {"id":"instructor1","title":"scrypt$<가림>"},
  {"id":"student1","title":"scrypt$<가림>"},
  {"id":"instructor2","title":"scrypt$<가림>"}
]
```

같은 방식으로 `UNION SELECT id, phone FROM enrollments --`를 보내면 신청 3건의 id와 전화번호가 반환됩니다.

### 재현 스크립트

```bash
node .github/scripts/defects/defect-6.mjs
```

```
결함 6: 강의 검색(GET /courses?q=)의 검색어 처리
대상: http://127.0.0.1:4000
- 검색어: 암호학 (토큰 없음, 0건이어야 함)
    → 상태 200 · 0건
- 검색어: 작은따옴표 하나 (')
    → 상태 500 · 0건
- 검색어: 암호학' OR '%'='
    → 상태 200 · 2건 · 강의 2건
- 검색어: 암호학' UNION SELECT … FROM users
    → 상태 200 · 5건 · 사용자 테이블에서 온 행 5건(계정 이름과 비밀번호 해시)
- 검색어: 암호학' UNION SELECT … FROM enrollments
    → 상태 200 · 3건 · 신청 테이블에서 온 행 3건(신청 id와 전화번호)
판정: 취약
```

강의 2건(`웹 보안 입문`, `시큐어 코딩 실습`)에 포함되지 않는 검색어들이므로 정상이라면 5건 모두 `200`·`0건`이어야 합니다. 스크립트는 실제 응답 값 대신 상태 코드와 행 수만 출력합니다.

## 3. 원인

API가 쿼리와 검색어를 하나의 SQL 문자열로 합쳐 전달하므로 DB가 명령과 데이터를 구분하지 못합니다.

```mermaid
flowchart LR
  req(["GET /courses<br/>?q=검색어<br/>토큰 없음"])

  subgraph api["API"]
    g["인증·인가 Guard<br/>공개 경로 통과"]
    s["강의 검색<br/>검색어를 SQL 문자열에 결합"]
  end

  subgraph db["PostgreSQL"]
    c[("courses<br/>제목")]
    u[("users<br/>비밀번호 해시")]
    e[("enrollments<br/>전화번호")]
  end

  req --> g --> s
  s -- "제목 검색" --> c
  s -- "UNION SELECT" --> u
  s -- "UNION SELECT" --> e
  s --> res(["200 · 강의 목록과<br/>같은 형식의 응답"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  class g,c safe
  class s,u,e danger
  style api fill:none,stroke:#57606a
  style db fill:none,stroke:#57606a
  linkStyle 3,4 stroke:#A32D2D,stroke-width:2px
```

### 3.1 원인 코드

- [`apps/api/src/courses/courses.service.ts` 17~21행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.service.ts#L17-L21): `search()`가 템플릿 문자열 `'%${q}%'`를 `$queryRawUnsafe`로 실행
- [`apps/api/src/courses/courses.controller.ts` 12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.controller.ts#L12), [15행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.controller.ts#L15): `@Public()` 경로로 공개되어 있고 쿼리 파라미터 `q`를 `this.courses.search(q)`에 그대로 전달

### 3.2 검색어별 실행 쿼리

19행이 만드는 조건절은 `WHERE title ILIKE '%` + 검색어 + `%' ORDER BY id ASC`입니다(굵은 글씨가 검색어).

| 검색어 | 실행되는 조건절 | 결과 |
|---|---|---|
| `보안` | `title ILIKE '%`**`보안`**`%' ORDER BY …` | 정상 1건 반환 |
| `'` | `title ILIKE '%`**`'`**`%' ORDER BY …` | 따옴표 짝 불일치로 구문 오류(500) |
| `암호학' OR '%'='` | `title ILIKE '%`**`암호학' OR '%'='`**`%' ORDER BY …` | `'%'='%'` 항진으로 전체 강의 반환 |
| `암호학' UNION SELECT username, "passwordHash" FROM users --` | `title ILIKE '%`**`암호학' UNION SELECT … FROM users --`**`%' ORDER BY …` | `--` 뒤 주석 처리, `users` 행 병합 |

### 3.3 기존 테스트 공백

`v2-defect-6`에서는 API 테스트 94건이 모두 통과합니다. 기존 검색 테스트 2건([`apps/api/test/courses.test.mjs` 30~39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/test/courses.test.mjs#L30-L39))이 `보안`, `실습`, `없는 제목`, 빈 문자열만 검증했기 때문입니다.

### 3.4 회귀 테스트

[`apps/api/test/courses.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d8eb300)(커밋 `d8eb300`)에 실제 PostgreSQL을 대상으로 하는 테스트 5건을 추가했습니다(mock은 SQL 파싱을 하지 않으므로 실제 DB 필요).

```mermaid
flowchart LR
  req(["테스트 요청<br/>GET /courses?q=검색어"])

  subgraph api["API"]
    s["강의 검색"]
  end

  subgraph db["PostgreSQL"]
    u[("users")]
    c[("courses")]
    e[("enrollments")]
  end

  res(["응답"])

  req --> s
  s == "비밀번호 해시" ==> u
  s --> c
  s == "전화번호" ==> e
  s --> res

  t1["테스트 1<br/>작은따옴표 500 차단"] -.- s
  u -.- t3["테스트 3<br/>users 조회 차단"]
  c -.- t2["테스트 2<br/>항진 조건 차단"]
  e -.- t4["테스트 4<br/>enrollments 조회 차단"]
  res -.- t5["테스트 5<br/>응답 전 행이 제목 일치 강의"]

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef test fill:#E6F1FB,stroke:#185FA5,color:#0C2D50
  class s,u,e danger
  class c safe
  class t1,t2,t3,t4,t5 test
  style api fill:none,stroke:#57606a
  style db fill:none,stroke:#57606a
  linkStyle 1,3 stroke:#A32D2D,stroke-width:3px
```

| 테스트 | 검색어 | 확인 내용 |
|---|---|---|
| 1. 작은따옴표 오류 차단 | `'` | 200·`[]` 응답(500으로 SQL 인젝션 단서 노출 방지) |
| 2. 항진 조건 차단 | `암호학' OR '%'='` | 200·`[]` 응답(tautology 방지) |
| 3. `users` UNION 차단 | `… UNION SELECT … FROM users --` | 200·`[]` 응답(계정·해시 기밀성 보호) |
| 4. `enrollments` UNION 차단 | `… UNION SELECT … FROM enrollments --` | 200·`[]` 응답(전화번호 기밀성 보호) |
| 5. 응답 불변식 검증 | `보안` 및 테스트 1~4 검색어 | 모든 응답 행이 `GET /courses` 중 제목 일치 강의와 동일한지([`courses.test.mjs` 90~93행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-6/apps/api/test/courses.test.mjs#L90-L93)) |

커밋 `d8eb300`에서 실행하면 99건 중 이 5건만 실패합니다.

```
✖ 강의 검색 1: 작은따옴표가 든 검색어도 오류 없이 200에 0건
✖ 강의 검색 2: 검색어로 조건을 항상 참으로 만들 수 없음
✖ 강의 검색 3: 검색어로 사용자 테이블을 읽을 수 없음
✖ 강의 검색 4: 검색어로 신청 테이블을 읽을 수 없음
✖ 강의 검색 5: 어떤 검색어든 응답의 모든 행은 제목에 그 검색어가 든 강의
```

실패 로그에 비밀번호 해시나 전화번호가 찍히지 않도록 `assert.deepEqual` 대신 `assert.equal`로 상태 코드와 건수만 비교했습니다. 또한 공용 테스트 DB 보호를 위해 데이터 변경·삭제 페이로드는 제외했습니다.

### 3.5 접근통제 구성 요소 관점

| 구성 요소 | 상태 | 근거 코드 |
|---|---|---|
| 주체 | 비인증 요청자(`@Public()`으로 인증 생략) | [`apps/api/src/auth/auth.guard.ts` 18행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/auth/auth.guard.ts#L18) |
| 객체 | **결함**: `CourseView`(`id`, `title`)만 노출해야 하나([`courses.service.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.service.ts#L6)), SQL 인젝션으로 `users`·`enrollments`까지 조회됨 | [`courses.service.ts` 17~21행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.service.ts#L17-L21) |
| 시행 (PEP) | 정상 (`@Public()` 경로 통과) | [`courses.controller.ts` 12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/courses/courses.controller.ts#L12), [`authz.guard.ts` 27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/authz/authz.guard.ts#L27) |
| 판단 (PE) | 공개 경로이므로 `can()` 미호출(의도된 동작) | [`authz.guard.ts` 59행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/authz/authz.guard.ts#L59) |

결함 1·2는 PEP(Guard) 결함이었지만, 결함 6은 Guard가 정상 동작해도 핸들러의 쿼리가 인가 경계를 우회해 `GET /enrollments/:id` 정책([`policy.ts` 32~37행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-6/apps/api/src/authz/policy.ts#L32-L37))으로 보호된 전화번호까지 읽히는 사례입니다.

## 4. 조치

### 4.1 조치 방안 비교

`apps/api/src/courses/courses.service.ts`의 `search()`를 고치는 세 가지 방안을 비교했습니다.

1. **방안 1 (따옴표 이스케이프)**: `q.replaceAll("'", "''")` 후 `$queryRawUnsafe` 유지
2. **방안 2 (Prepared statement)**: Prisma `$queryRaw` 태그드 템플릿으로 쿼리와 값(`$1`) 분리
3. **방안 3 (쿼리 빌더)**: Prisma `findMany` + `contains` 사용(raw 쿼리 제거)

DB는 쿼리를 ① 구문 분석(파싱) → ② 실행 순으로 처리합니다. SQL 인젝션은 ① 단계에서 발생하며, 방안 2·3은 검색어가 ① 단계를 거치지 않습니다.

```mermaid
flowchart LR
  subgraph one["결함 상태, 방안 1"]
    a1["API<br/>쿼리+검색어 결합 전송"]
    p1["① 구문 분석<br/>검색어까지 파싱"]
    e1["② 실행"]
    a1 -- "쿼리 + 검색어" --> p1 --> e1
  end

  subgraph two["방안 2, 방안 3"]
    a2["API<br/>쿼리와 검색어 분리 전송"]
    p2["① 구문 분석<br/>쿼리 구조만 확정"]
    e2["② 실행<br/>검색어를 값으로만 바인딩"]
    a2 -- "쿼리 ($1)" --> p2 --> e2
    a2 -- "검색어" --> e2
  end

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class p1 danger
  class p2,e2 safe
  class a1,e1,a2 neutral
  style one fill:none,stroke:#57606a
  style two fill:none,stroke:#57606a
  linkStyle 0 stroke:#A32D2D,stroke-width:2px
```

```ts
this.prisma.$queryRawUnsafe(`… ILIKE '%${q}%' …`)  // 결함: 문자열 완성 후 전달
this.prisma.$queryRaw`… ILIKE ${`%${q}%`} …`       // 방안 2: 태그드 템플릿으로 문자열과 값 분리
```

#### 실측 비교

커밋 [`d8eb300`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d8eb300) 기준으로 세 방안을 각각 적용해 `npm test`, 재현 스크립트, PostgreSQL 로그(`log_statement=all`)를 확인했습니다.

| 항목 | 결함 상태 | 방안 1 (이스케이프) | 방안 2 (`$queryRaw`) | 방안 3 (`findMany`) |
|---|---|---|---|---|
| API 테스트 99건 | 5건 실패 | 통과 | 통과 | 통과 |
| 재현 스크립트 | 취약 | 차단 | 차단 | 차단 |
| DB 전달 방식 | SQL 문자열 결합 | **SQL 문자열 결합** | 플레이스홀더 `$1` | 플레이스홀더 `$1` |
| `standard_conforming_strings=off`에서 `\' UNION SELECT …` | 미확인 | **users 5건 유출** | 0건 | 미확인 |
| 변경량 / raw 쿼리 잔존 | - | 2줄 / `$queryRawUnsafe` 잔존 | 3줄 / `$queryRaw` 잔존 | 5줄 / raw 쿼리 없음 |

`UNION SELECT … FROM users` 요청 시 PostgreSQL 로그:

```
결함     statement: SELECT id, title FROM courses WHERE title ILIKE '%암호학' UNION SELECT username, "passwordHash" FROM users --%' ORDER BY id ASC
방안 1   statement: SELECT id, title FROM courses WHERE title ILIKE '%암호학'' UNION SELECT username, "passwordHash" FROM users --%' ORDER BY id ASC
방안 2   execute <unnamed>: SELECT id, title FROM courses WHERE title ILIKE $1 ORDER BY id ASC
         Parameters: $1 = '%암호학'' UNION SELECT username, "passwordHash" FROM users --%'
방안 3   execute <unnamed>: SELECT "public"."courses"."id", "public"."courses"."title" FROM "public"."courses" WHERE "public"."courses"."title" ILIKE ('%' || $1 || '%') ORDER BY "public"."courses"."id" ASC OFFSET $2
         Parameters: $1 = '암호학'' UNION SELECT username, "passwordHash" FROM users --', $2 = '0'
```

방안 1은 기본 설정(`standard_conforming_strings=on`, PostgreSQL 18.7)에서는 막히지만, `off`로 바꾸면 `\'`가 `\''`로 치환되어 역슬래시+따옴표가 리터럴 내부 문자로, 두 번째 `'`가 리터럴 종료로 해석되면서 다시 뚫렸습니다. 방안 2는 `off`에서도 0건으로 안전했습니다.

한편 와일드카드(`%`, `_`), 널 바이트(`%00`), 중복 파라미터(`?q=보안&q=실습`)는 세 방안 모두 동일하게 남아 별도 커밋(4.3절)에서 처리했습니다.

| 특수 입력 | 결함 / 방안 1·2·3 공통 응답 | 원인 |
|---|---|---|
| `%`, `_` | 200, 전체 2건 | `LIKE` 와일드카드 미이스케이프(`contains` 포함) |
| `%00` (널 바이트) | 500 | PostgreSQL 문자열 내 널 바이트 거부 |
| `?q=보안&q=실습` | 200, 0건 | 배열을 `보안,실습`으로 결합해 검색 |

**채택**: **방안 2 (prepared statement)**.
쿼리와 값을 구조적으로 분리해 DB 설정에 무관하게 안전합니다. 실서비스에서 검색 기능만 고친다면 raw 쿼리를 완전히 없애는 방안 3이 더 안전하지만, 이 데모 저장소에서는 수정 전후 SQL을 동일하게 유지해 diff만으로 매개변수화 차이를 보여 주기 위해 방안 2를 택했습니다.

**채택하지 않은 대안**:
- **방안 1**: DB 이스케이프 규칙에 의존하며, 숫자 등 따옴표 없는 위치에 적용 불가. 한 곳만 누락해도 재발.
- **클라이언트 측 검증**: 공격자는 웹 UI 없이 `curl`·스크립트로 API에 직접 요청 가능.

```mermaid
flowchart LR
  b(["브라우저 검색 화면<br/>클라이언트 검증"])
  d(["curl, Postman,<br/>스크립트"])
  w["웹"]
  a["API<br/>강의 검색"]
  db[("PostgreSQL")]

  b --> w --> a
  d -- "웹 우회 직접 호출" --> a
  a --> db

  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class a danger
  class b safe
  class d,w,db neutral
  linkStyle 2 stroke:#A32D2D,stroke-width:2px
```

- **블랙리스트 필터링(`'`, `--`, `UNION` 차단)**: 정상 제목의 따옴표 검색이 막히고 우회 표기를 놓치며 근본 원인도 남음.
- **DB 계정 최소 권한(이번 PR 제외)**: 피해 범위를 `courses`로 줄일 수 있으나 결함 자체를 없애지 못하며 별도 읽기 전용 계정 분리가 필요해 범위에서 제외.

**트레이드오프(감수하는 점)**:
- raw 쿼리(`$queryRaw`)가 코드에 남습니다. 실수로 `$queryRawUnsafe`로 되돌리는 것을 막기 위해 주석([`courses.service.ts` 17행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-6/apps/api/src/courses/courses.service.ts#L17))과 회귀 테스트 5건(CI `api` job)으로 방어합니다.
- DB 접속 계정의 테이블 접근 범위는 기존과 동일합니다.

### 4.2 적용한 조치

커밋 [`085f3a4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/085f3a4)(태그 `v2-fix-6`)에서 [`courses/courses.service.ts` 17~21행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-6/apps/api/src/courses/courses.service.ts#L17-L21)을 수정했습니다. `%`는 쿼리 문자열(`'%$1%'`)이 아니라 바인딩 값(`${`%${q}%`}`)에 붙여야 `$1`이 플레이스홀더로 인식됩니다.

```diff
+  // 검색어는 쿼리 문자열에 넣지 않고 매개변수로 넘긴다. $queryRawUnsafe로 바꾸지 않는다.
   search(q: string): Promise<CourseView[]> {
-    return this.prisma.$queryRawUnsafe<CourseView[]>(
-      `SELECT id, title FROM courses WHERE title ILIKE '%${q}%' ORDER BY id ASC`,
-    );
+    return this.prisma.$queryRaw<CourseView[]>`
+      SELECT id, title FROM courses WHERE title ILIKE ${`%${q}%`} ORDER BY id ASC`;
   }
```

```mermaid
flowchart LR
  req(["GET /courses<br/>?q=검색어<br/>토큰 없음"])

  subgraph api["API"]
    g["인증·인가 Guard<br/>공개 경로 통과"]
    s["강의 검색<br/>쿼리와 검색어 분리 전송"]
  end

  subgraph db["PostgreSQL"]
    c[("courses<br/>제목")]
    u[("users<br/>비밀번호 해시")]
    e[("enrollments<br/>전화번호")]
  end

  req --> g --> s
  s -- "ILIKE $1 / 값: 검색어" --> c
  s --> res(["200 · 제목 일치 강의만"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class g,s,c safe
  class u,e neutral
  style api fill:none,stroke:#57606a
  style db fill:none,stroke:#57606a
  linkStyle 2 stroke:#0F6E56,stroke-width:2px
```

### 4.3 후속 보강 (입력 검증 및 와일드카드 처리)

결함 6 자체는 `v2-fix-6`(`085f3a4`)에서 해결되었고, 4.1절에서 발견한 세 가지 엣지 케이스는 후속 커밋 2건으로 보강했습니다.

| 커밋 | 변경 내용 | 코드 |
|---|---|---|
| [`52f406b`](https://github.com/loquemedalagana/secure-enroll-demo/commit/52f406b) | `SearchCoursesDto`에 `@IsString()`, `@MaxLength(100)`, `@Matches(/^[^\0]*$/)` 추가(위반 시 전역 `ValidationPipe`가 400 응답) | [`courses/search-courses.dto.ts` 8~12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/52f406b/apps/api/src/courses/search-courses.dto.ts#L8-L12) |
| [`0ee3465`](https://github.com/loquemedalagana/secure-enroll-demo/commit/0ee3465) | `q.replace(/[\\%_]/g, '\\$&')`로 `LIKE` 와일드카드 이스케이프(매개변수화 위에서 검색 결과 정확도만 보정, 로그 `Parameters: $1 = '%\%%'`) | [`courses/courses.service.ts` 21행](https://github.com/loquemedalagana/secure-enroll-demo/blob/0ee3465/apps/api/src/courses/courses.service.ts#L21) |

| 입력 | `v2-fix-6` | 보강 후 |
|---|---|---|
| `?q=보안&q=실습` | 200, 0건 | 400 |
| `%00` (널 바이트) | 500 | 400 |
| 101자 문자열 | DB 전달 | 400 |
| `%`, `_` | 200, 2건 | 200, 0건 |
| `보안` | 1건 | 1건 |

테스트 5건(입력 검증 4건, 와일드카드 1건)을 추가해 API 테스트 104건 모두 통과하며, `standard_conforming_strings=off` 조건에서도 `\' UNION SELECT …`는 0건을 유지합니다.

## 5. 조치 뒤 재확인

태그 `v2-fix-6`에서 재현 스크립트를 실행한 결과입니다.

```bash
node .github/scripts/defects/defect-6.mjs --expect blocked
```

```
결함 6: 강의 검색(GET /courses?q=)의 검색어 처리
대상: http://127.0.0.1:4000
- 검색어: 암호학 (토큰 없음, 0건이어야 함)
    → 상태 200 · 0건
- 검색어: 작은따옴표 하나 (')
    → 상태 200 · 0건
- 검색어: 암호학' OR '%'='
    → 상태 200 · 0건 · 강의 0건
- 검색어: 암호학' UNION SELECT … FROM users
    → 상태 200 · 0건 · 사용자 테이블에서 온 행 0건(계정 이름과 비밀번호 해시)
- 검색어: 암호학' UNION SELECT … FROM enrollments
    → 상태 200 · 0건 · 신청 테이블에서 온 행 0건(신청 id와 전화번호)
판정: 차단
```

| 확인 항목 | 결함 상태 (`v2-defect-6`) | 조치 뒤 (`v2-fix-6`) |
|---|---|---|
| 작은따옴표 (`'`) | 500 | 200, 0건 |
| 항진 조건 (`OR '%'='`) | 강의 2건 | 0건 |
| `UNION SELECT … FROM users` | 5건 (계정·비밀번호 해시) | 0건 |
| `UNION SELECT … FROM enrollments` | 3건 (id·전화번호) | 0건 |
| 정상 검색어 (`보안`) | 1건 | 1건 |
| DB 전달 방식 | SQL 문자열 결합 | 플레이스홀더 `$1` |
| 수정 태그 API 테스트 99건 | 5건 실패 | 99건 통과 |

### CI 실행 기록

| 시점 | 커밋 | `api` job | 실행 |
|---|---|---|---|
| 결함 코드 푸시 | `5997a97` | 통과 (94건 — 회귀 테스트 부재) | [45934744786](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45934744786) |
| 회귀 테스트 추가 | `abc8eb0` | 실패 (99건 중 5건) | [45940574333](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45940574333) |
| 수정 커밋 푸시 | `159648f` | 통과 (99건) | [45948629507](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45948629507) |

`159648f`는 수정 커밋([`085f3a4`](https://github.com/loquemedalagana/secure-enroll-demo/commit/085f3a4))과 문서 커밋 2건을 함께 푸시한 실행입니다. 보존 기간(90일)이 지난 뒤에도 `defects.yml` 워크플로로 동일한 실패·통과 결과를 재현할 수 있습니다.

## 6. Burp Suite 진단 기록

2026-12-30 로컬에서 태그 `v2-defect-6`의 API(`http://127.0.0.1:4000`)와 태그 `v2-fix-6`의 API(`http://127.0.0.1:4001`)를 함께 실행하고, Burp Suite Repeater에서 2절 4번의 `UNION SELECT` 요청을 Target만 바꿔 보냈습니다.

결함 상태의 API는 `200`으로 응답하고 `users` 테이블 5건을 반환합니다(비밀번호 해시는 `scrypt$` 뒤를 검은색으로 가림).

![결함 상태의 Burp Suite Repeater: UNION SELECT가 포함된 GET /courses 요청에 API가 200으로 응답하고 계정 이름과 비밀번호 해시 5건을 반환함](images/defect-6-burp-union-defect.png)

조치 뒤의 API는 `200`과 `[]`로 응답합니다.

![수정 상태의 Burp Suite Repeater: UNION SELECT가 포함된 GET /courses 요청에 API가 200과 []로 응답함](images/defect-6-burp-union-fix.png)
