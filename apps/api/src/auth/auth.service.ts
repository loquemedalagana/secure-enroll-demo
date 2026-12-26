import { randomBytes, randomUUID } from 'node:crypto';
import { ForbiddenException, Injectable, UnauthorizedException } from '@nestjs/common';
import { requireSecret } from '../config.js';
import type { Prisma } from '../generated/prisma/client.js';
import { PrismaService } from '../prisma/prisma.service.js';
import type { AuthUser } from './current-user.js';
import { hashCsrfToken, newCsrfToken } from './csrf-token.js';
import { hashPassword, verifyPassword } from './password.js';
import { REFRESH_TOKEN_TTL_SECONDS, ROTATION_GRACE_SECONDS, hashRefreshToken, newRefreshToken } from './refresh-token.js';
import { TOKEN_TTL_SECONDS, issueToken, verifyToken } from './token.js';

export type LoginResult = { token: string; expiresIn: number; refreshToken: string; refreshTokenExpiresIn: number };
// 로그인 응답에만 CSRF token이 있다. POST /auth/refresh의 응답에는 CSRF token을 포함하지 않는다.
export type LoginResponse = LoginResult & { csrfToken: string };

// users 행에 행 단위 락(FOR NO KEY UPDATE)을 건다. 교체 트랜잭션과 revokeFamilyIfActive의 트랜잭션은 이 락을 먼저 건다.
// 그래서 같은 사용자의 두 트랜잭션은 차례로 실행되고, 뒤에 실행되는 트랜잭션은 앞의 트랜잭션이 커밋한 행을 조회한다.
// 락을 걸지 않으면, PostgreSQL의 기본 격리 수준(READ COMMITTED)에서 모두 폐기하는 UPDATE는 진행 중인 교체 트랜잭션이 발급한 새 refresh token을 폐기하지 못한다.
// FOR NO KEY UPDATE는 로그인의 INSERT가 외래 키를 확인하며 거는 FOR KEY SHARE와 충돌하지 않으므로, 로그인 요청은 이 락을 기다리지 않는다.
async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
}

@Injectable()
export class AuthService {
  private readonly secret = requireSecret('TOKEN_SECRET');
  // 존재하지 않는 아이디로 로그인을 요청했을 때 비밀번호와 비교하는 해시다. 아이디가 존재할 때와 같은 양의
  // 해시 계산을 하므로, 공격자는 응답 시간으로 아이디가 존재하는지 알 수 없다.
  private readonly dummyHash = hashPassword(randomBytes(16).toString('hex'));

  constructor(private readonly prisma: PrismaService) {}

