// Q&A 게시판 API: 질문 작성 · 비밀글 · 관리자 답변 · 삭제 / 학번 중복 확인
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { startServer, resetEmulators, createUser, client, getDoc, db } from './helpers.js';

let server;
let admin; let alice; let bob;
let asAdmin; let asAlice; let asBob; let anon;

beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());
beforeEach(async () => {
  await resetEmulators();
  [admin, alice, bob] = await Promise.all([
    createUser('admin@test.dev', { role: 'admin', displayName: '관리자' }),
    createUser('alice@test.dev', { displayName: '김학우', studentId: '2026112345' }),
    createUser('bob@test.dev', { displayName: '이영희' }),
  ]);
  asAdmin = client(server.base, admin.token);
  asAlice = client(server.base, alice.token);
  asBob = client(server.base, bob.token);
  anon = client(server.base, null);
});

const ask = async (as, body) => {
  const res = await as('POST', '/api/questions', { title: '우산 반납 시간', content: '몇 시까지 반납하나요?', ...body });
  expect(res.status).toBe(201);
  return res.body.id;
};
const list = async (as) => (await as('GET', '/api/questions')).body;

describe('질문 작성', () => {
  it('로그인 사용자는 질문을 쓸 수 있고, 비로그인은 401', async () => {
    const id = await ask(asAlice);
    expect(await getDoc('questions', id)).toMatchObject({ userId: alice.uid, secret: false, answer: null });
    expect((await anon('GET', '/api/questions')).status).toBe(401);
    expect((await anon('POST', '/api/questions', { title: 'a', content: 'b' })).status).toBe(401);
  });

  it.each([
    ['제목 없음', { title: '  ' }],
    ['내용 없음', { content: '' }],
    ['제목 61자', { title: 'x'.repeat(61) }],
    ['내용 1001자', { content: 'x'.repeat(1001) }],
    ['secret 형식 오류', { secret: 'yes' }],
  ])('%s → 400', async (_, body) => {
    const res = await asAlice('POST', '/api/questions', { title: '제목', content: '내용', ...body });
    expect(res.status).toBe(400);
  });
});

describe('비밀글', () => {
  it('다른 사용자에게는 제목·내용·답변이 가려지고, 작성자·관리자에게는 보인다', async () => {
    await ask(asAlice, { title: '비밀 질문', content: '개인 사정', secret: true });

    const [forBob] = await list(asBob);
    expect(forBob).toMatchObject({ secret: true, canView: false, title: '비밀글입니다.', mine: false });
    expect(forBob.content).toBeUndefined();
    expect(forBob.answer).toBeUndefined();
    expect(forBob.authorStudentId).toBeUndefined();

    const [forAlice] = await list(asAlice);
    expect(forAlice).toMatchObject({ canView: true, title: '비밀 질문', content: '개인 사정', mine: true, authorName: '김학우' });

    const [forAdmin] = await list(asAdmin);
    expect(forAdmin).toMatchObject({ canView: true, content: '개인 사정', authorName: '김학우', authorStudentId: '2026112345' });
  });

  it('공개글 작성자 이름은 다른 사용자에게 가운데가 가려져 보이고, 학번은 관리자만 받는다', async () => {
    await ask(asAlice);
    const [forBob] = await list(asBob);
    expect(forBob).toMatchObject({ canView: true, authorName: '김*우' });
    expect(forBob.authorStudentId).toBeUndefined();
  });
});

describe('답변', () => {
  it('관리자만 답변을 달 수 있고, 질문자에게 보인다', async () => {
    const id = await ask(asAlice);
    expect((await asBob('PUT', `/api/questions/${id}/answer`, { content: '답' })).status).toBe(403);
    expect((await asAdmin('PUT', `/api/questions/${id}/answer`, { content: '  ' })).status).toBe(400);
    expect((await asAdmin('PUT', `/api/questions/${id}/answer`, { content: '오후 6시까지입니다.' })).status).toBe(200);
    const [q] = await list(asAlice);
    expect(q.answered).toBe(true);
    expect(q.answer.content).toBe('오후 6시까지입니다.');
    expect((await asAdmin('PUT', '/api/questions/none/answer', { content: '답' })).status).toBe(404);
  });
});

describe('질문 수정', () => {
  it('작성자는 답변 전까지 수정할 수 있고, 답변 후에는 409', async () => {
    const id = await ask(asAlice);
    const body = { title: '바뀐 제목', content: '바뀐 내용', secret: true };
    expect((await asBob('PATCH', `/api/questions/${id}`, body)).status).toBe(403);
    expect((await asAdmin('PATCH', `/api/questions/${id}`, body)).status).toBe(403);
    expect((await asAlice('PATCH', `/api/questions/${id}`, { ...body, title: '' })).status).toBe(400);
    expect((await asAlice('PATCH', `/api/questions/${id}`, body)).status).toBe(200);
    const [mine] = await list(asAlice);
    expect(mine).toMatchObject({ title: '바뀐 제목', content: '바뀐 내용', secret: true, edited: true });
    expect((await list(asBob))[0].canView).toBe(false);

    await asAdmin('PUT', `/api/questions/${id}/answer`, { content: '답' });
    const res = await asAlice('PATCH', `/api/questions/${id}`, { title: 't', content: 'c' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('ALREADY_ANSWERED');
    expect((await asAlice('PATCH', '/api/questions/none', body)).status).toBe(404);
  });
});

describe('삭제', () => {
  it('작성자와 관리자만 삭제할 수 있다', async () => {
    const a = await ask(asAlice);
    const b = await ask(asAlice);
    expect((await asBob('DELETE', `/api/questions/${a}`)).status).toBe(403);
    expect((await asAlice('DELETE', `/api/questions/${a}`)).status).toBe(200);
    expect((await asAdmin('DELETE', `/api/questions/${b}`)).status).toBe(200);
    expect(await list(asAlice)).toEqual([]);
  });
});

describe('이름 변경 즉시 반영', () => {
  it('작성 후 이름을 바꾸면 목록에 바뀐 이름이 나온다', async () => {
    await ask(asAlice);
    await db().collection('users').doc(alice.uid).update({ displayName: '김학우2' });
    expect((await list(asAdmin))[0].authorName).toBe('김학우2');
  });
});

describe('학번 중복 확인', () => {
  it('이미 쓰인 학번은 false, 새 학번은 true, 형식이 틀리면 400 (로그인 불필요)', async () => {
    expect((await anon('GET', '/api/student-ids/2026112345/available')).body).toEqual({ available: false });
    expect((await anon('GET', '/api/student-ids/2026000001/available')).body).toEqual({ available: true });
    expect((await anon('GET', '/api/student-ids/12ab/available')).status).toBe(400);
  });
});
