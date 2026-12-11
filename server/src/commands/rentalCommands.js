// [Command 패턴] 대여 처리 동작 하나하나를 명령 객체로 표현한다.
// 각 명령은 필요한 값(대상 id, 입력)을 생성자에서 받고, execute(context)로 실행된다.
// context = { uow, clock, user } 는 CommandBus(Invoker)가 넣어 준다. HTTP(req/res)는 전혀 모른다.
import { fail } from '../domain/errors.js';
import { stateOf, RequestedState } from '../domain/rentalState.js';
import { overlaps } from '../domain/period.js';

const historyEntry = (status, by, at) => ({ status, by, at });

export class CreateRentalCommand {
  /** @param {{requestId, equipmentId, startDate, endDate, purpose}} input 검사를 마친 입력 */
  constructor(input) {
    this.input = input;
    this.targetId = input.requestId;
  }

  execute({ uow, clock, user }) {
    const { requestId, equipmentId, startDate, endDate, purpose } = this.input;
    return uow.run(async ({ rentals, equipment }) => {
      const existing = await rentals.findById(requestId);
      if (existing) {
        // 같은 요청이 두 번 들어온 경우: 새로 만들지 않고 기존 결과를 돌려준다
        if (existing.userId === user.uid) return { id: existing.id, duplicate: true };
        throw fail(409, 'DUPLICATE_REQUEST', '이미 처리된 요청입니다.');
      }
      const item = await equipment.findById(equipmentId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (!item.active) throw fail(409, 'EQUIPMENT_INACTIVE', '현재 대여할 수 없는 장비입니다.');

      const mine = await rentals.findByUserAndEquipment(user.uid, equipmentId);
      const conflict = mine.find((r) => stateOf(r.status).active && overlaps(r, { startDate, endDate }));
      if (conflict) throw fail(409, 'DUPLICATE_REQUEST', '같은 장비에 기간이 겹치는 신청이 이미 진행 중입니다.');

      const now = clock();
      const initial = new RequestedState();
      rentals.create(requestId, {
        equipmentId,
        equipmentName: item.name,
        userId: user.uid,
        userName: user.displayName || user.email,
        startDate,
        endDate,
        purpose,
        memo: '',
        status: initial.code,
        createdAt: now,
        updatedAt: now,
        history: [historyEntry(initial.code, user.uid, now)],
      });
      // 장비 문서도 함께 갱신하여 같은 장비에 대한 동시 신청을 직렬화한다
      equipment.update(equipmentId, { requestCount: (item.requestCount || 0) + 1, updatedAt: now });
      return { id: requestId, duplicate: false };
    });
  }
}

export class ApproveRentalCommand {
  constructor(rentalId) { this.targetId = rentalId; }

  execute({ uow, clock, user }) {
    return uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(this.targetId);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      const current = stateOf(rental.status);
      const next = current.approve();

      const item = await equipment.findById(rental.equipmentId);
      if (!item || !item.active)
        throw fail(409, 'EQUIPMENT_INACTIVE', '비활성화된 장비는 승인할 수 없습니다.');

      const same = await rentals.findByEquipment(rental.equipmentId);
      const conflict = same.find((r) => r.id !== rental.id
        && stateOf(r.status).holdsEquipment && overlaps(r, rental));
      if (conflict)
        throw fail(409, 'PERIOD_CONFLICT', `같은 장비의 승인된 대여(${conflict.startDate}~${conflict.endDate})와 기간이 겹칩니다.`);

      const now = clock();
      rentals.update(rental.id, {
        status: next.code,
        updatedAt: now,
        history: [...rental.history, historyEntry(next.code, user.uid, now)],
      });
      equipment.update(item.id, { reservedCount: (item.reservedCount || 0) + current.reservationDelta(next), updatedAt: now });
      return next.code;
    });
  }
}

export class RejectRentalCommand {
  constructor(rentalId, reason) {
    this.targetId = rentalId;
    this.reason = reason;
  }

  execute({ uow, clock, user }) {
    return uow.run(async ({ rentals }) => {
      const rental = await rentals.findById(this.targetId);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      const next = stateOf(rental.status).reject();
      const now = clock();
      rentals.update(rental.id, {
        status: next.code,
        rejectReason: this.reason.slice(0, 200),
        updatedAt: now,
        history: [...rental.history, historyEntry(next.code, user.uid, now)],
      });
      return next.code;
    });
  }
}

export class CancelRentalCommand {
  constructor(rentalId) { this.targetId = rentalId; }

  execute({ uow, clock, user }) {
    return uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(this.targetId);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      if (rental.userId !== user.uid) throw fail(403, 'FORBIDDEN', '본인의 신청만 취소할 수 있습니다.');
      const current = stateOf(rental.status);
      const next = current.cancel();
      const delta = current.reservationDelta(next);
      // 예약 수가 바뀌는 경우(승인 상태에서 취소)에만 장비 문서를 읽고 갱신한다
      const item = delta !== 0 ? await equipment.findById(rental.equipmentId) : null;
      const now = clock();
      if (item) equipment.update(item.id, { reservedCount: (item.reservedCount || 0) + delta, updatedAt: now });
      rentals.update(rental.id, {
        status: next.code,
        updatedAt: now,
        history: [...rental.history, historyEntry(next.code, user.uid, now)],
      });
      return next.code;
    });
  }
}

export class PickupRentalCommand {
  constructor(rentalId) { this.targetId = rentalId; }

  execute({ uow, clock, user }) {
    return uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(this.targetId);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      const next = stateOf(rental.status).pickup();
      const item = await equipment.findById(rental.equipmentId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (item.currentRentalId)
        throw fail(409, 'EQUIPMENT_IN_USE', '이전 대여가 아직 반납되지 않았습니다.');
      const now = clock();
      rentals.update(rental.id, {
        status: next.code,
        updatedAt: now,
        history: [...rental.history, historyEntry(next.code, user.uid, now)],
      });
      equipment.update(item.id, { currentRentalId: rental.id, updatedAt: now });
      return next.code;
    });
  }
}

export class ReturnRentalCommand {
  constructor(rentalId) { this.targetId = rentalId; }

  execute({ uow, clock, user }) {
    return uow.run(async ({ rentals, equipment }) => {
      const rental = await rentals.findById(this.targetId);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      const current = stateOf(rental.status);
      const next = current.return();
      const item = await equipment.findById(rental.equipmentId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      const now = clock();
      rentals.update(rental.id, {
        status: next.code,
        updatedAt: now,
        history: [...rental.history, historyEntry(next.code, user.uid, now)],
      });
      equipment.update(item.id, {
        currentRentalId: null,
        reservedCount: (item.reservedCount || 0) + current.reservationDelta(next),
        rentCount: (item.rentCount || 0) + 1,
        updatedAt: now,
      });
      return next.code;
    });
  }
}
