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

/**
 * @param {object} deps
 * @param {{ run: Function, readOnly: Function }} deps.uow  Unit of Work (Firestore 또는 메모리 구현)
 * @param {(token: string) => Promise<{uid: string, email?: string}>} deps.verifyToken  ID 토큰 검증 함수
 * @param {() => Date} [deps.clock]  현재 시각 (테스트에서 고정 가능)
 * @param {object} [deps.logger]  명령 실행 로그 출력 대상
 */
export function createApp({ uow, verifyToken, clock = () => new Date(), logger = console }) {
  const app = express();
  const bus = new CommandBus({ uow, clock, logger });
  const rentalRequestChain = buildRentalRequestChain(clock);
  app.use(express.json({ limit: '20kb' }));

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

  app.use('/api', (req, res) => res.status(404).json({ error: { code: 'NOT_FOUND', message: '없는 API입니다.' } }));

  // 오류 응답 형식 통일
  // eslint-disable-next-line no-unused-vars
  app.use((err, req, res, next) => {
    if (err.type === 'entity.parse.failed')
      return res.status(400).json({ error: { code: 'INVALID_INPUT', message: '요청 형식이 올바르지 않습니다.' } });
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
