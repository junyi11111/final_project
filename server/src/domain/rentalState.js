// [State 패턴] 대여 상태마다 허용하는 동작을 상태 객체가 직접 결정한다.
//
//   REQUESTED ─approve→ APPROVED ─pickup→ RENTED ─return→ RETURNED
//       │ reject→ REJECTED   │
//       └ cancel→ CANCELLED ←┘ cancel          (RETURNED·REJECTED·CANCELLED: 종료 상태)
//
// 기본 클래스는 모든 동작을 거절하고, 각 상태는 허용하는 동작만 재정의한다.
// 따라서 종료 상태에 새 동작을 실수로 허용할 수 없고, 새 상태를 추가해도 라우트 코드는 바뀌지 않는다.
import { fail } from './errors.js';

export class RentalState {
  /** 상태 코드 (Firestore에 저장되는 값) */
  static code = '';
  /** 화면·메시지용 이름 */
  static label = '';
  /** 아직 끝나지 않은 신청인가 (같은 사용자의 중복 신청 검사에 사용) */
  static active = false;
  /** 장비 기간을 점유하는가 (승인 시 기간 겹침 검사·예약 수 계산에 사용) */
  static holdsEquipment = false;

  get code() { return this.constructor.code; }
  get label() { return this.constructor.label; }
  get active() { return this.constructor.active; }
  get holdsEquipment() { return this.constructor.holdsEquipment; }

  #reject(rule) {
    return fail(409, 'INVALID_STATE', `${rule} (현재: ${this.code})`);
  }

  // 허용하지 않는 동작의 기본 동작: 거절. 다음 상태 객체를 반환하는 것이 허용을 뜻한다.
  approve() { throw this.#reject('신청 상태에서만 승인할 수 있습니다.'); }
  reject() { throw this.#reject('신청 상태에서만 거절할 수 있습니다.'); }
  cancel() { throw this.#reject('대여 시작 전(신청·승인 상태)에만 취소할 수 있습니다.'); }
  pickup() { throw this.#reject('승인 상태에서만 수령 처리할 수 있습니다.'); }
  return() { throw this.#reject('대여 중인 건만 반납 처리할 수 있습니다.'); }

  /** 이 상태에서 next 상태로 바뀔 때 장비 예약 수 변화량 (+1, 0, -1) */
  reservationDelta(next) {
    return Number(next.holdsEquipment) - Number(this.holdsEquipment);
  }
}

export class RequestedState extends RentalState {
  static code = 'REQUESTED';
  static label = '신청';
  static active = true;
  approve() { return new ApprovedState(); }
  reject() { return new RejectedState(); }
  cancel() { return new CancelledState(); }
}

export class ApprovedState extends RentalState {
  static code = 'APPROVED';
  static label = '승인';
  static active = true;
  static holdsEquipment = true;
  cancel() { return new CancelledState(); }
  pickup() { return new RentedState(); }
}

export class RentedState extends RentalState {
  static code = 'RENTED';
  static label = '대여 중';
  static active = true;
  static holdsEquipment = true;
  return() { return new ReturnedState(); }
}

// 종료 상태: 모든 동작을 기본 클래스가 거절한다
export class ReturnedState extends RentalState {
  static code = 'RETURNED';
  static label = '반납 완료';
}

export class CancelledState extends RentalState {
  static code = 'CANCELLED';
  static label = '취소';
}

export class RejectedState extends RentalState {
  static code = 'REJECTED';
  static label = '거절';
}

const STATES = [RequestedState, ApprovedState, RentedState, ReturnedState, CancelledState, RejectedState];

/** 저장된 상태 코드 → 상태 객체 */
export function stateOf(code) {
  const State = STATES.find((S) => S.code === code);
  if (!State) throw new Error(`알 수 없는 대여 상태: ${code}`);
  return new State();
}
