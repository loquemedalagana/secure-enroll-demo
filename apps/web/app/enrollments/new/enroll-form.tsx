'use client';

import { useRef, useState } from 'react';
import type { Course } from '@/lib/api';

// 신청 폼. POST /api/enrollments에 application/json request body를 보낸다. CSRF token은 X-CSRF-Token 헤더에 넣는다.
// 메모 입력 칸은 contenteditable 요소다. 칸의 innerHTML(예: Cmd+B로 굵게 쓴 글자의 <b>)을 memo로 보낸다.
export default function EnrollForm({ courses, csrfToken }: { courses: Course[]; csrfToken: string }) {
  const [message, setMessage] = useState('');
  const [memoLength, setMemoLength] = useState(0);
  const memoRef = useRef<HTMLDivElement>(null);

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    // 보이는 글자가 없으면 memo를 보내지 않는다. 글자를 모두 지운 칸의 innerHTML은 빈 문자열이 아닐 수 있다(<br> 등).
    const memo = memoRef.current?.textContent ? memoRef.current.innerHTML : undefined;
    const res = await fetch('/api/enrollments', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
      body: JSON.stringify({ courseId: form.get('courseId'), phone: form.get('phone'), memo }),
    });
    setMessage(res.status === 201 ? '신청했습니다' : `신청 실패 (${res.status})`);
  }

  return (
    <form onSubmit={onSubmit}>
      <label>
        강의
        <select name="courseId">
          {courses.map((c) => (
            <option key={c.id} value={c.id}>
              {c.title}
            </option>
          ))}
        </select>
      </label>
      <label>
        전화번호
        <input name="phone" placeholder="010-0000-0000" required />
      </label>
      <label>
        메모
        <div
          ref={memoRef}
          contentEditable
          suppressContentEditableWarning
          onInput={(e) => setMemoLength(e.currentTarget.textContent ? e.currentTarget.innerHTML.length : 0)}
          style={{ border: '1px solid #999', minHeight: '3em' }}
        />
        <span>{memoLength}자 / 500자 (태그 포함)</span>
      </label>
      <button type="submit">신청</button>
      <p>{message}</p>
    </form>
  );
}
