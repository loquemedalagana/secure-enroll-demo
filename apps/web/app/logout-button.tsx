'use client';

// 로그아웃 버튼. POST /api/logout이 204로 응답하면 로그인 화면으로 이동한다.
export default function LogoutButton() {
  async function onClick() {
    const res = await fetch('/api/logout', { method: 'POST', headers: { 'content-type': 'application/json' }, body: '{}' });
    if (res.status === 204) window.location.href = '/login';
  }
  return (
    <button type="button" onClick={onClick}>
      로그아웃
    </button>
  );
}
