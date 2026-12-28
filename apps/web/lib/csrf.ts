import { NextResponse } from 'next/server';
import { requestApi } from './api';

function isSameOrigin(req: Request): boolean {
  const origin = req.headers.get('origin');
  if (!origin) return true;
  try {
    return new URL(origin).host === req.headers.get('host');
  } catch {
    return false; // "null" 등 해석할 수 없는 Origin은 거부
  }
}

export function rejectByContentType(req: Request): NextResponse | null {
  const type = req.headers.get('content-type')?.split(';')[0].trim().toLowerCase();
  if (type !== 'application/json') return NextResponse.json({ error: 'unsupported media type' }, { status: 415 });
  return null;
}

export function rejectByOrigin(req: Request): NextResponse | null {
  if (!isSameOrigin(req)) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  return null;
}

// API가 accessToken의 sub 기준으로 행을 조회하므로 getSession() 이후에 호출한다.
export async function rejectByCsrfToken(req: Request, accessToken: string): Promise<NextResponse | null> {
  const csrfToken = req.headers.get('x-csrf-token');
  if (!csrfToken) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  const verified = await requestApi('/auth/verify-csrf', { method: 'POST', token: accessToken, body: { csrfToken } });
  if (verified.status === 204) return null;
  if (verified.status === 400 || verified.status === 403) return NextResponse.json({ error: 'forbidden' }, { status: 403 });
  if (verified.status === 401) return NextResponse.json({ error: 'unauthorized' }, { status: 401 });
  return NextResponse.json({ error: 'bad gateway' }, { status: 502 });
}
