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

// ---- 수량(재고) 계산: 물품 하나에 여러 개가 있고, 신청 1건 = 1개 (1인 1개) ----

/** 물품의 총 수량 (수량 필드가 없던 예전 문서는 1개) */
export const quantityOf = (item) => (Number.isInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1);

const nextDay = (d) => new Date(Date.parse(d) + 86400000).toISOString().slice(0, 10);

/** start~end의 날짜 목록 (양 끝 포함) */
export function eachDay(start, end) {
  const days = [];
  for (let d = start; d <= end; d = nextDay(d)) days.push(d);
  return days;
}

/**
 * 기간 중 가장 붐비는 날과 그날 이미 나간(승인·대여 중) 수
 * @param holding 승인·대여 중인 신청들 (startDate·endDate)
 */
export function busiestDay(holding, period) {
  let best = { date: period.startDate, count: 0 };
  for (const date of eachDay(period.startDate, period.endDate)) {
    const count = holding.filter((r) => r.startDate <= date && date <= r.endDate).length;
    if (count > best.count) best = { date, count };
  }
  return best;
}

/** 수량이 모두 찬 날짜들을 연속 구간으로 묶어 반환 (from 이후만) */
export function fullRanges(holding, quantity, from) {
  const days = new Set();
  for (const r of holding) {
    for (const d of eachDay(r.startDate > from ? r.startDate : from, r.endDate)) days.add(d);
  }
  const full = [...days].sort().filter((d) => holding.filter((r) => r.startDate <= d && d <= r.endDate).length >= quantity);
  const ranges = [];
  for (const d of full) {
    const last = ranges[ranges.length - 1];
    if (last && nextDay(last.endDate) === d) last.endDate = d;
    else ranges.push({ startDate: d, endDate: d });
  }
  return ranges;
}
