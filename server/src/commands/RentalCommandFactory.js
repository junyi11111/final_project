// [Factory 패턴] URL의 동작 이름(approve, cancel …) → 상태 변경 명령 객체
// 동작마다 "관리자 전용인가 / 추가 입력 확인 / 어떤 명령을 만드는가"를 표 하나로 관리한다.
// 라우트는 이 팩토리에 묻기만 하므로, 새 동작은 표에 한 줄을 추가하면 된다.
import { fail } from '../domain/errors.js';
import {
  ApproveRentalCommand, RejectRentalCommand, CancelRentalCommand, PickupRentalCommand, ReturnRentalCommand,
} from './rentalCommands.js';

const ACTIONS = {
  approve: { adminOnly: true, create: (id) => new ApproveRentalCommand(id) },
  reject: {
    adminOnly: true,
    create: (id, body) => {
      const reason = typeof body?.reason === 'string' ? body.reason.trim() : '';
      if (!reason) throw fail(400, 'INVALID_INPUT', '거절 사유를 입력해 주세요.');
      return new RejectRentalCommand(id, reason);
    },
  },
  cancel: { adminOnly: false, create: (id) => new CancelRentalCommand(id) }, // 본인 확인은 명령 안에서
  pickup: { adminOnly: true, create: (id) => new PickupRentalCommand(id) },
  return: { adminOnly: true, create: (id) => new ReturnRentalCommand(id) },
};

export const RentalCommandFactory = {
  supports: (action) => Object.hasOwn(ACTIONS, action),
  isAdminOnly: (action) => ACTIONS[action].adminOnly,
  /** @returns 상태 변경 명령. 입력이 잘못되면 400 */
  create: (action, rentalId, body) => ACTIONS[action].create(rentalId, body),
  actions: () => Object.keys(ACTIONS),
};
