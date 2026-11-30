import { Body, Controller, Get, Header, HttpCode, Post } from '@nestjs/common';
import { Authorize } from '../authz/authorize.decorator.js';
import { AuthService, type LoginResponse, type LoginResult } from './auth.service.js';
import { type AuthUser, CurrentUser } from './current-user.js';
import { LoginDto } from './login.dto.js';
import { Public } from './public.decorator.js';
import { RefreshTokenDto } from './refresh-token.dto.js';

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

  // 요청한 사람의 id와 역할로 응답한다.
  @Get('me')
  @Authorize('self:read')
  @Header('Cache-Control', 'no-store')
  me(@CurrentUser() user: AuthUser): AuthUser {
    return { id: user.id, role: user.role };
  }
}
