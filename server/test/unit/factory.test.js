// Factory 단위 테스트
import { describe, it, expect } from 'vitest';
import { RentalStateFactory, RentalState, stateOf } from '../../src/domain/rentalState.js';
import { RentalCommandFactory } from '../../src/commands/RentalCommandFactory.js';
import {
  ApproveRentalCommand, RejectRentalCommand, CancelRentalCommand, PickupRentalCommand, ReturnRentalCommand,
} from '../../src/commands/rentalCommands.js';

describe('RentalStateFactory', () => {
  it('등록된 6개 상태를 코드로 만든다', () => {
    expect(RentalStateFactory.codes()).toEqual(['REQUESTED', 'APPROVED', 'RENTED', 'RETURNED', 'CANCELLED', 'REJECTED']);
    for (const code of RentalStateFactory.codes()) expect(RentalStateFactory.create(code).code).toBe(code);
  });

  it('상태 객체는 코드마다 하나만 만들어 재사용한다', () => {
    expect(stateOf('APPROVED')).toBe(stateOf('APPROVED'));
    expect(stateOf('REQUESTED').approve()).toBe(stateOf('APPROVED'));
  });

  it('팩토리 코드를 고치지 않고 새 상태를 등록할 수 있다', () => {
    class OverdueTestState extends RentalState {
      static code = 'OVERDUE_TEST';
      static active = true;
      static holdsEquipment = true;
      return() { return stateOf('RETURNED'); }
    }
    RentalStateFactory.register(OverdueTestState);
    const overdue = stateOf('OVERDUE_TEST');
    expect(overdue.return().code).toBe('RETURNED');
    expect(overdue.reservationDelta(overdue.return())).toBe(-1);
    expect(() => overdue.approve()).toThrow(/신청 상태에서만/);
  });

  it('같은 코드 중복 등록·RentalState가 아닌 클래스·모르는 코드는 오류', () => {
    class Dup extends RentalState { static code = 'APPROVED'; }
    expect(() => RentalStateFactory.register(Dup)).toThrow(/이미 등록/);
    expect(() => RentalStateFactory.register(class NotState { static code = 'X'; })).toThrow(/RentalState가 아닙니다/);
    expect(() => stateOf('LOST')).toThrow(/알 수 없는/);
  });
});

describe('RentalCommandFactory', () => {
  it.each([
    ['approve', ApproveRentalCommand, true],
    ['cancel', CancelRentalCommand, false],
    ['pickup', PickupRentalCommand, true],
    ['return', ReturnRentalCommand, true],
  ])('%s → 명령 클래스, 관리자 전용 여부', (action, Cls, adminOnly) => {
    expect(RentalCommandFactory.supports(action)).toBe(true);
    expect(RentalCommandFactory.isAdminOnly(action)).toBe(adminOnly);
    const cmd = RentalCommandFactory.create(action, 'r1', {});
    expect(cmd).toBeInstanceOf(Cls);
    expect(cmd.targetId).toBe('r1');
  });

  it('reject는 사유를 확인하고 공백을 다듬는다', () => {
    const cmd = RentalCommandFactory.create('reject', 'r1', { reason: '  기간 중복  ' });
    expect(cmd).toBeInstanceOf(RejectRentalCommand);
    expect(cmd.reason).toBe('기간 중복');
    expect(() => RentalCommandFactory.create('reject', 'r1', { reason: ' ' })).toThrow(expect.objectContaining({ status: 400 }));
  });

  it('모르는 동작·Object 기본 속성 이름은 지원하지 않는다', () => {
    expect(RentalCommandFactory.supports('delete')).toBe(false);
    expect(RentalCommandFactory.supports('toString')).toBe(false);
    expect(RentalCommandFactory.supports('__proto__')).toBe(false);
  });
});
