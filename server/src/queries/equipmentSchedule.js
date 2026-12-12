// 물품 예약 현황 조회 (읽기 전용)
// 다른 사람의 신청 문서는 Rules상 읽을 수 없으므로(개인정보), 서버가 날짜만 골라서 알려 준다.
// - booked: 승인·대여 중인 기간 (누가 빌렸는지는 포함하지 않음)
// - mine:   요청한 사용자 본인의 진행 중 신청 기간 (중복 신청 방지용)
import { fail } from '../domain/errors.js';
import { stateOf } from '../domain/rentalState.js';
import { todayKST } from '../domain/period.js';

export async function getEquipmentSchedule(uow, equipmentId, user, now = new Date()) {
  const { equipment, rentals } = uow.readOnly();
  const item = await equipment.findById(equipmentId);
  if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
  const today = todayKST(now);
  const upcoming = (await rentals.findByEquipment(equipmentId)).filter((r) => r.endDate >= today);
  const range = (r) => ({ startDate: r.startDate, endDate: r.endDate });
  const byStart = (a, b) => a.startDate.localeCompare(b.startDate);
  return {
    equipmentId,
    booked: upcoming.filter((r) => stateOf(r.status).holdsEquipment).map(range).sort(byStart),
    mine: upcoming
      .filter((r) => r.userId === user.uid && stateOf(r.status).active && !stateOf(r.status).holdsEquipment)
      .map(range).sort(byStart),
  };
}
