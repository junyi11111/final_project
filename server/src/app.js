// Express 앱 구성
// 인증 → 권한 → 상태·조건 → 저장(트랜잭션) 순서로 모든 상태 변경을 서버에서 처리한다.
// 데이터 접근은 Repository + Unit of Work를 통해서만 한다 (패턴 2).
import express from 'express';

const MAX_DAYS = 7;
const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;

function fail(status, code, message) {
  const err = new Error(message);
  err.status = status;
  err.code = code;
  return err;
}

// 한국 시간 기준 오늘 날짜 (YYYY-MM-DD)
function todayKST() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

function daysBetween(start, end) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
}

// 양 끝 날짜를 포함하는 기간 겹침 검사
function overlaps(a, b) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}

const historyEntry = (status, by, at) => ({ status, by, at });

/**
 * @param {object} deps
 * @param {{ run: Function, readOnly: Function }} deps.uow  Unit of Work (Firestore 또는 메모리 구현)
 * @param {(token: string) => Promise<{uid: string, email?: string}>} deps.verifyToken  ID 토큰 검증 함수
 * @param {() => Date} [deps.clock]  현재 시각 (테스트에서 고정 가능)
 */
export function createApp({ uow, verifyToken, clock = () => new Date() }) {
  const app = express();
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

    const result = await uow.run(async ({ rentals, equipment }) => {
      const existing = await rentals.findById(requestId);
      if (existing) {
        // 같은 요청이 두 번 들어온 경우: 새로 만들지 않고 기존 결과를 돌려준다
        if (existing.userId === req.user.uid) return { id: existing.id, duplicate: true };
        throw fail(409, 'DUPLICATE_REQUEST', '이미 처리된 요청입니다.');
      }
      const item = await equipment.findById(equipmentId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (!item.active) throw fail(409, 'EQUIPMENT_INACTIVE', '현재 대여할 수 없는 장비입니다.');

      const mine = await rentals.findByUserAndEquipment(req.user.uid, equipmentId);
      const conflict = mine.find((r) => ['REQUESTED', 'APPROVED', 'RENTED'].includes(r.status)
        && overlaps(r, { startDate, endDate }));
      if (conflict) throw fail(409, 'DUPLICATE_REQUEST', '같은 장비에 기간이 겹치는 신청이 이미 진행 중입니다.');

      const now = clock();
      rentals.create(requestId, {
        equipmentId,
        equipmentName: item.name,
        userId: req.user.uid,
        userName: req.user.displayName || req.user.email,
        startDate,
        endDate,
        purpose: purposeText,
        memo: '',
        status: 'REQUESTED',
        createdAt: now,
        updatedAt: now,
        history: [historyEntry('REQUESTED', req.user.uid, now)],
      });
      // 장비 문서도 함께 갱신하여 같은 장비에 대한 동시 신청을 직렬화한다
      equipment.update(equipmentId, { requestCount: (item.requestCount || 0) + 1, updatedAt: now });
      return { id: requestId, duplicate: false };
    });

    res.status(result.duplicate ? 200 : 201).json(result);
  }));

  app.post('/api/rentals/:id/approve', authenticate, requireAdmin, wrap(async (req, res) => {
    await uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(req.params.id);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      if (rental.status !== 'REQUESTED')
        throw fail(409, 'INVALID_STATE', `신청 상태에서만 승인할 수 있습니다. (현재: ${rental.status})`);

      const item = await equipment.findById(rental.equipmentId);
      if (!item || !item.active)
        throw fail(409, 'EQUIPMENT_INACTIVE', '비활성화된 장비는 승인할 수 없습니다.');

      const same = await rentals.findByEquipment(rental.equipmentId);
      const conflict = same.find((r) => r.id !== rental.id
        && ['APPROVED', 'RENTED'].includes(r.status) && overlaps(r, rental));
      if (conflict)
        throw fail(409, 'PERIOD_CONFLICT', `같은 장비의 승인된 대여(${conflict.startDate}~${conflict.endDate})와 기간이 겹칩니다.`);

      const now = clock();
      rentals.update(rental.id, {
        status: 'APPROVED',
        updatedAt: now,
        history: [...rental.history, historyEntry('APPROVED', req.user.uid, now)],
      });
      equipment.update(item.id, { reservedCount: (item.reservedCount || 0) + 1, updatedAt: now });
    });
    res.json({ id: req.params.id, status: 'APPROVED' });
  }));

  app.post('/api/rentals/:id/reject', authenticate, requireAdmin, wrap(async (req, res) => {
    const reason = typeof req.body?.reason === 'string' ? req.body.reason.trim() : '';
    if (!reason) throw fail(400, 'INVALID_INPUT', '거절 사유를 입력해 주세요.');
    await uow.run(async ({ rentals }) => {
      const rental = await rentals.findById(req.params.id);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      if (rental.status !== 'REQUESTED')
        throw fail(409, 'INVALID_STATE', `신청 상태에서만 거절할 수 있습니다. (현재: ${rental.status})`);
      const now = clock();
      rentals.update(rental.id, {
        status: 'REJECTED',
        rejectReason: reason.slice(0, 200),
        updatedAt: now,
        history: [...rental.history, historyEntry('REJECTED', req.user.uid, now)],
      });
    });
    res.json({ id: req.params.id, status: 'REJECTED' });
  }));

  app.post('/api/rentals/:id/cancel', authenticate, wrap(async (req, res) => {
    await uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(req.params.id);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      if (rental.userId !== req.user.uid) throw fail(403, 'FORBIDDEN', '본인의 신청만 취소할 수 있습니다.');
      if (!['REQUESTED', 'APPROVED'].includes(rental.status))
        throw fail(409, 'INVALID_STATE', `대여 시작 전(신청·승인 상태)에만 취소할 수 있습니다. (현재: ${rental.status})`);
      const item = rental.status === 'APPROVED' ? await equipment.findById(rental.equipmentId) : null;
      const now = clock();
      if (item) equipment.update(item.id, { reservedCount: (item.reservedCount || 0) - 1, updatedAt: now });
      rentals.update(rental.id, {
        status: 'CANCELLED',
        updatedAt: now,
        history: [...rental.history, historyEntry('CANCELLED', req.user.uid, now)],
      });
    });
    res.json({ id: req.params.id, status: 'CANCELLED' });
  }));

  app.post('/api/rentals/:id/pickup', authenticate, requireAdmin, wrap(async (req, res) => {
    await uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(req.params.id);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      if (rental.status !== 'APPROVED')
        throw fail(409, 'INVALID_STATE', `승인 상태에서만 수령 처리할 수 있습니다. (현재: ${rental.status})`);
      const item = await equipment.findById(rental.equipmentId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (item.currentRentalId)
        throw fail(409, 'EQUIPMENT_IN_USE', '이전 대여가 아직 반납되지 않았습니다.');
      const now = clock();
      rentals.update(rental.id, {
        status: 'RENTED',
        updatedAt: now,
        history: [...rental.history, historyEntry('RENTED', req.user.uid, now)],
      });
      equipment.update(item.id, { currentRentalId: rental.id, updatedAt: now });
    });
    res.json({ id: req.params.id, status: 'RENTED' });
  }));

  app.post('/api/rentals/:id/return', authenticate, requireAdmin, wrap(async (req, res) => {
    await uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(req.params.id);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      if (rental.status !== 'RENTED')
        throw fail(409, 'INVALID_STATE', `대여 중인 건만 반납 처리할 수 있습니다. (현재: ${rental.status})`);
      const item = await equipment.findById(rental.equipmentId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      const now = clock();
      rentals.update(rental.id, {
        status: 'RETURNED',
        updatedAt: now,
        history: [...rental.history, historyEntry('RETURNED', req.user.uid, now)],
      });
      equipment.update(item.id, {
        currentRentalId: null,
        reservedCount: (item.reservedCount || 0) - 1,
        rentCount: (item.rentCount || 0) + 1,
        updatedAt: now,
      });
    });
    res.json({ id: req.params.id, status: 'RETURNED' });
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
    const now = clock();
    const id = await uow.run(async ({ equipment }) => equipment.create(null, {
      description: '',
      ...data,
      active: data.active ?? true,
      requestCount: 0,
      reservedCount: 0,
      rentCount: 0,
      currentRentalId: null,
      createdAt: now,
      updatedAt: now,
    }));
    res.status(201).json({ id });
  }));

  // 삭제 대신 비활성화: 대여 이력이 장비를 참조하므로 문서를 지우지 않는다
  app.patch('/api/equipment/:id', authenticate, requireAdmin, wrap(async (req, res) => {
    const data = readEquipmentInput(req.body || {}, true);
    if (Object.keys(data).length === 0) throw fail(400, 'INVALID_INPUT', '변경할 내용이 없습니다.');
    await uow.run(async ({ equipment }) => {
      const item = await equipment.findById(req.params.id);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (data.active === false && item.currentRentalId)
        throw fail(409, 'EQUIPMENT_IN_USE', '대여 중인 장비는 비활성화할 수 없습니다.');
      equipment.update(item.id, { ...data, updatedAt: clock() });
    });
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
