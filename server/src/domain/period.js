// 대여 기간 관련 순수 함수 (날짜는 'YYYY-MM-DD' 문자열, 한국 시간 기준)

export const MAX_DAYS = 7;

export function todayKST(now = new Date()) {
  return new Date(now.getTime() + 9 * 3600 * 1000).toISOString().slice(0, 10);
}

/** 시작일과 종료일을 모두 포함한 일수 */
export function daysBetween(start, end) {
  return Math.round((Date.parse(end) - Date.parse(start)) / 86400000) + 1;
}

/** 양 끝 날짜를 포함하는 기간 겹침 검사 */
export function overlaps(a, b) {
  return a.startDate <= b.endDate && b.startDate <= a.endDate;
}
