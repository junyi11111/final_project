// 기간 선택 달력의 날짜 계산 (순수 함수, 'YYYY-MM-DD' 문자열, 한국 시간 기준)
// 화면 컴포넌트(DateRangePicker)와 분리해 브라우저 없이 테스트한다.

export const MAX_DAYS = 7

const toUTC = (s) => Date.UTC(+s.slice(0, 4), +s.slice(5, 7) - 1, +s.slice(8, 10))
const fromUTC = (t) => new Date(t).toISOString().slice(0, 10)

export const todayKST = (now = new Date()) => new Date(now.getTime() + 9 * 3600e3).toISOString().slice(0, 10)
export const addDays = (s, n) => fromUTC(toUTC(s) + n * 86400e3)
export const daysBetween = (a, b) => Math.round((toUTC(b) - toUTC(a)) / 86400e3) + 1
const inRange = (d, r) => r.startDate <= d && d <= r.endDate

/** 해당 월의 달력 칸: 주(7칸) 배열, 빈 칸은 null. 일요일 시작 */
export function monthGrid(year, month) {
  const first = new Date(Date.UTC(year, month, 1))
  const days = new Date(Date.UTC(year, month + 1, 0)).getUTCDate()
  const cells = Array(first.getUTCDay()).fill(null)
  for (let d = 1; d <= days; d++) cells.push(fromUTC(Date.UTC(year, month, d)))
  while (cells.length % 7) cells.push(null)
  const weeks = []
  for (let i = 0; i < cells.length; i += 7) weeks.push(cells.slice(i, i + 7))
  return weeks
}

/** 날짜 상태: past(지난 날) · booked(남은 수량 없음 = 마감) · mine(내 진행 중 신청) · free */
export function dayStatus(date, { today, booked = [], mine = [] }) {
  if (date < today) return 'past'
  if (booked.some((r) => inRange(date, r))) return 'booked'
  if (mine.some((r) => inRange(date, r))) return 'mine'
  return 'free'
}

/** 시작~종료 범위를 선택할 수 있는지 (중간에 막힌 날이 있거나 7일 초과면 불가) */
export function checkRange(start, end, ctx, maxDays = MAX_DAYS) {
  if (end < start) return { ok: false, reason: '종료일은 시작일보다 빠를 수 없습니다.' }
  if (daysBetween(start, end) > maxDays) return { ok: false, reason: `대여 기간은 최대 ${maxDays}일입니다.` }
  for (let d = start; d <= end; d = addDays(d, 1)) {
    const st = dayStatus(d, ctx)
    if (st === 'booked') return { ok: false, reason: `${d}은(는) 남은 수량이 없습니다.` }
    if (st === 'mine') return { ok: false, reason: `${d}에 이미 진행 중인 내 신청이 있습니다. (1인 1개)` }
    if (st === 'past') return { ok: false, reason: '지난 날짜는 선택할 수 없습니다.' }
  }
  return { ok: true }
}

/**
 * 날짜를 눌렀을 때 다음 선택 상태
 * - 선택이 없거나 이미 기간이 정해져 있으면: 새 시작일
 * - 시작일만 있으면: 가능한 범위면 종료일, 아니면 그 날짜를 새 시작일로 (이유 함께 반환)
 */
export function nextSelection({ startDate, endDate }, date, ctx) {
  if (dayStatus(date, ctx) !== 'free') return { startDate, endDate, reason: '선택할 수 없는 날짜입니다.' }
  if (!startDate || (startDate && endDate)) return { startDate: date, endDate: '' }
  const check = checkRange(startDate, date, ctx)
  if (check.ok) return { startDate, endDate: date }
  return { startDate: date, endDate: '', reason: date < startDate ? undefined : check.reason }
}
