'use client';

import { useState } from 'react';
import type { Course } from '@/lib/api';

// 신청 폼. POST /api/enrollments에 application/json request body를 보낸다. CSRF token은 X-CSRF-Token 헤더에 넣는다.
export default function EnrollForm({ courses, csrfToken }: { courses: Course[]; csrfToken: string }) {
  const [message, setMessage] = useState('');

  async function onSubmit(event: React.FormEvent<HTMLFormElement>) {
    event.preventDefault();
    const form = new FormData(event.currentTarget);
    const res = await fetch('/api/enrollments', {
      method: 'POST',
      headers: { 'content-type': 'application/json', 'x-csrf-token': csrfToken },
      body: JSON.stringify({ courseId: form.get('courseId'), phone: form.get('phone') }),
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
      <button type="submit">신청</button>
      <p>{message}</p>
    </form>
  );
}
