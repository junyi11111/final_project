// State 패턴 단위 테스트: 상태 × 동작 전체 표를 검사한다
import { describe, it, expect } from 'vitest';
import { stateOf, RentalState } from '../../src/domain/rentalState.js';

const ACTIONS = ['approve', 'reject', 'cancel', 'pickup', 'return'];
// 허용 전이표 (보고서의 상태전이도와 동일)
const ALLOWED = {
  REQUESTED: { approve: 'APPROVED', reject: 'REJECTED', cancel: 'CANCELLED' },
  APPROVED: { cancel: 'CANCELLED', pickup: 'RENTED' },
  RENTED: { return: 'RETURNED' },
  RETURNED: {},
  CANCELLED: {},
  REJECTED: {},
};

describe('대여 상태 전이표 (State)', () => {
  for (const [code, allowed] of Object.entries(ALLOWED)) {
    for (const action of ACTIONS) {
      const expected = allowed[action];
      it(`${code} --${action}--> ${expected ?? '거절(409)'}`, () => {
        const state = stateOf(code);
        if (expected) {
          expect(state[action]().code).toBe(expected);
        } else {
          let error;
          try { state[action](); } catch (e) { error = e; }
          expect(error?.status).toBe(409);
          expect(error.code).toBe('INVALID_STATE');
          expect(error.message).toContain(`현재: ${code}`);
        }
      });
    }
  }
});

describe('상태 속성', () => {
  it('진행 중(active)인 상태는 신청·승인·대여 중', () => {
    const active = Object.keys(ALLOWED).filter((c) => stateOf(c).active);
    expect(active).toEqual(['REQUESTED', 'APPROVED', 'RENTED']);
  });

  it('장비 기간을 점유하는 상태는 승인·대여 중', () => {
    const holds = Object.keys(ALLOWED).filter((c) => stateOf(c).holdsEquipment);
    expect(holds).toEqual(['APPROVED', 'RENTED']);
  });

  it('예약 수 변화: 승인 +1, 승인 취소 -1, 수령 0, 반납 -1, 신청 취소·거절 0', () => {
    const delta = (from, action) => stateOf(from).reservationDelta(stateOf(from)[action]());
    expect(delta('REQUESTED', 'approve')).toBe(1);
    expect(delta('APPROVED', 'cancel')).toBe(-1);
    expect(delta('APPROVED', 'pickup')).toBe(0);
    expect(delta('RENTED', 'return')).toBe(-1);
    expect(delta('REQUESTED', 'cancel')).toBe(0);
    expect(delta('REQUESTED', 'reject')).toBe(0);
  });

  it('알 수 없는 상태 코드는 오류', () => {
    expect(() => stateOf('LOST')).toThrow(/알 수 없는/);
  });

  it('모든 상태는 RentalState를 상속한다', () => {
    for (const code of Object.keys(ALLOWED)) expect(stateOf(code)).toBeInstanceOf(RentalState);
  });
});
