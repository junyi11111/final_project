// 수량 계산 순수 함수
import { describe, it, expect } from 'vitest';
import { busiestDay, fullRanges, eachDay, quantityOf } from '../../src/domain/period.js';

const r = (startDate, endDate) => ({ startDate, endDate });

describe('수량 계산', () => {
  it('수량 필드가 없거나 잘못되면 1개', () => {
    expect(quantityOf({})).toBe(1);
    expect(quantityOf({ quantity: 0 })).toBe(1);
    expect(quantityOf({ quantity: 3 })).toBe(3);
  });

  it('날짜 목록: 월말을 넘어간다', () => {
    expect(eachDay('2026-12-30', '2027-01-02')).toEqual(['2026-12-30', '2026-12-31', '2027-01-01', '2027-01-02']);
  });

  it('가장 붐비는 날', () => {
    const holding = [r('2026-12-20', '2026-12-22'), r('2026-12-22', '2026-12-24'), r('2026-12-22', '2026-12-22')];
    expect(busiestDay(holding, r('2026-12-19', '2026-12-25'))).toEqual({ date: '2026-12-22', count: 3 });
    expect(busiestDay(holding, r('2026-12-25', '2026-12-26'))).toEqual({ date: '2026-12-25', count: 0 });
  });

  it('남은 수량이 없는 날을 연속 구간으로 묶고, 오늘 이전은 뺀다', () => {
    const holding = [r('2026-12-10', '2026-12-16'), r('2026-12-14', '2026-12-18'), r('2026-12-20', '2026-12-20')];
    expect(fullRanges(holding, 2, '2026-12-15')).toEqual([r('2026-12-15', '2026-12-16')]);
    expect(fullRanges(holding, 1, '2026-12-15')).toEqual([r('2026-12-15', '2026-12-18'), r('2026-12-20', '2026-12-20')]);
  });
});
