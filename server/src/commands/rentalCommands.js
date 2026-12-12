// [Command 패턴] 대여 처리 동작 하나하나를 명령 객체로 표현한다.
// 각 명령은 필요한 값(대상 id, 입력)을 생성자에서 받고, execute(context)로 실행된다.
// context = { uow, clock, user } 는 CommandBus(Invoker)가 넣어 준다. HTTP(req/res)는 전혀 모른다.
import { fail } from '../domain/errors.js';
import { stateOf } from '../domain/rentalState.js';
import { overlaps, busiestDay, quantityOf } from '../domain/period.js';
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
      // 1) 기간 중 하루라도 수량이 모두 승인·대여 중이면 신청 단계에서 거절
      const quantity = quantityOf(item);
      const peak = busiestDay(sameEquipment.filter((r) => stateOf(r.status).holdsEquipment), period);
      if (peak.count >= quantity)
        throw fail(409, 'PERIOD_UNAVAILABLE', `${peak.date}은(는) 남은 수량이 없습니다. (총 ${quantity}개 모두 대여·예약됨)`);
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

  // 기간 중 하루라도 이미 승인·대여 중인 수가 총 수량에 닿으면 승인 불가
  async check(repos, rental, item) {
    const same = await repos.rentals.findByEquipment(rental.equipmentId);
    const holding = same.filter((r) => r.id !== rental.id && stateOf(r.status).holdsEquipment);
    const quantity = quantityOf(item);
    const peak = busiestDay(holding, rental);
    if (peak.count >= quantity)
      throw fail(409, 'PERIOD_CONFLICT', `${peak.date}에 남은 수량이 없습니다. (총 ${quantity}개 모두 승인·대여 중)`);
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

  // 실물이 남아 있어야 내줄 수 있다 (이전 대여가 늦게 반납되는 경우)
  check(repos, rental, item) {
    const quantity = quantityOf(item);
    if ((item.rentedCount || 0) >= quantity)
      throw fail(409, 'EQUIPMENT_IN_USE', `모든 수량이 대여 중입니다. (${item.rentedCount}/${quantity}) 반납 후 수령 처리해 주세요.`);
  }

  updateRelated(repos, { related: item, now }) {
    repos.equipment.update(item.id, { rentedCount: (item.rentedCount || 0) + 1, updatedAt: now });
  }
}

export class ReturnRentalCommand extends RentalTransitionCommand {
  transition(current) { return current.return(); }

  loadRelated(repos, rental) { return loadEquipment(repos, rental); }

  updateRelated(repos, { related: item, current, next, now }) {
    repos.equipment.update(item.id, {
      rentedCount: Math.max(0, (item.rentedCount || 0) - 1),
      reservedCount: (item.reservedCount || 0) + current.reservationDelta(next),
      rentCount: (item.rentCount || 0) + 1,
      updatedAt: now,
    });
  }
}
