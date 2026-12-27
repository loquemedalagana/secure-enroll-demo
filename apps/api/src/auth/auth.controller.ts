import { Body, Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import { Authorize } from '../authz/authorize.decorator.js';
import { AuthService, type LoginResponse, type LoginResult } from './auth.service.js';
import { type AuthUser, CurrentUser } from './current-user.js';
import { LoginDto } from './login.dto.js';
import { Public } from './public.decorator.js';
import { RefreshTokenDto } from './refresh-token.dto.js';
import { VerifyCsrfDto } from './verify-csrf.dto.js';

@Controller('auth')
export class AuthController {
  constructor(private readonly auth: AuthService) {}

  @Public()
  @Post('login')
  @HttpCode(200)
  // 토큰이 포함된 응답을 중간 캐시가 저장하지 않게 한다.
  @Header('Cache-Control', 'no-store')
  login(@Body() body: LoginDto): Promise<LoginResponse> {
    return this.auth.login(body.username, body.password);
  }

  @Public()
  @Post('refresh')
  @HttpCode(200)
  // access token과 refresh token이 포함된 응답을 중간 캐시가 저장하지 않게 한다.
  @Header('Cache-Control', 'no-store')
  refresh(@Body() body: RefreshTokenDto): Promise<LoginResult> {
    return this.auth.refresh(body.refreshToken);
  }

  @Public()
  @Post('logout')
  @HttpCode(204)
  logout(@Body() body: RefreshTokenDto): Promise<void> {
    return this.auth.logout(body.refreshToken);
  }

  // 요청에 포함된 CSRF token이 요청한 사람의 것인지 확인한다. Next.js 서버가 상태를 바꾸는 요청을 API에 보내기 전에 호출한다.
  // 요청한 사람(access token의 sub)의 행 가운데 폐기되지 않았고 만료되지 않았으며 csrfTokenHash가 같은 행이 있으면 204, 없으면 403으로 응답한다.
  @Post('verify-csrf')
  @HttpCode(204)
  @Authorize('csrf:verify')
  verifyCsrf(@CurrentUser() user: AuthUser, @Body() body: VerifyCsrfDto): Promise<void> {
    return this.auth.verifyCsrf(user.id, body.csrfToken);
  }

  // 요청한 사람의 id와 역할로 응답한다.
  @Get('me')
  @Authorize('self:read')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return { id: user.id, role: user.role };
  }
}
