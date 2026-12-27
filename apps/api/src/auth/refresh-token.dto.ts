import { IsString, Length } from 'class-validator';

// RefreshTokenDto에 없는 필드가 포함된 요청은 전역 ValidationPipe가 400으로 거부한다.
// refreshToken이 문자열이 아니거나 43자가 아닌 요청도 전역 ValidationPipe가 400으로 거부한다. API가 발급하는 refresh token은 43자다(src/auth/refresh-token.ts).
export class RefreshTokenDto {
  @IsString()
  @Length(43, 43)
  refreshToken!: string;
}
