// [Command 패턴] 대여 처리 동작 하나하나를 명령 객체로 표현한다.
// 각 명령은 필요한 값(대상 id, 입력)을 생성자에서 받고, execute(context)로 실행된다.
// context = { uow, clock, user } 는 CommandBus(Invoker)가 넣어 준다. HTTP(req/res)는 전혀 모른다.
import { fail } from '../domain/errors.js';
import { stateOf } from '../domain/rentalState.js';
import { overlaps } from '../domain/period.js';
import { RentalTransitionCommand, loadEquipment } from './RentalTransitionCommand.js';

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

      const period = { startDate, endDate };
      const sameEquipment = await rentals.findByEquipment(equipmentId);
      // 1) 다른 사람이든 본인이든, 이미 승인·대여 중인 기간과 겹치면 신청 단계에서 거절
      const booked = sameEquipment.find((r) => stateOf(r.status).holdsEquipment && overlaps(r, period));
      if (booked)
        throw fail(409, 'PERIOD_UNAVAILABLE', `이미 대여·예약된 기간입니다. (${booked.startDate}~${booked.endDate})`);
      // 2) 본인의 진행 중 신청과 겹치면 중복 신청
      const mine = sameEquipment.find((r) => r.userId === user.uid && stateOf(r.status).active && overlaps(r, period));
      if (mine) throw fail(409, 'DUPLICATE_REQUEST', '같은 장비에 기간이 겹치는 신청이 이미 진행 중입니다.');

      const now = clock();
      const initial = stateOf('REQUESTED');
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

// ---- 상태 변경 명령: 공통 골격(RentalTransitionCommand)의 훅만 재정의한다 ----

export class ApproveRentalCommand extends RentalTransitionCommand {
  transition(current) { return current.approve(); }

  loadRelated(repos, rental) { return loadEquipment(repos, rental, { inactiveAs409: true }); }

  async check(repos, rental) {
    const same = await repos.rentals.findByEquipment(rental.equipmentId);
    const conflict = same.find((r) => r.id !== rental.id
      && stateOf(r.status).holdsEquipment && overlaps(r, rental));
    if (conflict)
      throw fail(409, 'PERIOD_CONFLICT', `같은 장비의 승인된 대여(${conflict.startDate}~${conflict.endDate})와 기간이 겹칩니다.`);
  }

  updateRelated(repos, { related: item, current, next, now }) {
    repos.equipment.update(item.id, { reservedCount: (item.reservedCount || 0) + current.reservationDelta(next), updatedAt: now });
  }
}

export class RejectRentalCommand extends RentalTransitionCommand {
  constructor(rentalId, reason) {
    super(rentalId);
    this.reason = reason;
  }

  transition(current) { return current.reject(); }

  extraFields() { return { rejectReason: this.reason.slice(0, 200) }; }
}

export class CancelRentalCommand extends RentalTransitionCommand {
  authorize(rental, user) {
    if (rental.userId !== user.uid) throw fail(403, 'FORBIDDEN', '본인의 신청만 취소할 수 있습니다.');
  }

  transition(current) { return current.cancel(); }

  // 예약 수가 바뀌는 경우(승인 상태에서 취소)에만 장비 문서를 읽고 갱신한다
  loadRelated(repos, rental, current, next) {
    return current.reservationDelta(next) !== 0 ? repos.equipment.findById(rental.equipmentId) : null;
  }

  updateRelated(repos, { related: item, current, next, now }) {
    if (item) repos.equipment.update(item.id, { reservedCount: (item.reservedCount || 0) + current.reservationDelta(next), updatedAt: now });
  }
}

export class PickupRentalCommand extends RentalTransitionCommand {
  transition(current) { return current.pickup(); }

  loadRelated(repos, rental) { return loadEquipment(repos, rental); }

  check(repos, rental, item) {
    if (item.currentRentalId) throw fail(409, 'EQUIPMENT_IN_USE', '이전 대여가 아직 반납되지 않았습니다.');
  }

  updateRelated(repos, { related: item, rental, now }) {
    repos.equipment.update(item.id, { currentRentalId: rental.id, updatedAt: now });
  }
}

export class ReturnRentalCommand extends RentalTransitionCommand {
  transition(current) { return current.return(); }

  loadRelated(repos, rental) { return loadEquipment(repos, rental); }

  updateRelated(repos, { related: item, current, next, now }) {
    repos.equipment.update(item.id, {
      currentRentalId: null,
      reservedCount: (item.reservedCount || 0) + current.reservationDelta(next),
      rentCount: (item.rentCount || 0) + 1,
      updatedAt: now,
    });
  }
}
