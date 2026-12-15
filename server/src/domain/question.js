// Q&A 게시판 규칙 (순수 함수)
// - 누구나(로그인 사용자) 질문을 쓸 수 있고, 답변은 관리자만 단다.
// - 비밀글은 작성자와 관리자만 제목·내용·답변을 볼 수 있다. 다른 사람에게는 "비밀글"이라는 사실만 보인다.
// - 작성자 이름은 매번 users 문서에서 읽어 오므로, 이름을 바꾸면 바로 반영된다.
import { fail } from './errors.js';

export const TITLE_MAX = 60;
export const CONTENT_MAX = 1000;
export const STUDENT_ID = /^\d{8,10}$/;

function text(value, max, label) {
  if (typeof value !== 'string' || !value.trim()) throw fail(400, 'INVALID_INPUT', `${label}을 입력해 주세요.`);
  const v = value.trim();
  if (v.length > max) throw fail(400, 'INVALID_INPUT', `${label}은 ${max}자 이내로 입력해 주세요.`);
  return v;
}

export function readQuestionInput(body = {}) {
  if (body.secret !== undefined && typeof body.secret !== 'boolean')
    throw fail(400, 'INVALID_INPUT', 'secret 값이 올바르지 않습니다.');
  return {
    title: text(body.title, TITLE_MAX, '제목'),
    content: text(body.content, CONTENT_MAX, '내용'),
    secret: body.secret === true,
  };
}

export function readAnswerInput(body = {}) {
  return text(body.content, CONTENT_MAX, '답변');
}

/** 김학우 → 김*우, 홍길 → 홍*, 이메일 형태면 앞 두 글자만 */
export function maskName(name = '') {
  const n = String(name);
  if (n.includes('@')) return `${n.slice(0, 2)}***`;
  if (n.length <= 1) return n;
  if (n.length === 2) return `${n[0]}*`;
  return n[0] + '*'.repeat(n.length - 2) + n[n.length - 1];
}

/**
 * 보는 사람에 맞게 질문 하나를 응답 형태로 만든다
 * @param q 저장된 질문 {id, userId, title, content, secret, createdAt, answer(문자열|null), answeredAt}
 * @param author 작성자 users 문서 (없을 수 있음)
 * @param viewer {uid, role}
 */
export function questionView(q, author, viewer) {
  const isAdmin = viewer.role === 'admin';
  const mine = q.userId === viewer.uid;
  const name = author?.displayName || author?.email || '알 수 없음';
  const base = {
    id: q.id,
    secret: !!q.secret,
    mine,
    answered: !!q.answer,
    createdAt: q.createdAt,
    edited: !!q.updatedAt,
    // 관리자는 실명과 학번, 본인은 실명, 다른 사람은 가운데를 가린 이름
    authorName: isAdmin || mine ? name : maskName(name),
    ...(isAdmin ? { authorStudentId: author?.studentId ?? null } : {}),
  };
  if (q.secret && !isAdmin && !mine) return { ...base, canView: false, title: '비밀글입니다.' };
  return { ...base, canView: true, title: q.title, content: q.content, answer: q.answer ? { content: q.answer, answeredAt: q.answeredAt } : null };
}
