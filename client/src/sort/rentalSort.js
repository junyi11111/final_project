// [Strategy 패턴] 대여 목록 정렬 방식
// 정렬 기준마다 { key, label, compare } 전략 객체를 두고, 화면은 고른 전략으로 정렬만 실행한다.
// 새 기준은 배열에 전략 하나를 추가하면 되고, 화면 코드는 바뀌지 않는다.
import { newestFirst } from '../adapters/firebase'

const byStartDate = (a, b) => a.startDate.localeCompare(b.startDate)

// 처리가 필요한 순서: 신청(승인 대기) → 승인(수령 대기) → 대여 중(반납 대기) → 종료된 건
const ACTION_ORDER = { REQUESTED: 0, APPROVED: 1, RENTED: 2 }
const actionRank = (r) => ACTION_ORDER[r.status] ?? 9

export const SORT_STRATEGIES = [
  { key: 'newest', label: '최신 신청순', compare: newestFirst },
  { key: 'startSoon', label: '대여 시작일 빠른순', compare: (a, b) => byStartDate(a, b) || newestFirst(a, b) },
  { key: 'needsAction', label: '처리 필요한 순', compare: (a, b) => actionRank(a) - actionRank(b) || byStartDate(a, b) },
  { key: 'equipment', label: '장비 이름순', compare: (a, b) => a.equipmentName.localeCompare(b.equipmentName, 'ko') || byStartDate(a, b) },
]

export const DEFAULT_SORT = 'newest'

/** key → 전략 (모르는 key면 기본 전략) */
export function getSortStrategy(key) {
  return SORT_STRATEGIES.find((s) => s.key === key) ?? SORT_STRATEGIES[0]
}

/** 원본을 바꾸지 않고 정렬한 새 배열 */
export function sortRentals(list, strategy) {
  return [...list].sort(strategy.compare)
}
