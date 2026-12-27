# 보안 정책

이 저장소는 세미나 신청 서비스의 인증·인가 설계와, 결함을 일부러 넣고 고치는 과정을 담고 있습니다. 사용자, 데이터, 시크릿은 모두 더미 값입니다.

## 신고 대상이 아닌 것
- `vulnerable` 브랜치의 인가 결함 3개(역할 확인 누락, 소유자 확인 누락, 미들웨어 단일 의존): 의도적으로 포함한 것입니다.
- v2의 결함별 태그(`v2-defect-N`)에 있는 결함: 의도적으로 포함한 것입니다. 목록은 [docs/v2-defects.md](docs/v2-defects.md)에 있습니다.
- 이미 알고 있는 의존성 권고: [`.github/audit-exceptions.json`](.github/audit-exceptions.json)에 사유와 만료일을 두고 관리합니다. 설계는 [docs/ci-hardening.md](docs/ci-hardening.md)를 보세요.
- [README의 "한계"](README.md#한계)에 적은 항목(access token을 만료 전에 폐기하지 않음, 로그인 시도 횟수를 제한하지 않음, HTTPS를 쓰지 않음 등)
- v1의 한계로 [docs/v1.md](docs/v1.md#한계)에 적은 항목(세션을 만료 전에 폐기할 수 없음, 로그인한 사용자가 신청 id의 존재 여부를 구분할 수 있음 등)

## 신고해 주세요
`main`·`fixed` 브랜치에서 위에 없는 문제를 발견하면 알려 주세요. 예를 들면 정책 함수를 우회하는 인가 결함, 세션 위조, 로그인 요청 형식·출처 검사 우회 같은 것입니다.

공개 이슈 대신 GitHub의 **비공개 취약점 신고**(Security 탭 → Report a vulnerability)를 이용해 주세요. 확인되면 수정 커밋과 함께 README에 반영합니다.
