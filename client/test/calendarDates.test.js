// 기간 선택 달력 날짜 계산 테스트
import { describe, it, expect } from 'vitest'
import { monthGrid, dayStatus, checkRange, nextSelection, addDays, daysBetween } from '../src/calendar/dates.js'

const ctx = {
  today: '2026-12-14',
  booked: [{ startDate: '2026-12-18', endDate: '2026-12-19' }], // 남은 수량 없는 날
  mine: [{ startDate: '2026-12-24', endDate: '2026-12-24' }],
}

describe('달력 날짜 계산', () => {
  it('2026년 12월 달력: 화요일 시작, 31일, 주 5개', () => {
    const weeks = monthGrid(2026, 11)
    expect(weeks).toHaveLength(5)
    expect(weeks[0].slice(0, 3)).toEqual([null, null, '2026-12-01'])
    expect(weeks.flat().filter(Boolean)).toHaveLength(31)
  })

  it('날짜 계산: 월·연 넘김, 양 끝 포함 일수', () => {
    expect(addDays('2026-12-31', 1)).toBe('2027-01-01')
    expect(daysBetween('2026-12-28', '2027-01-03')).toBe(7)
  })

  it.each([
    ['2026-12-13', 'past'], ['2026-12-14', 'free'], ['2026-12-18', 'booked'],
    ['2026-12-19', 'booked'], ['2026-12-20', 'free'], ['2026-12-24', 'mine'],
  ])('%s → %s', (d, st) => expect(dayStatus(d, ctx)).toBe(st))

  it('범위 검사: 예약일을 가로지르거나 7일 초과·역순이면 불가', () => {
    expect(checkRange('2026-12-15', '2026-12-17', ctx).ok).toBe(true)
    expect(checkRange('2026-12-16', '2026-12-20', ctx).reason).toContain('2026-12-18')
    expect(checkRange('2026-12-20', '2026-12-25', ctx).reason).toContain('2026-12-24')
    expect(checkRange('2027-01-01', '2027-01-08', ctx).reason).toContain('최대 7일')
    expect(checkRange('2026-12-17', '2026-12-15', ctx).ok).toBe(false)
  })

  it('선택 흐름: 시작 → 종료, 다시 누르면 새 시작, 막힌 범위는 그 날짜가 새 시작', () => {
    let s = nextSelection({ startDate: '', endDate: '' }, '2026-12-15', ctx)
    expect(s).toEqual({ startDate: '2026-12-15', endDate: '' })
    s = nextSelection(s, '2026-12-17', ctx)
    expect(s).toEqual({ startDate: '2026-12-15', endDate: '2026-12-17' })
    s = nextSelection(s, '2026-12-21', ctx)
    expect(s).toEqual({ startDate: '2026-12-21', endDate: '' })
    s = nextSelection({ startDate: '2026-12-16', endDate: '' }, '2026-12-21', ctx)
    expect(s.startDate).toBe('2026-12-21')
    expect(s.reason).toContain('2026-12-18')
  })

  it('예약된 날짜·지난 날짜는 눌러도 선택되지 않는다', () => {
    const cur = { startDate: '2026-12-15', endDate: '' }
    expect(nextSelection(cur, '2026-12-18', ctx)).toMatchObject({ ...cur, reason: '선택할 수 없는 날짜입니다.' })
    expect(nextSelection(cur, '2026-12-10', ctx).startDate).toBe('2026-12-15')
  })
})
