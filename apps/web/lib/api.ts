// Next.js 서버가 API에 요청을 보낼 때 쓰는 함수다. Route Handler와 서버 컴포넌트가 requestApi를 호출한다.

export type ApiResponse<T> = { status: number; body: T | null };

// Enrollment과 Course는 API의 응답에 포함된 신청과 강의의 형식이다(apps/api의 EnrollmentView, CourseView).
export type Enrollment = { id: string; userId: string; courseId: string; phone: string };
export type Course = { id: string; title: string };
// RosterEntry는 API의 수강생 명단 응답에 포함된 신청의 형식이다(apps/api의 RosterView). 신청 메모(memo)가 들어 있다.
export type RosterEntry = Enrollment & { memo: string };

type Options = { method?: 'GET' | 'POST' | 'DELETE'; token?: string; body?: unknown };

// API의 주소는 환경 변수 API_BASE_URL에서 읽는다. 값이 없으면 Error를 throw한다.
function baseUrl(): string {
  const url = process.env.API_BASE_URL;
  if (!url) throw new Error('API_BASE_URL이 설정되지 않았습니다. .env.example을 참고하세요.');
  return url;
}

// path는 API의 경로다(예: '/auth/login').
// token을 받으면 Authorization 헤더에 넣어 보낸다. requestApi는 토큰의 형식을 읽지 않고 그대로 전달한다.
// API가 응답하면 상태 코드와 JSON으로 읽은 response body를 반환한다.
// API에 연결하지 못했거나 API가 5초 안에 응답하지 않으면 { status: 502, body: null }을 반환한다.
export async function requestApi<T>(path: string, { method = 'GET', token, body }: Options = {}): Promise<ApiResponse<T>> {
  const url = `${baseUrl()}${path}`;
  const headers: Record<string, string> = {};
  if (token) headers.authorization = `Bearer ${token}`;
  if (body !== undefined) headers['content-type'] = 'application/json';
  try {
    const res = await fetch(url, {
      method,
      headers,
      body: body === undefined ? undefined : JSON.stringify(body),
      // Next.js가 API의 응답을 캐시에 저장하지 않게 한다. 응답에는 토큰이나 전화번호가 포함될 수 있다.
      cache: 'no-store',
      signal: AbortSignal.timeout(5000),
    });
    return { status: res.status, body: (await res.json().catch(() => null)) as T | null };
  } catch {
    return { status: 502, body: null };
  }
}
