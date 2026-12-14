# 결함 5 진단 보고서: 신청 취소의 CSRF (Next.js 서버가 신청 취소를 GET 요청으로 받음)

| 항목 | 내용 |
|---|---|
| 대상 | 태그 `v2-defect-5`의 코드로 로컬에서 띄운 Next.js 서버(`http://127.0.0.1:3000`)와 API(`http://127.0.0.1:4000`) |
| 경로 | Next.js 서버의 `GET /api/enrollments/:id/cancel`. Next.js 서버는 이 요청을 받으면 API에 `DELETE /enrollments/:id` 요청을 보냅니다 |
| 분류 | OWASP Top 10 2025 A01 Broken Access Control / CWE-352 (Cross-Site Request Forgery, CSRF) |
| 위험도 | 중간 |
| 해당 구성 요소 | 시행 지점(PEP)인 Next.js 서버의 Route Handler. 인증과 인가(판단, PE)는 API에 있고 정상으로 동작합니다. Next.js 서버가 신청 취소를 GET 요청으로 받는 것이 결함입니다. 이 결함 때문에, 공격자는 자신이 만든 사이트의 링크를 학생이 누르게 해서, 학생이 취소하려고 하지 않은 신청을 학생의 권한으로 취소할 수 있습니다. 이 취약점이 CSRF입니다 |
| 상태 | 조치 완료 (`v2-fix-5`) |

## 1. 요약

```mermaid
sequenceDiagram
  autonumber
  participant P as 공격자가 만든 사이트의 페이지
  participant B as student1의 브라우저
  participant W as Next.js 서버
  participant A as API

  Note over B: student1이 세미나 신청 서비스에 로그인함<br/>브라우저에 session 쿠키와 refresh 쿠키가 있음
  P-->>B: student1이 링크를 누름<br/>링크의 주소: …/api/enrollments/e1/cancel
  rect rgba(207, 34, 46, 0.25)
    B->>W: GET /api/enrollments/e1/cancel<br/>session 쿠키와 refresh 쿠키를 포함함 (SameSite=Lax)
  end
  W->>A: GET /auth/me<br/>Authorization: Bearer <access token>
  A-->>W: 200 student1의 id와 역할
  W->>A: DELETE /enrollments/e1<br/>Authorization: Bearer <access token>
  A-->>W: 204 (신청 e1이 취소됨)
  W-->>B: 307 Location: /enrollments
```

- 빨간색 상자는 student1이 공격자가 만든 사이트의 링크를 눌러 브라우저가 Next.js 서버에 보내는 요청을 나타냅니다.

Next.js 서버는 신청 취소를 `GET /api/enrollments/:id/cancel`로 받습니다([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 8행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L8)). Next.js 서버는 `session` 쿠키와 `refresh` 쿠키를 `SameSite=Lax`로 설정합니다([`apps/web/lib/session.ts` 29행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/lib/session.ts#L29)). cross-site 요청(세미나 신청 서비스가 아닌 사이트의 페이지에서 시작된 요청)에는 `SameSite=Lax` 쿠키가 포함되지 않습니다. 다만 주소창의 주소가 바뀌는 GET 요청(top-level navigation)에는 쿠키가 포함됩니다. student1이 세미나 신청 서비스에 로그인한 브라우저에서 공격자가 만든 사이트의 링크를 누르면, 브라우저는 student1의 `session` 쿠키와 `refresh` 쿠키를 넣어 Next.js 서버에 `GET /api/enrollments/e1/cancel` 요청을 보냅니다. Next.js 서버는 `session` 쿠키의 access token을 `Authorization` 헤더에 넣어 API에 `DELETE /enrollments/e1` 요청을 보냅니다([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 12행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L12)). API는 이 요청을 받아 신청 `e1`을 취소합니다.

API의 인증 Guard는 아직 access token이 유효하기 때문에 `DELETE /enrollments/e1` 요청을 student1이 보낸 요청으로 처리합니다. 인가 Guard는 신청 `e1`의 신청자가 student1이기 때문에 취소를 허용합니다. Next.js 서버와 API는 student1이 내 신청 내역 화면에서 취소를 눌러 보낸 요청과, 공격자가 만든 사이트의 링크를 눌러 보낸 요청을 구별하지 않습니다.

위험도를 중간으로 본 근거입니다.

| | 근거 |
|---|---|
| 높이는 쪽 | 공격자는 student1의 access token을 읽지 않고도 student1의 권한으로 신청 `e1`을 취소할 수 있습니다. API의 `enrollment:cancel` 규칙([`apps/api/src/authz/policy.ts` 44행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/authz/policy.ts#L44))은 신청자와 관리자만 허용하므로, 담당 강사인 instructor1은 직접 취소할 수 없습니다 |
| 높이는 쪽 | `GET /api/enrollments/:id/cancel`의 `:id`에 넣을 신청 id를 담당 강사가 알 수 있습니다. instructor1은 API의 `GET /courses/c1/enrollments` 응답에서 강의 `c1`(웹 보안 입문)의 신청 id를 조회할 수 있습니다 |
| 높이는 쪽 | `session` 쿠키가 만료된 뒤에는 `refresh` 쿠키만 있어도 신청 `e1`이 취소됩니다. 미들웨어는 `refresh` 쿠키의 refresh token을 교체해 새 access token을 받은 뒤 `GET /api/enrollments/e1/cancel` 요청을 Route Handler에 전달합니다([`apps/web/middleware.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/middleware.ts#L13)). refresh token은 로그인한 시각부터 7일 동안 유효합니다([`apps/api/src/auth/refresh-token.ts` 6행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/auth/refresh-token.ts#L6)의 `REFRESH_TOKEN_TTL_SECONDS = 7 * 24 * 60 * 60`) |
| 높이는 쪽 | student1의 신청이 취소된 뒤 student1이 아닌 학생이 강의 `c1`을 신청해 정원이 차면, student1은 강의 `c1`을 다시 신청하지 못합니다. API는 강의의 신청 수가 정원 이상이면 신청 요청에 409로 응답합니다([`apps/api/src/enrollments/enrollments.service.ts` 39행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/src/enrollments/enrollments.service.ts#L39)의 `if (taken >= course.capacity) throw new ConflictException()`). 409 응답은 테스트 "정원: API는 정원이 찬 강의를 신청한 요청에 409로 응답함"([`apps/api/test/enrollments-write.test.mjs` 127행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/api/test/enrollments-write.test.mjs#L127))이 확인합니다. 재현 스크립트는 신청이 취소되는 것까지 확인하고, 취소된 뒤의 신청은 실행하지 않습니다 |
| 낮추는 쪽 | 공격자가 실행할 수 있는 일은 신청 취소 하나입니다. Next.js 서버의 응답은 `NextResponse.redirect(new URL('/enrollments', req.url))`([`apps/web/app/api/enrollments/[id]/cancel/route.ts` 13행](https://github.com/loquemedalagana/secure-enroll-demo/blob/v2-defect-5/apps/web/app/api/enrollments/%5Bid%5D/cancel/route.ts#L13))이고, 전화번호와 access token을 포함하지 않습니다 |
| 낮추는 쪽 | student1이 세미나 신청 서비스에 로그인한 브라우저에서 공격자가 만든 사이트의 링크를 눌러야 합니다 |

위험도를 높음이 아니라 중간으로 둔 이유는, student1이 세미나 신청 서비스에 로그인한 브라우저에서 공격자가 만든 사이트의 링크를 눌러야 하기 때문입니다.
