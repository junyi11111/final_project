import { describe, it, expect } from 'vitest';
import { maskName, questionView } from '../../src/domain/question.js';

describe('maskName', () => {
  it.each([['김학우', '김*우'], ['홍길', '홍*'], ['남궁민수', '남**수'], ['A', 'A'], ['abc@x.dev', 'ab***']])('%s → %s', (a, b) => {
    expect(maskName(a)).toBe(b);
  });
});

describe('questionView', () => {
  const q = { id: 'q1', userId: 'u1', title: 't', content: 'c', secret: true, createdAt: new Date(0), answer: 'a', answeredAt: new Date(1) };
  const author = { displayName: '김학우', studentId: '2026112345' };
  it('비밀글은 남에게 제목·내용·답변을 주지 않는다', () => {
    const v = questionView(q, author, { uid: 'u2', role: 'user' });
    expect(v).toEqual({ id: 'q1', secret: true, mine: false, answered: true, createdAt: new Date(0), edited: false, authorName: '김*우', canView: false, title: '비밀글입니다.' });
  });
  it('관리자는 학번까지 받는다', () => {
    const v = questionView(q, author, { uid: 'admin', role: 'admin' });
    expect(v).toMatchObject({ authorName: '김학우', authorStudentId: '2026112345', answer: { content: 'a' } });
  });
});
