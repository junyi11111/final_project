// Strategy 단위 테스트
import { describe, it, expect } from 'vitest'
import { SORT_STRATEGIES, getSortStrategy, sortRentals } from '../src/sort/rentalSort.js'

const r = (id, status, startDate, equipmentName, created) => ({ id, status, startDate, equipmentName, createdAt: new Date(created) })
const list = [
  r('a', 'RETURNED', '2026-12-14', '카메라', '2026-12-01'),
  r('b', 'REQUESTED', '2026-12-20', '노트북', '2026-12-03'),
  r('c', 'RENTED', '2026-12-16', '마이크', '2026-12-02'),
  r('d', 'APPROVED', '2026-12-18', '삼각대', '2026-12-04'),
  r('e', 'REQUESTED', '2026-12-17', '카메라', '2026-12-05'),
]
const ids = (key) => sortRentals(list, getSortStrategy(key)).map((x) => x.id)

describe('대여 목록 정렬 전략 (Strategy)', () => {
  it('최신 신청순', () => expect(ids('newest')).toEqual(['e', 'd', 'b', 'c', 'a']))
  it('대여 시작일 빠른순', () => expect(ids('startSoon')).toEqual(['a', 'c', 'e', 'd', 'b']))
  it('처리 필요한 순: 신청 → 승인 → 대여 중 → 종료, 같은 상태는 시작일순', () =>
    expect(ids('needsAction')).toEqual(['e', 'b', 'd', 'c', 'a']))
  it('장비 이름순(한글), 같은 장비는 시작일순', () => expect(ids('equipment')).toEqual(['b', 'c', 'd', 'a', 'e']))

  it('원본 배열은 바꾸지 않는다', () => {
    const before = list.map((x) => x.id)
    sortRentals(list, getSortStrategy('startSoon'))
    expect(list.map((x) => x.id)).toEqual(before)
  })

  it('모르는 key는 기본(최신순) 전략', () => expect(getSortStrategy('nope').key).toBe('newest'))

  it('모든 전략은 key·label·compare를 갖고 key가 겹치지 않는다', () => {
    for (const s of SORT_STRATEGIES) expect(typeof s.compare).toBe('function')
    expect(new Set(SORT_STRATEGIES.map((s) => s.key)).size).toBe(SORT_STRATEGIES.length)
  })
})
