// Express 앱 구성
// 인증 → 권한 → 상태·조건 → 저장(트랜잭션) 순서로 모든 상태 변경을 서버에서 처리한다.
// 데이터 접근은 Repository + Unit of Work(패턴 2), 처리 동작은 Command 객체(패턴 4)가 담당하고
// 라우트는 입력 확인 → 명령 생성 → CommandBus 실행 → 응답만 한다.
import express from 'express';
import { fail } from './domain/errors.js';
import { buildRentalRequestChain } from './domain/rentalRequestChain.js';
import { CommandBus } from './commands/CommandBus.js';
import { CreateRentalCommand } from './commands/rentalCommands.js';
import { RentalCommandFactory } from './commands/RentalCommandFactory.js';
import { getEquipmentSchedule } from './queries/equipmentSchedule.js';
import { CreateEquipmentCommand, UpdateEquipmentCommand } from './commands/equipmentCommands.js';
import { parseImageDataUrl } from './domain/image.js';
import { readQuestionInput, readAnswerInput, questionView, STUDENT_ID } from './domain/question.js';

/**
 * @param {object} deps
 * @param {{ run: Function, readOnly: Function }} deps.uow  Unit of Work (Firestore 또는 메모리 구현)
 * @param {(token: string) => Promise<{uid: string, email?: string}>} deps.verifyToken  ID 토큰 검증 함수
 * @param {() => Date} [deps.clock]  현재 시각 (테스트에서 고정 가능)
 * @param {object} [deps.logger]  명령 실행 로그 출력 대상
 * @param {{ dir: string, save: Function, remove: Function }} [deps.imageStore]  업로드 사진 저장소
 */
