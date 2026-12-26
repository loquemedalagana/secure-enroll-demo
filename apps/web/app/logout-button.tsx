'use client';

// 로그아웃 버튼. POST /api/logout이 204로 응답하면 로그인 화면으로 이동한다. CSRF token은 X-CSRF-Token 헤더에 넣는다.
export default function LogoutButton({ csrfToken }: { csrfToken: string }) {
  async function onClick() {
    const res = await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken }, body: '{}' });
    if (res.status === 204) window.location.href = '/login';
    else window.alert(`로그아웃 실패 (${res.status})`);
  }
  return (
    <button type="button" onClick={onClick}>
      로그아웃
    </button>
  );
}
