// 남은 수량: 승인(예약)되면 수령 전이라도 줄어든다
import { describe, it, expect } from 'vitest'
import { remainingOf, remainingLabel, totalOf } from '../src/equipment/stock.js'

describe('남은 수량', () => {
  it('승인·대여 중 건수(reservedCount)만큼 줄어든다 — 수령 여부와 무관', () => {
    expect(remainingOf({ quantity: 3, reservedCount: 0, rentedCount: 0 })).toBe(3)
    expect(remainingOf({ quantity: 3, reservedCount: 1, rentedCount: 0 })).toBe(2) // 승인만 됨
    expect(remainingOf({ quantity: 3, reservedCount: 2, rentedCount: 1 })).toBe(1) // 승인 1 + 대여 중 1
  })

  it('0 미만으로 내려가지 않고, 수량 없는 예전 문서는 1개', () => {
    expect(remainingOf({ quantity: 2, reservedCount: 5 })).toBe(0)
    expect(totalOf({})).toBe(1)
    expect(remainingOf({})).toBe(1)
  })

  it('표시 문구', () => {
    expect(remainingLabel({ quantity: 5, reservedCount: 2 })).toBe('남은 수량 3 / 5')
    expect(remainingLabel({ quantity: 2, reservedCount: 2 })).toBe('모두 예약·대여 중 (0 / 2)')
  })
})
