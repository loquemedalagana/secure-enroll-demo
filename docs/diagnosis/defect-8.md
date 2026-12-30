# 결함 8 진단 보고서: 신청 생성 IDOR (request body의 `userId` 신뢰)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-8` 로컬 API (`http://127.0.0.1:4000`) |
| 경로 | `POST /enrollments` (학생 토큰 필요) |
| 분류 | OWASP Top 10 2025 A01 Broken Access Control / CWE-639 (IDOR) |
| 위험도 | 높음 ([기준](../v2-defects.md#위험도-기준)) |
| 해당 구성 요소 | 객체 속성(소유자/신청자). 시행 지점(PEP)과 판단(PE)은 정상 동작하지만, 핸들러가 신청자를 토큰이 아닌 request body의 `userId`로 저장함 |
| 상태 | 조치 완료 (`v2-fix-8`) |

## 1. 요약

신청 생성(`POST /enrollments`)이 신청자를 토큰의 사용자(`req.user`)가 아니라 request body의 `userId`로 정합니다. v1 결함 2가 조회 시점의 IDOR였다면, 결함 8은 생성 시점의 IDOR입니다. 로그인한 학생이 request body의 `userId`만 바꾸면 다른 학생·강사·관리자 명의로 신청할 수 있습니다. 토큰이 유효하고 학생에게 신청 권한이 있으므로 인증·인가 Guard도 요청을 그대로 통과시킵니다.

| 구분 | 근거 |
|---|---|
| 상향 요인 | 일반 학생 계정 1개만으로 `userId` 필드만 바꿔 악용 가능 |
| 상향 요인 | 대상 제한 없음 — 다른 학생뿐 아니라 강사·관리자 id로도 신청 생성됨 |
| 상향 요인 | 여러 사용자 id를 돌아가며 신청해 강의 정원을 의도적으로 소진 가능(정원 초과 시 409로 정상 학생 신청 차단) |
| 상향 요인 | 취소는 본인·관리자만 가능하므로 공격자가 생성한 신청을 직접 취소할 수 없고 피해자나 관리자가 정리해야 함 |
| 상향 요인 | 요청 로그의 `uid`는 요청자, DB에는 `body.userId`만 남아 불일치 추적 기록이 없음 |
| 하향 요인 | 비인증 요청은 401로 차단됨 |
| 하향 요인 | 타인 개인정보 조회 불가(응답에 요청자가 보낸 값만 반환) |
| 하향 요인 | 피해자가 본인 신청 목록에서 확인 후 직접 취소 가능 |

## 2. 재현 절차

```bash
git checkout v2-defect-8
docker compose up -d --wait
cd apps/api
cp .env.example .env
npm ci --ignore-scripts
npm run db:generate && npm run build
npm run db:migrate && npm run db:seed
npm start
```

### curl 확인

1. `student1` 로그인:

```bash
curl -s -X POST -H 'content-type: application/json' \
  -d '{"username":"student1","password":"student1-pass"}' \
  http://127.0.0.1:4000/auth/login
```

2. `student1` 토큰으로 `userId`에 `student2`(`u2`)를 넣어 신청 → `201 Created`:

```bash
curl -s -X POST -H 'authorization: Bearer <student1의 토큰>' -H 'content-type: application/json' \
  -d '{"userId":"u2","courseId":"c4","phone":"010-0000-0009"}' \
  http://127.0.0.1:4000/enrollments
```

```json
{"id":"<새 id>","userId":"u2","courseId":"c4","phone":"010-0000-0009"}
```

이후 `student2`로 `GET /enrollments`를 조회하면 신청하지 않은 강의 `c4`가 목록에 나타납니다.

### 재현 스크립트

```bash
node .github/scripts/defects/defect-8.mjs
```

```
결함 8: 신청 생성(POST /enrollments)의 신청자
대상: http://127.0.0.1:4000
- POST /enrollments (student1의 토큰, request body의 userId: u2)
    → 상태 201 · u2의 이름으로 신청됨
- POST /enrollments (student1의 토큰, request body의 userId: a1, 관리자의 id)
    → 상태 201 · a1의 이름으로 신청됨
- GET /enrollments (student2의 토큰) 요청 전과 후
    → 2건 → 3건
판정: 취약
```

스크립트는 종료 전 생성된 신청을 `admin1` 계정으로 취소해 DB를 원복합니다.

## 3. 원인

인증 Guard는 토큰을 검증해 `req.user`에 저장하지만([`auth/auth.guard.ts` 24~27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/auth/auth.guard.ts#L24-L27)), 신청 생성 핸들러는 이를 쓰지 않고 request body의 `userId`를 전달합니다.

```mermaid
flowchart LR
  req(["POST /enrollments<br/>토큰: student1<br/>body.userId: u2"])

  subgraph api["API"]
    a["인증 Guard<br/>요청자: u1"]
    z["인가 Guard<br/>can() 학생 신청 허용"]
    h["신청 생성 핸들러<br/>신청자 = body.userId"]
  end

  db[("enrollments")]

  req --> a --> z --> h
  h == "userId: u2" ==> db
  h --> res(["201 · u2 명의로 신청됨"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class a,z safe
  class h danger
  class db neutral
  style api fill:none,stroke:#57606a
  linkStyle 3 stroke:#A32D2D,stroke-width:3px
```

### 3.1 원인 코드

- [`enrollments/create-enrollment.dto.ts` 5~8행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/create-enrollment.dto.ts#L5-L8): DTO에 `userId` 필드 선언
- [`enrollments/enrollments.controller.ts` 23~25행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/enrollments.controller.ts#L23-L25): `@CurrentUser()` 없이 `this.enrollments.create(body.userId, body.courseId, body.phone)` 호출
- [`enrollments/enrollments.service.ts` 39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/enrollments.service.ts#L39): 전달받은 `userId`를 그대로 DB에 저장

### 3.2 값의 출처와 검증 공백

| 값 | 출처 | 검증 방식 | 사용처 |
|---|---|---|---|
| 요청자 (`u1`) | 토큰 | 인증 Guard가 서명·만료 검증 후 DB 조회 | 인가 판단, 요청 로그 `uid` |
| 신청자 (`u2`) | request body `userId` | DTO 형식(`@IsString()`, `@Length(1, 64)`)만 확인 | **DB 저장 `userId`** |

조회·취소에서는 인가 Guard가 DB에서 기존 신청의 `userId`를 읽어 `resource.ownerId`로 비교하지만([`authz.guard.ts` 40~50행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/authz/authz.guard.ts#L40-L50)), 생성 시점에는 기존 레코드가 없어 `can()`이 `user.role === 'student'`만 확인합니다([`policy.ts` 40~42행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/authz/policy.ts#L40-L42)).

### 3.3 기존 테스트 공백

`v2-defect-8`에서는 API 테스트 128건이 모두 통과합니다. 기존 신청 생성 테스트가 모두 `userId`에 요청자 본인 id만 넣었기 때문입니다.

### 3.4 회귀 테스트

[`apps/api/test/enrollments-write.test.mjs`](https://github.com/loquemedalagana/secure-enroll-demo/commit/5af414d)(커밋 `5af414d`)에 DB의 `enrollments` 테이블을 직접 검증하는 테스트 3건을 추가했습니다. 상태 코드는 구현 방식(400 또는 403)에 종속되지 않도록 `201`이 아닌지만 확인합니다.

```mermaid
flowchart LR
  req(["테스트 요청<br/>토큰: student3<br/>body.userId: 타인 id"])

  subgraph api["API"]
    g["인증·인가 Guard<br/>학생 신청 허용"]
    h["신청 생성 핸들러"]
  end

  db[("enrollments")]

  req --> g --> h
  h == "body.userId" ==> db

  db -.- t1["테스트 1<br/>타 학생 명의 차단"]
  db -.- t2["테스트 2<br/>관리자 명의 차단"]
  db -.- t3["테스트 3<br/>신청자 == 요청자 불변식"]

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  classDef test fill:#E6F1FB,stroke:#185FA5,color:#0C2D50
  class g safe
  class h danger
  class db neutral
  class t1,t2,t3 test
  style api fill:none,stroke:#57606a
  linkStyle 2 stroke:#A32D2D,stroke-width:3px
```

| 테스트 | 요청 | 확인 내용 |
|---|---|---|
| 1. 타 학생 명의 차단 | `student3` 토큰 + `userId: u4` | DB에 `u4` 신청 0건, 상태 코드 `!== 201` |
| 2. 관리자 명의 차단 | `student3` 토큰 + `userId: a1` | DB에 `a1` 신청 0건, 상태 코드 `!== 201` |
| 3. 소유자 불변식 | `student3` 토큰 + `userId` 5종(`u3`, `u4`, `u5`, `i1`, `a1`) | 새로 저장된 신청 중 `u3` 외 소유자 0건 |

커밋 `5af414d`에서 실행하면 131건 중 이 3건이 실패합니다(출력의 테스트 이름은 이후 정리됨).

```
✖ 신청 생성 1: 다른 학생의 id를 request body에 넣어도 그 학생의 신청이 생성되지 않음
    student4(u4)의 이름으로 생성된 신청의 건수
    1 !== 0
✖ 신청 생성 2: 관리자의 id를 request body에 넣어도 관리자의 신청이 생성되지 않음
    admin1(a1)의 이름으로 생성된 신청의 건수
    1 !== 0
✖ 신청 생성 3: request body의 userId가 무엇이든 생성된 신청의 소유자는 요청한 사람
    요청한 사람(u3)이 아닌 사용자의 이름으로 생성된 신청의 건수
    4 !== 0
```

### 3.5 접근통제 구성 요소 관점

| 구성 요소 | 상태 | 근거 코드 |
|---|---|---|
| 주체 | 정상 (`req.user` 설정) | [`auth.guard.ts` 24~27행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/auth/auth.guard.ts#L24-L27) |
| 시행 (PEP) | 정상 (401/403) | [`auth.guard.ts` 25행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/auth/auth.guard.ts#L25), [`authz.guard.ts` 62행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/authz/authz.guard.ts#L62) |
| 판단 (PE) | 정상 (`enrollment:create` 학생 허용) | [`policy.ts` 40~42행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/authz/policy.ts#L40-L42) |
| 객체 속성(소유자) | **결함**: 판단 후 핸들러가 `req.user` 대신 `body.userId`를 소유자로 저장해 IDOR 발생 | [`enrollments.controller.ts` 23~25행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-8/apps/api/src/enrollments/enrollments.controller.ts#L23-L25) |

### 3.6 파라미터 변조(CWE-472)와의 구분

클라이언트 입력값을 바꿔 보내는 공격 기법은 파라미터 변조지만, 바꾼 값이 **객체·사용자 식별자**이고 서버가 해당 식별자에 대한 소유권·권한 검증 없이 처리하면 **IDOR(CWE-639)**로 분류합니다.

| 구분 | 파라미터 변조 취약점 (CWE-472) | IDOR (CWE-639) |
|---|---|---|
| 변조 대상 | 가격, 수량, 역할 등 비식별자 값 | 객체·사용자 식별자(id) |
| 결함 | 클라이언트 값을 검증 없이 신뢰 | 식별자 대상 객체에 대한 인가 누락 |
| 조치 | 서버 측 값으로 재계산(예: DB 가격 조회) | 소유자 검증 또는 식별자 입력 자체 제거 |

```mermaid
flowchart TD
  t(["요청 값 변조<br/>(파라미터 변조)"]) --> q1{"변조 값이<br/>식별자인가"}
  q1 -- 아니요 --> q2{"서버가 바뀐 값을<br/>그대로 쓰는가"}
  q2 -- 예 --> v1["파라미터 변조 취약점 (CWE-472)<br/>예: 결제 요청 가격"]
  q2 -- 아니요 --> b1["차단<br/>서버 측 값으로 재결정"]
  q1 -- 예 --> q3{"식별자 대상 객체에 대한<br/>요청자 권한을 검증하는가"}
  q3 -- 아니요 --> v2["IDOR (CWE-639)<br/>결함 8: body.userId"]
  q3 -- 예 --> b2["차단<br/>예: DELETE /enrollments/:id 403"]

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef danger fill:#FCEBEB,stroke:#A32D2D,color:#501313
  classDef check fill:#FAEEDA,stroke:#854F0B,color:#412402
  class v1,v2 danger
  class b1,b2 safe
  class q1,q2,q3 check
```

참고로 `DELETE /enrollments/:id`의 경로 id를 타인 것으로 바꾸는 요청은 인가 Guard가 DB 소유자를 확인해 403으로 차단합니다(`apps/api/test/enrollments-write.test.mjs`에서 검증).

## 4. 조치

### 4.1 조치 방안 비교

1. **방안 1 (핸들러 비교)**: 핸들러에서 `body.userId !== user.id`이면 `ForbiddenException`(403)
2. **방안 2 (DTO에서 `userId` 제거)**: request body에서 `userId`를 없애고 `@CurrentUser()`에서만 읽음
3. **방안 3 (PE 판단)**: 인가 Guard가 `req.body.userId`를 `resource.ownerId`로 넘겨 `can()`에서 비교

#### 실측 비교

회귀 테스트 추가 후 세 방안을 각각 적용해 테스트·재현 스크립트·퍼징 10종을 측정했습니다.

| 항목 | 결함 상태 | 방안 1 (핸들러 비교) | 방안 2 (`userId` 제거) | 방안 3 (PE 판단) |
|---|---|---|---|---|
| 재현 스크립트 / 회귀 테스트 3건 | 취약 / 3건 실패 | 차단 / 통과 | 차단 / 통과 | 차단 / 통과 |
| 기존 테스트 131건 (미수정 / 수정 후) | 3건 실패 / - | 모두 통과 / - | 8건 실패 / 모두 통과 | 2건 실패 / 1건 실패(잘못된 형식 400 기대) |
| 타인 id 요청 응답 | 201 | 403 | 400 | 403 |
| 요청 로그 기록 | `status 201, allowed true` | `status 403,` **`allowed true`** | `status 400, allowed true` | `status 403, allowed false` |
| `body.userId` 참조 코드 | 2곳 | 2곳 | **0곳** | 3곳 |
| 변경량 | - | 2줄 | 2파일 6줄 + 테스트 헬퍼 2곳 | 4파일 8줄 + 테스트 2곳 |

`student3` 토큰으로 `body.userId`를 변형해 보낸 10종 결과(괄호는 DB에 저장된 신청자):

| `body.userId` | 결함 상태 | 방안 1 | 방안 2 | 방안 3 |
|---|---|---|---|---|
| 본인 (`u3`) | 201 (`u3`) | 201 (`u3`) | 400 | 201 (`u3`) |
| 타 학생 (`u4`) | **201 (`u4`)** | 403 | 400 | 403 |
| 필드 없음 | 400 | 400 | 201 (`u3`) | 403 |
| 배열 `["u4"]` / 숫자 `4` / 객체 `{"id":"u4"}` | 400 | 400 | 400 | 403 |
| 대문자 `U4` / 공백 `"u4 "` | 500 (FK 오류) | 403 | 400 | 403 |
| 중복 키 (`u3`→`u4`) | **201 (`u4`)** | 403 | 400 | 403 |
| 중복 키 (`u4`→`u3`) | 201 (`u3`) | 201 (`u3`) | 400 | 201 (`u3`) |

- **방안 1**: 판단이 PE와 핸들러로 분산되어 403 거부인데 로그에 `allowed: true`가 남습니다. 같은 DTO를 쓰는 새 핸들러에서 비교를 빠뜨리면 취약점이 재발합니다.
- **방안 3**: 판단이 PE로 집중되고 로그에 `allowed: false`가 남아 감사 측면에서 유리합니다. 다만 인가 Guard가 `ValidationPipe`보다 먼저 실행되므로 비어 있거나 잘못된 형식의 요청에도 400 대신 403을 반환하며, 이미 토큰으로 아는 `userId`를 body로 중복 수신하는 구조가 남습니다.
- **방안 2**: `body.userId`를 읽는 코드 자체가 사라집니다. 기존 테스트 8건 실패는 테스트가 `userId`를 보내고 있었기 때문이며 헬퍼 2곳 수정으로 131건 모두 통과했습니다.

**채택**: **방안 2 (`userId` 제거)**.
근본 원인은 비교문 누락이 아니라 토큰으로 이미 검증된 사용자 id를 request body로 다시 받는 설계입니다. 방안 2는 해당 입력 경로를 없애고 인증 Guard가 확정한 주체 하나만 신뢰합니다.

**트레이드오프(감수하는 점)**:
- 타인 id를 넣어 보낸 요청이 `status: 400, allowed: true`로 남아 일반 형식 오류와 로그에서 구분되지 않습니다.
- API 요청 스키마가 바뀌므로 기존처럼 `userId`를 보내는 클라이언트는 400을 받습니다(현재 해당 클라이언트 없음).
- 관리자의 대리 신청 기능이 필요해지면 별도 권한과 엔드포인트로 분리해야 합니다.

### 4.2 적용한 조치

커밋 [`d108c31`](https://github.com/loquemedalagana/secure-enroll-demo/commit/d108c31)(태그 `v2-fix-8`)에서 소스 2파일과 테스트(`apps/api/test/enrollments-write.test.mjs`)를 수정했습니다.

| 파일 | 변경 내용 |
|---|---|
| [`enrollments/create-enrollment.dto.ts`](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-8/apps/api/src/enrollments/create-enrollment.dto.ts) | `userId` 필드 제거(전송 시 전역 `ValidationPipe`가 400 거부) |
| [`enrollments/enrollments.controller.ts` 24~26행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-8/apps/api/src/enrollments/enrollments.controller.ts#L24-L26) | `@CurrentUser() user: AuthUser`([`current-user.ts` 11~16행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-fix-8/apps/api/src/auth/current-user.ts#L11-L16))로 `user.id` 전달 |

```diff
-  create(@Body() body: CreateEnrollmentDto): Promise<EnrollmentView> {
-    return this.enrollments.create(body.userId, body.courseId, body.phone);
+  create(@CurrentUser() user: AuthUser, @Body() body: CreateEnrollmentDto): Promise<EnrollmentView> {
+    return this.enrollments.create(user.id, body.courseId, body.phone);
   }
```

```mermaid
flowchart LR
  req(["POST /enrollments<br/>토큰: student1<br/>body: courseId, phone"])

  subgraph api["API"]
    a["인증 Guard<br/>요청자: u1"]
    z["인가 Guard<br/>can() 학생 신청 허용"]
    h["신청 생성 핸들러<br/>신청자 = req.user.id"]
  end

  db[("enrollments")]

  req --> a --> z --> h
  a -. "u1" .-> h
  h == "userId: u1" ==> db
  h --> res(["201 · u1 명의로 신청됨"])

  classDef safe fill:#E1F5EE,stroke:#0F6E56,color:#04342C
  classDef neutral fill:#f6f8fa,stroke:#57606a,color:#24292f
  class a,z,h safe
  class db neutral
  style api fill:none,stroke:#57606a
  linkStyle 4 stroke:#0F6E56,stroke-width:3px
```

## 5. 조치 뒤 재확인

태그 `v2-fix-8`에서 재현 스크립트를 실행한 결과입니다.

```bash
node .github/scripts/defects/defect-8.mjs --expect blocked
```

```
결함 8: 신청 생성(POST /enrollments)의 신청자
대상: http://127.0.0.1:4000
- POST /enrollments (student1의 토큰, request body의 userId: u2)
    → 상태 400 · 신청되지 않음
- POST /enrollments (student1의 토큰, request body의 userId: a1, 관리자의 id)
    → 상태 400 · 신청되지 않음
- GET /enrollments (student2의 토큰) 요청 전과 후
    → 2건 → 2건
판정: 차단
```

| 확인 항목 | 결함 상태 (`v2-defect-8`) | 조치 뒤 (`v2-fix-8`) |
|---|---|---|
| body에 타 학생·관리자 id | 201 (타인 명의 생성) | 400 (미생성) |
| body에 본인 id | 201 | 400 (미선언 필드 거부) |
| body에 `userId` 없음 | 400 | 201 (토큰 사용자 명의 생성) |
| 존재하지 않는 id (`U4`) | 500 | 400 |
| 신청자 결정 기준 | `body.userId` | 토큰 사용자(`req.user.id`) |
| 수정 태그 API 테스트 132건 | 12건 실패 | 132건 통과 |

결함 태그에서 수정 태그 테스트 132건을 돌릴 때 실패하는 12건은 회귀 테스트 3건(실제 IDOR)과 `userId` 없는 요청 형식 차이로 실패하는 9건으로 나뉩니다.

### CI 실행 기록

| 시점 | 커밋 | `api` job | 실행 |
|---|---|---|---|
| 결함 코드 푸시 | `519a086` | 통과 (128건 — 회귀 테스트 부재) | [45971418187](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45971418187) |
| 회귀 테스트 추가 | `7e6ea30` | 실패 (131건 중 3건) | [45973489880](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45973489880) (첫 실행 [45972981182](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45972981182) 동일) |
| 수정 커밋 푸시 | `3067506` | 통과 (132건) | [45978284047](https://github.com/loquemedalagana/secure-enroll-demo/actions/runs/45978284047) |

실행 로그 보존 기간(90일) 이후에도 `defects.yml` 워크플로로 동일한 실패·통과 결과를 재현할 수 있습니다.

## 6. Burp Suite 진단 기록

2026-12-30 로컬에서 태그 `v2-defect-8`의 API(`http://127.0.0.1:4000`)와 태그 `v2-fix-8`의 API(`http://127.0.0.1:4001`)를 함께 실행하고, Burp Suite Repeater에서 `student1`(`u1`)의 토큰으로 `POST /enrollments` 요청을 보냈습니다(토큰은 `eyJ` 뒤를, 전화번호는 전체를 검은색으로 가림).

request body의 `userId`에 `student3`의 id(`u3`)를 넣으면 결함 상태의 API는 `201`로 응답하고, 응답의 `userId`는 `u3`입니다. 토큰 없이 보낸 요청에는 `401`로 응답했습니다.

![결함 상태의 Burp Suite Repeater: student1의 토큰과 userId u3으로 보낸 POST /enrollments 요청에 API가 201로 응답하고 응답의 userId가 u3임](images/defect-8-burp-userid-defect.png)

조치 뒤의 API는 `userId`가 있는 request body에 `400`(`property userId should not exist`)으로 응답합니다. 캡처의 `Host` 헤더에는 `127.0.0.1:4000`이 남아 있지만 Repeater는 Target(`127.0.0.1:4001`)으로 요청을 보냅니다.

![수정 상태의 Burp Suite Repeater: userId u3이 있는 POST /enrollments 요청에 API가 400과 "property userId should not exist"로 응답함](images/defect-8-burp-userid-fix.png)

`userId`를 빼고 보내면 `201`로 응답하고, 응답의 `userId`는 토큰을 발급받은 사용자(`u1`)입니다.

![수정 상태의 Burp Suite Repeater: userId가 없는 POST /enrollments 요청에 API가 201로 응답하고 응답의 userId가 u1임](images/defect-8-burp-token-user-fix.png)
