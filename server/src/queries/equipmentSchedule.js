// 물품 예약 현황 조회 (읽기 전용)
// 다른 사람의 신청 문서는 Rules상 읽을 수 없으므로(개인정보), 서버가 날짜만 골라서 알려 준다.
// - quantity: 총 수량
// - full:   승인·대여 중인 수가 총 수량에 닿아 남은 수량이 없는 날짜 구간 (누가 빌렸는지는 포함하지 않음)
// - mine:   요청한 사용자 본인의 진행 중(신청·승인·대여 중) 신청 기간 — 1인 1개라 같은 날 다시 신청 불가
import { fail } from '../domain/errors.js';
import { stateOf } from '../domain/rentalState.js';
import { todayKST, quantityOf, fullRanges } from '../domain/period.js';

export async function getEquipmentSchedule(uow, equipmentId, user, now = new Date()) {
  const { equipment, rentals } = uow.readOnly();
  const item = await equipment.findById(equipmentId);
  if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
  const today = todayKST(now);
  const upcoming = (await rentals.findByEquipment(equipmentId)).filter((r) => r.endDate >= today);
  const range = (r) => ({ startDate: r.startDate, endDate: r.endDate });
  const byStart = (a, b) => a.startDate.localeCompare(b.startDate);
  const quantity = quantityOf(item);
  const holding = upcoming.filter((r) => stateOf(r.status).holdsEquipment);
  return {
    equipmentId,
    quantity,
    full: fullRanges(holding, quantity, today),
    mine: upcoming
      .filter((r) => r.userId === user.uid && stateOf(r.status).active)
      .map(range).sort(byStart),
  };
}