export function createApp({ uow, verifyToken, clock = () => new Date(), logger = console, imageStore }) {
  const app = express();
  const bus = new CommandBus({ uow, clock, logger });
  const rentalRequestChain = buildRentalRequestChain(clock);
  // 사진 업로드 경로만 큰 본문(1MB)을 허용하고, 나머지는 작게 제한한다
  const IMAGE_ROUTE = /^\/api\/(me\/avatar|equipment\/[^/]+\/image)$/;
  const smallJson = express.json({ limit: '20kb' });
  const imageJson = express.json({ limit: '1mb' });
  app.use((req, res, next) => (IMAGE_ROUTE.test(req.path) ? imageJson : smallJson)(req, res, next));

  // 업로드된 사진 제공 (파일 이름이 무작위라 오래 캐시해도 안전)
  if (imageStore) app.use('/api/images', express.static(imageStore.dir, { immutable: true, maxAge: '365d', index: false }));

  // ---------- 인증 / 권한 ----------
  async function authenticate(req, res, next) {
    try {
      const header = req.get('Authorization') || '';
      const token = header.startsWith('Bearer ') ? header.slice(7) : null;
      if (!token) throw fail(401, 'UNAUTHENTICATED', '로그인이 필요합니다.');
      let decoded;
      try {
        decoded = await verifyToken(token);
      } catch {
        throw fail(401, 'UNAUTHENTICATED', '로그인 정보가 만료되었거나 올바르지 않습니다. 다시 로그인해 주세요.');
      }
      const profile = await uow.readOnly().users.findById(decoded.uid);
      req.user = {
        uid: decoded.uid,
        email: decoded.email,
        role: profile ? profile.role : 'user',
        displayName: profile ? profile.displayName : decoded.email,
      };
      next();
    } catch (e) {
      next(e);
    }
  }

  function requireAdmin(req, res, next) {
    if (req.user.role !== 'admin') return next(fail(403, 'FORBIDDEN', '관리자만 실행할 수 있습니다.'));
    next();
  }

  const wrap = (fn) => (req, res, next) => fn(req, res).catch(next);

  // ---------- API ----------
  app.get('/api/health', (req, res) => res.json({ ok: true, time: new Date().toISOString() }));

  // 대여 신청: 로그인한 사용자
  app.post('/api/rentals', authenticate, wrap(async (req, res) => {
    const { requestId, equipmentId, startDate, endDate, purpose } = rentalRequestChain.handle(req.body || {});

    const result = await bus.execute(
      new CreateRentalCommand({ requestId, equipmentId, startDate, endDate, purpose }),
      { user: req.user },
    );
    res.status(result.duplicate ? 200 : 201).json(result);
  }));

  // 상태 변경: 동작 이름으로 명령을 만든다 (Factory). 모르는 동작이면 이 라우트를 건너뛰어 404
  app.post('/api/rentals/:id/:action',
    (req, res, next) => next(RentalCommandFactory.supports(req.params.action) ? undefined : 'route'),
    authenticate,
    (req, res, next) => (RentalCommandFactory.isAdminOnly(req.params.action) ? requireAdmin(req, res, next) : next()),
    wrap(async (req, res) => {
      const command = RentalCommandFactory.create(req.params.action, req.params.id, req.body);
      const status = await bus.execute(command, { user: req.user });
      res.json({ id: req.params.id, status });
    }));

  // 물품 예약 현황: 로그인 사용자 (날짜만 공개)
  app.get('/api/equipment/:id/schedule', authenticate, wrap(async (req, res) => {
    res.json(await getEquipmentSchedule(uow, req.params.id, req.user, clock()));
  }));

  // 장비 관리: 관리자
  function readEquipmentInput(body, partial) {
    const out = {};
    for (const key of ['name', 'category', 'description']) {
      if (body[key] === undefined) {
        if (!partial && key !== 'description') throw fail(400, 'INVALID_INPUT', '장비 이름과 분류를 입력해 주세요.');
        continue;
      }
      if (typeof body[key] !== 'string') throw fail(400, 'INVALID_INPUT', `${key} 값이 올바르지 않습니다.`);
      const v = body[key].trim();
      if (key !== 'description' && !v) throw fail(400, 'INVALID_INPUT', '장비 이름과 분류는 비울 수 없습니다.');
      if (v.length > 300) throw fail(400, 'INVALID_INPUT', '입력값이 너무 깁니다.');
      out[key] = v;
    }
    if (body.quantity !== undefined) {
      if (!Number.isInteger(body.quantity) || body.quantity < 1 || body.quantity > 99)
        throw fail(400, 'INVALID_INPUT', '수량은 1~99 사이의 정수로 입력해 주세요.');
      out.quantity = body.quantity;
    }
    if (body.active !== undefined) {
      if (typeof body.active !== 'boolean') throw fail(400, 'INVALID_INPUT', 'active 값이 올바르지 않습니다.');
      out.active = body.active;
    }
    return out;
  }

  app.post('/api/equipment', authenticate, requireAdmin, wrap(async (req, res) => {
    const data = readEquipmentInput(req.body || {}, false);
    const id = await bus.execute(new CreateEquipmentCommand(data), { user: req.user });
    res.status(201).json({ id });
  }));

  app.patch('/api/equipment/:id', authenticate, requireAdmin, wrap(async (req, res) => {
    const data = readEquipmentInput(req.body || {}, true);
    if (Object.keys(data).length === 0) throw fail(400, 'INVALID_INPUT', '변경할 내용이 없습니다.');
    await bus.execute(new UpdateEquipmentCommand(req.params.id, data), { user: req.user });
    res.json({ id: req.params.id });
  }));

  // ---------- 사진 업로드 ----------
  // 파일을 먼저 저장하고 문서를 바꾼다. 문서 저장이 실패하면 새 파일을 지우고, 성공하면 예전 파일을 지운다.
  async function replaceImage(kind, buffer, ext, writeDoc) {
    if (!imageStore) throw fail(503, 'IMAGES_DISABLED', '사진 저장소가 설정되지 않았습니다.');
    const url = await imageStore.save(kind, buffer, ext);
    let previous;
    try {
      previous = await writeDoc(url);
    } catch (err) {
      await imageStore.remove(url);
      throw err;
    }
    await imageStore.remove(previous);
    return url;
  }

  app.put('/api/equipment/:id/image', authenticate, requireAdmin, wrap(async (req, res) => {
    const { buffer, ext } = parseImageDataUrl(req.body?.image);
    const imageUrl = await replaceImage('equipment', buffer, ext, (url) => uow.run(async ({ equipment }) => {
      const item = await equipment.findById(req.params.id);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      equipment.update(item.id, { imageUrl: url, updatedAt: clock() });
      return item.imageUrl;
    }));
    logger.info?.(`[image] equipment=${req.params.id} by=${req.user.uid}`);
    res.json({ imageUrl });
  }));

  app.put('/api/me/avatar', authenticate, wrap(async (req, res) => {
    const { buffer, ext } = parseImageDataUrl(req.body?.image);
    const photoURL = await replaceImage('avatars', buffer, ext, (url) => uow.run(async ({ users }) => {
      const me = await users.findById(req.user.uid);
      if (!me) throw fail(404, 'NOT_FOUND', '사용자 정보를 찾을 수 없습니다.');
      users.update(req.user.uid, { photoURL: url });
      return me.photoURL;
    }));
    res.json({ photoURL });
  }));

  // 기본 사진으로 되돌리기
  app.delete('/api/me/avatar', authenticate, wrap(async (req, res) => {
    const previous = await uow.run(async ({ users }) => {
      const me = await users.findById(req.user.uid);
      if (!me) throw fail(404, 'NOT_FOUND', '사용자 정보를 찾을 수 없습니다.');
      users.update(req.user.uid, { photoURL: null });
      return me.photoURL;
    });
    await imageStore?.remove(previous);
    res.json({ photoURL: null });
  }));

  // ---------- 학번 중복 확인 (회원가입 전, 로그인 없이) ----------
  // 가입 시 실제 중복 방지는 Firestore Rules(studentIds 문서)가 한다. 이 API는 미리 알려 주는 용도.
  app.get('/api/student-ids/:sid/available', wrap(async (req, res) => {
    if (!STUDENT_ID.test(req.params.sid)) throw fail(400, 'INVALID_INPUT', '학번은 숫자 8~10자리로 입력해 주세요.');
    const found = await uow.readOnly().users.findWhere({ studentId: req.params.sid });
    res.json({ available: found.length === 0 });
  }));

  // ---------- Q&A ----------
  // 작성자 이름·학번은 저장하지 않고 매번 users에서 읽는다 (이름을 바꾸면 바로 반영)
  async function authorsOf(list) {
    const { users } = uow.readOnly();
    const ids = [...new Set(list.map((q) => q.userId))];
    const found = await Promise.all(ids.map((id) => users.findById(id)));
    return new Map(ids.map((id, i) => [id, found[i]]));
  }

  app.get('/api/questions', authenticate, wrap(async (req, res) => {
    const list = await uow.readOnly().questions.findWhere({});
    list.sort((a, b) => b.createdAt - a.createdAt);
    const authors = await authorsOf(list);
    res.json(list.map((q) => questionView(q, authors.get(q.userId), req.user)));
  }));

  app.post('/api/questions', authenticate, wrap(async (req, res) => {
    const input = readQuestionInput(req.body || {});
    const id = await uow.run(async ({ questions }) =>
      questions.create(null, { ...input, userId: req.user.uid, answer: null, createdAt: clock() }));
    res.status(201).json({ id });
  }));

  // 질문 수정: 작성자 본인, 답변이 달리기 전까지만
  app.patch('/api/questions/:id', authenticate, wrap(async (req, res) => {
    const input = readQuestionInput(req.body || {});
    await uow.run(async ({ questions }) => {
      const q = await questions.findById(req.params.id);
      if (!q) throw fail(404, 'NOT_FOUND', '질문을 찾을 수 없습니다.');
      if (q.userId !== req.user.uid) throw fail(403, 'FORBIDDEN', '본인이 쓴 질문만 수정할 수 있습니다.');
      if (q.answer) throw fail(409, 'ALREADY_ANSWERED', '답변이 달린 질문은 수정할 수 없습니다.');
      questions.update(q.id, { ...input, updatedAt: clock() });
    });
    res.json({ id: req.params.id });
  }));

  // 답변 달기·고치기: 관리자
  app.put('/api/questions/:id/answer', authenticate, requireAdmin, wrap(async (req, res) => {
    const content = readAnswerInput(req.body || {});
    await uow.run(async ({ questions }) => {
      const q = await questions.findById(req.params.id);
      if (!q) throw fail(404, 'NOT_FOUND', '질문을 찾을 수 없습니다.');
      questions.update(q.id, { answer: content, answeredBy: req.user.uid, answeredAt: clock() });
    });
    res.json({ id: req.params.id });
  }));

  // 삭제: 작성자 본인 또는 관리자
  app.delete('/api/questions/:id', authenticate, wrap(async (req, res) => {
    await uow.run(async ({ questions }) => {
      const q = await questions.findById(req.params.id);
      if (!q) throw fail(404, 'NOT_FOUND', '질문을 찾을 수 없습니다.');
      if (q.userId !== req.user.uid && req.user.role !== 'admin')
        throw fail(403, 'FORBIDDEN', '본인이 쓴 질문만 삭제할 수 있습니다.');
      questions.remove(q.id);
    });
    res.json({ id: req.params.id });
  }));

  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: '없는 API입니다.' } }));

  // 오류 응답 형식 통일
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed')
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: '요청 형식이 올바르지 않습니다.' } });
    if (err.type === 'entity.too.large')
      return res.status(413).json({ error: { code: 'PAYLOAD_TOO_LARGE', message: '요청이 너무 큽니다. 사진은 더 작게 줄여서 올려 주세요.' } });
    const status = err.status || 500;
    if (status >= 500) console.error(err);
    res.status(status).json({
      error: {
        code: err.status ? err.code : 'INTERNAL',
        message: err.status ? err.message : '서버 처리 중 오류가 발생했습니다. 잠시 후 다시 시도해 주세요.',
      },
    });
  });

  return app;
}