  // 존재하지 않는 아이디와 잘못 입력한 비밀번호를 구분하지 않고 모두 401로 응답한다.
  async login(username: string, password: string): Promise<LoginResponse> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, passwordHash: true },
    });
    const matched = await verifyPassword(password, user?.passwordHash ?? (await this.dummyHash));
    if (!user || !matched) throw new UnauthorizedException();
    // 로그인한 사용자의 만료된 refresh_tokens 행을 삭제한다.
    await this.prisma.refreshToken.deleteMany({ where: { userId: user.id, expiresAt: { lte: new Date() } } });
    const refreshToken = newRefreshToken();
    const csrfToken = newCsrfToken();
    await this.prisma.refreshToken.create({
      data: {
        userId: user.id,
        familyId: randomUUID(),
        tokenHash: hashRefreshToken(refreshToken),
        csrfTokenHash: hashCsrfToken(csrfToken),
        expiresAt: new Date(Date.now() + REFRESH_TOKEN_TTL_SECONDS * 1000),
      },
    });
    return {
      token: issueToken(user.id, this.secret),
      expiresIn: TOKEN_TTL_SECONDS,
      refreshToken,
      refreshTokenExpiresIn: REFRESH_TOKEN_TTL_SECONDS,
      csrfToken,
    };
  }

  // POST /auth/refresh: refresh token을 교체한다. 요청에 포함된 refresh token을 폐기하고, 새 access token과 새 refresh token을 발급한다.
  // refresh token이 존재하지 않거나, 만료됐거나, 폐기된 경우를 구분하지 않고 모두 401로 응답한다.
  async refresh(refreshToken: string): Promise<LoginResult> {
    const nowMs = Date.now();
    // API는 refresh token을 timingSafeEqual로 비교하지 않고 SHA-256 해시로 행을 조회한다.
    // 공격자가 응답 시간으로 tokenHash를 알아내도, tokenHash에서 refresh token을 계산할 수 없다.
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(refreshToken) } });
    if (!row) throw new UnauthorizedException();
    if (row.revokedAt !== null) {
      // 교체한 지 ROTATION_GRACE_SECONDS초가 지나지 않은 refresh token이면 어떤 refresh token도 폐기하지 않는다(유예 시간).
      // 탭 두 개가 같은 refresh token을 동시에 보낸 경우에 교체로 발급한 새 refresh token이 폐기되지 않게 하기 위해서다.
      if (!(await this.inRotationGrace(row.id))) await this.revokeFamilyIfActive(row, nowMs);
      throw new UnauthorizedException();
    }
    if (row.expiresAt.getTime() <= nowMs) throw new UnauthorizedException();

    const next = newRefreshToken();
    // updateMany에 revokedAt: null 조건을 붙인다. 같은 refresh token이 포함된 요청 두 개가 동시에 와도 count가 1인 요청은 하나뿐이다.
    const rotated = await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, row.userId);
      // 교체로 폐기한 시각(rotatedAt)은 유예 시간과 같이 DB의 now()로 기록한다. API 서버와 DB의 시각이 달라도 같은 시계로 비교하기 위해서다.
      const count = await tx.$executeRaw`UPDATE refresh_tokens SET "revokedAt" = now(), "rotatedAt" = now() WHERE id = ${row.id} AND "revokedAt" IS NULL`;
      if (count !== 1) return false;
      await tx.refreshToken.create({
        data: {
          userId: row.userId,
          familyId: row.familyId,
          tokenHash: hashRefreshToken(next),
          csrfTokenHash: row.csrfTokenHash,
          expiresAt: row.expiresAt,
        },
      });
      return true;
    });
    // 같은 refresh token이 포함된 요청을 API가 먼저 처리하면서 그 refresh token을 폐기했으면 updateMany의 count는 0이다.
    // count가 0인 요청은 폐기된 refresh token이 포함된 요청과 같게 처리한다.
    if (!rotated) {
      if (!(await this.inRotationGrace(row.id))) await this.revokeFamilyIfActive(row, nowMs);
      throw new UnauthorizedException();
    }
    return {
      token: issueToken(row.userId, this.secret, nowMs),
      expiresIn: TOKEN_TTL_SECONDS,
      refreshToken: next,
      refreshTokenExpiresIn: Math.floor((row.expiresAt.getTime() - nowMs) / 1000),
    };
  }

  // POST /auth/logout: 요청에 포함된 refresh token과 familyId가 같은 refresh token을 모두 폐기한다. 행이 없거나 이미 폐기된 refresh token이어도 오류를 throw하지 않는다.
  async logout(refreshToken: string): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(refreshToken) } });
    if (!row) return;
    // 요청에 포함된 refresh token이 이미 교체되어 폐기된 경우에도, familyId가 같은 refresh token 가운데 폐기되지 않은 것을 모두 폐기한다.
    // 그래서 공격자가 먼저 교체해 얻은 refresh token과, 로그아웃과 동시에 다른 탭에서 교체한 refresh token도 로그아웃 뒤에 쓸 수 없다.
    // 교체 트랜잭션과 같이 lockUser를 먼저 실행해서, 진행 중인 교체 트랜잭션이 발급한 새 refresh token도 폐기한다.
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, row.userId);
      await tx.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
  }

  // POST /auth/verify-csrf: userId가 같고, 폐기되지 않았고, 만료되지 않았으며, csrfTokenHash가 요청의 CSRF token의 해시와 같은 행이 없으면 403을 throw한다.
  // 행은 SHA-256 해시로 조회한다. 공격자가 응답 시간으로 csrfTokenHash를 알아내도, 해시에서 CSRF token을 계산할 수 없다.
  async verifyCsrf(userId: string, csrfToken: string): Promise<void> {
    const row = await this.prisma.refreshToken.findFirst({
      where: { userId, csrfTokenHash: hashCsrfToken(csrfToken), revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!row) throw new ForbiddenException();
  }

  // 행이 교체로 폐기됐고, 폐기한 지 ROTATION_GRACE_SECONDS초가 지나지 않았으면 true를 반환한다. 시각은 DB의 now()로 비교한다.
  private async inRotationGrace(id: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`SELECT id FROM refresh_tokens WHERE id = ${id} AND "rotatedAt" > now() - make_interval(secs => ${ROTATION_GRACE_SECONDS})`;
    return rows.length === 1;
  }

  // familyId가 같은 refresh token 가운데 폐기되지 않고 만료되지 않은 것이 있으면, familyId가 같은 refresh token을 모두 폐기한다. familyId가 다른 refresh token은 폐기하지 않는다.
  // familyId가 같은 refresh token이 모두 폐기됐거나 만료됐으면 어떤 refresh token도 폐기하지 않는다.
  // 확인하는 count와 폐기하는 updateMany는 lockUser를 먼저 실행하는 트랜잭션 하나로 실행한다.
  // refresh()는 이 트랜잭션이 커밋된 뒤에 401을 throw한다. 401을 throw하는 트랜잭션 안에서 폐기하면 Prisma가 그 폐기도 롤백하기 때문이다.
  private async revokeFamilyIfActive(row: { userId: string; familyId: string }, nowMs: number): Promise<void> {
    const now = new Date(nowMs);
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, row.userId);
      const active = await tx.refreshToken.count({
        where: { familyId: row.familyId, revokedAt: null, expiresAt: { gt: now } },
      });
      if (active === 0) return;
      await tx.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: now } });
    });
  }

  // 토큰이 유효하면 페이로드의 sub로 DB에서 사용자의 id와 role을 읽어 반환한다. role은 토큰이 아니라 DB에서 읽는다.
  // 그래서 role을 변경하거나 계정을 삭제하면 같은 토큰의 다음 요청부터 반영된다.
  async authenticate(token: string): Promise<AuthUser | null> {
    const payload = verifyToken(token, this.secret);
    if (!payload) return null;
    return this.prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true } });
  }
}
