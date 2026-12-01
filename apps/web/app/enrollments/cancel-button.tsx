'use client';

// 신청 취소 버튼. DELETE /api/enrollments/:id가 204로 응답하면 내 신청 내역 화면을 다시 읽는다. CSRF token은 X-CSRF-Token 헤더에 넣는다.
export default function CancelButton({ id, csrfToken }: { id: string; csrfToken: string }) {
  async function onClick() {
    const res = await fetch(`/api/enrollments/${encodeURIComponent(id)}`, { method: 'DELETE', headers: { 'x-csrf-token': csrfToken } });
    if (res.status === 204) window.location.reload();
    else window.alert(`취소 실패 (${res.status})`);
  }
  return (
    <button type="button" onClick={onClick}>
      취소
    </button>
  );
}
