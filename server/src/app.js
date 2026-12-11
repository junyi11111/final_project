// Express 앱 구성
// 인증 → 권한 → 상태·조건 → 저장(트랜잭션) 순서로 모든 상태 변경을 서버에서 처리한다.
// 데이터 접근은 Repository + Unit of Work(패턴 2), 처리 동작은 Command 객체(패턴 4)가 담당하고
// 라우트는 입력 확인 → 명령 생성 → CommandBus 실행 → 응답만 한다.
import express from 'express';
import { fail } from './domain/errors.js';
import { MAX_DAYS, todayKST, daysBetween } from './domain/period.js';
import { CommandBus } from './commands/CommandBus.js';
import {
  CreateRentalCommand, ApproveRentalCommand, RejectRentalCommand,
  CancelRentalCommand, PickupRentalCommand, ReturnRentalCommand,
} from './commands/rentalCommands.js';
import { CreateEquipmentCommand, UpdateEquipmentCommand } from './commands/equipmentCommands.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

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
    const { requestId, equipmentId, startDate, endDate, purpose } = req.body || {};

    // 입력 검사
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(requestId))
      throw fail(400, 'INVALID_INPUT', '요청 식별자가 올바르지 않습니다.');
    if (typeof equipmentId !== 'string' || !equipmentId)
      throw fail(400, 'INVALID_INPUT', '장비를 선택해 주세요.');
    if (!DATE_RE.test(startDate || '') || !DATE_RE.test(endDate || '') || Number.isNaN(Date.parse(startDate)) || Number.isNaN(Date.parse(endDate)))
      throw fail(400, 'INVALID_INPUT', '대여 시작일과 종료일을 입력해 주세요.');
    if (startDate < todayKST()) throw fail(400, 'INVALID_PERIOD', '시작일은 오늘 이후여야 합니다.');
    if (endDate < startDate) throw fail(400, 'INVALID_PERIOD', '종료일은 시작일보다 빠를 수 없습니다.');
    if (daysBetween(startDate, endDate) > MAX_DAYS) throw fail(400, 'INVALID_PERIOD', `대여 기간은 최대 ${MAX_DAYS}일입니다.`);
    const purposeText = typeof purpose === 'string' ? purpose.trim() : '';
    if (!purposeText) throw fail(400, 'INVALID_INPUT', '대여 목적을 입력해 주세요.');
    if (purposeText.length > 200) throw fail(400, 'INVALID_INPUT', '대여 목적은 200자 이내로 입력해 주세요.');

    const result = await bus.execute(
      new CreateRentalCommand({ requestId, equipmentId, startDate, endDate, purpose: purposeText }),
      { user: req.user },
    );
    res.status(result.duplicate ? 200 : 201).json(result);
  }));

  app.post('/api/rentals/:id/approve', authenticate, requireAdmin, wrap(async (req, res) => {
    const status = await bus.execute(new ApproveRentalCommand(req.params.id), { user: req.user });
    res.json({ id: req.params.id, status });
  }));

  app.post('/api/rentals/:id/reject', authenticate, requireAdmin, wrap(async (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason) throw fail(400, 'INVALID_INPUT', '거절 사유를 입력해 주세요.');
    const status = await bus.execute(new RejectRentalCommand(req.params.id, reason), { user: req.user });
    res.json({ id: req.params.id, status });
  }));

  app.post('/api/rentals/:id/cancel', authenticate, wrap(async (req, res) => {
    const status = await bus.execute(new CancelRentalCommand(req.params.id), { user: req.user });
    res.json({ id: req.params.id, status });
  }));

  app.post('/api/rentals/:id/pickup', authenticate, requireAdmin, wrap(async (req, res) => {
    const status = await bus.execute(new PickupRentalCommand(req.params.id), { user: req.user });
    res.json({ id: req.params.id, status });
  }));

  app.post('/api/rentals/:id/return', authenticate, requireAdmin, wrap(async (req, res) => {
    const status = await bus.execute(new ReturnRentalCommand(req.params.id), { user: req.user });
    res.json({ id: req.params.id, status });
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
