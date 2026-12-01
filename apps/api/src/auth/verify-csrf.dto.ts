import { IsString, Length } from 'class-validator';

// POST /auth/verify-csrf의 request body다. VerifyCsrfDto에 없는 필드가 포함된 요청은 전역 ValidationPipe가 400으로 거부한다.
// csrfToken이 문자열이 아니거나 43자가 아닌 요청도 400으로 거부한다. API가 발급하는 CSRF token은 43자다(src/auth/csrf-token.ts).
export class VerifyCsrfDto {
  @IsString()
  @Length(43, 43)
  csrfToken!: string;
}
