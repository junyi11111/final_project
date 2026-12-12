// 물품 남은 수량 계산 (순수 함수)
// reservedCount = 승인(APPROVED) + 대여 중(RENTED) 건수. 서버가 승인 시 +1, 승인 취소·반납 시 −1 한다.
// → 관리자가 승인하는 순간 남은 수량이 줄어든다 (수령 전이라도). 신청만 한 건은 거절될 수 있어 빼지 않는다.

export const totalOf = (item) => (Number.isInteger(item?.quantity) && item.quantity > 0 ? item.quantity : 1)

export const remainingOf = (item) => Math.max(0, totalOf(item) - (item?.reservedCount || 0))

export function remainingLabel(item) {
  const total = totalOf(item)
  const left = remainingOf(item)
  return left === 0 ? `모두 예약·대여 중 (0 / ${total})` : `남은 수량 ${left} / ${total}`
}
