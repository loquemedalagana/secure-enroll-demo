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
export type LoginResponse = LoginResult & { csrfToken: string };

// 교체·폐기 트랜잭션이 같은 사용자 행을 직렬화하도록 FOR NO KEY UPDATE 락을 건다.
// READ COMMITTED에서 폐기 UPDATE가 진행 중인 교체 트랜잭션의 새 토큰을 놓치는 레이스를 막고,
// 로그인 INSERT의 외래 키 락(FOR KEY SHARE)과는 충돌하지 않는다.
async function lockUser(tx: Prisma.TransactionClient, userId: string): Promise<void> {
  await tx.$queryRaw`SELECT 1 FROM users WHERE id = ${userId} FOR NO KEY UPDATE`;
}

@Injectable()
export class AuthService {
  private readonly secret = requireSecret('TOKEN_SECRET');
  // 미존재 계정 로그인 시에도 동일 비용의 해시 검증을 수행해 타이밍으로 계정 존재 여부를 유추하지 못하게 한다.
  private readonly dummyHash = hashPassword(randomBytes(16).toString('hex'));

  constructor(private readonly prisma: PrismaService) {}

  async login(username: string, password: string): Promise<LoginResponse> {
    const user = await this.prisma.user.findUnique({
      where: { username },
      select: { id: true, passwordHash: true },
    });
    const matched = await verifyPassword(password, user?.passwordHash ?? (await this.dummyHash));
    if (!user || !matched) throw new UnauthorizedException();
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

  async refresh(refreshToken: string): Promise<LoginResult> {
    const nowMs = Date.now();
    // 원문 대신 SHA-256 해시로 조회하므로 응답 시간으로 해시가 유추되어도 원문 복원은 불가하다.
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(refreshToken) } });
    if (!row) throw new UnauthorizedException();
    if (row.revokedAt !== null) {
      // 동시 탭 요청을 허용하기 위해 교체 직후 ROTATION_GRACE_SECONDS 이내에는 family 전체를 폐기하지 않는다.
      if (!(await this.inRotationGrace(row.id))) await this.revokeFamilyIfActive(row, nowMs);
      throw new UnauthorizedException();
    }
    if (row.expiresAt.getTime() <= nowMs) throw new UnauthorizedException();

    const next = newRefreshToken();
    const rotated = await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, row.userId);
      // 유예 시간 비교와 시계를 맞추기 위해 rotatedAt을 DB의 now()로 기록한다.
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

  async logout(refreshToken: string): Promise<void> {
    const row = await this.prisma.refreshToken.findUnique({ where: { tokenHash: hashRefreshToken(refreshToken) } });
    if (!row) return;
    // 이미 교체된 이전 토큰으로 로그아웃해도 같은 family의 활성 토큰까지 모두 폐기한다.
    await this.prisma.$transaction(async (tx) => {
      await lockUser(tx, row.userId);
      await tx.refreshToken.updateMany({ where: { familyId: row.familyId, revokedAt: null }, data: { revokedAt: new Date() } });
    });
  }

  async verifyCsrf(userId: string, csrfToken: string): Promise<void> {
    const row = await this.prisma.refreshToken.findFirst({
      where: { userId, csrfTokenHash: hashCsrfToken(csrfToken), revokedAt: null, expiresAt: { gt: new Date() } },
      select: { id: true },
    });
    if (!row) throw new ForbiddenException();
  }

  private async inRotationGrace(id: string): Promise<boolean> {
    const rows = await this.prisma.$queryRaw<{ id: string }[]>`SELECT id FROM refresh_tokens WHERE id = ${id} AND "rotatedAt" > now() - make_interval(secs => ${ROTATION_GRACE_SECONDS})`;
    return rows.length === 1;
  }

  // 401 throw 시 트랜잭션이 롤백되지 않도록 폐기 트랜잭션을 먼저 커밋한 뒤 예외를 던진다.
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

  // 역할 변경·계정 삭제를 즉시 반영하기 위해 매 요청마다 DB에서 최신 role을 조회한다.
  async authenticate(token: string): Promise<AuthUser | null> {
    const payload = verifyToken(token, this.secret);
    if (!payload) return null;
    return this.prisma.user.findUnique({ where: { id: payload.sub }, select: { id: true, role: true } });
  }
}
