import { randomUUID } from 'node:crypto';
import type { NextFunction, Request, Response } from 'express';
import type { AuthedRequest } from '../auth/current-user.js';

// 민감 정보(토큰·비밀번호·검색어) 유출 방지를 위해 헤더·본문·쿼리 문자열은 기록하지 않는다.
type RequestLogLine = {
  time: string;
  id: string;
  method: string;
  path: string;
  status: number;
  ms: number;
  uid?: string;
  action?: string;
  allowed?: boolean;
};

export function requestLog(req: Request, res: Response, next: NextFunction): void {
  const started = Date.now();
  const id = randomUUID();
  res.setHeader('X-Request-Id', id);
  res.on('finish', () => {
    const line: RequestLogLine = {
      time: new Date().toISOString(),
      id,
      method: req.method,
      path: req.originalUrl.split('?')[0] ?? '',
      status: res.statusCode,
      ms: Date.now() - started,
    };
    const { user, authz } = req as AuthedRequest;
    if (user !== undefined) line.uid = user.id;
    if (authz !== undefined) {
      line.action = authz.action;
      line.allowed = authz.allowed;
    }
    process.stdout.write(`${JSON.stringify(line)}\n`);
  });
  next();
}
