// 스모크 테스트가 만든 신청 정리: npm run cleanup-smoke
// 목적(purpose)이 '[smoke]'로 시작하는 신청만 삭제하고, 그 신청이 장비 카운터에 더한 값을 되돌린다.
// 사용자가 직접 만든 기록은 건드리지 않는다.
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

const { db } = FirebaseAdmin.getInstance();
const all = await db.collection('rentals').get();
const smoke = all.docs.filter((d) => String(d.get('purpose') || '').startsWith('[smoke]'));
if (smoke.length === 0) {
  console.log('정리할 스모크 테스트 신청 없음');
  process.exit(0);
}

const byEquipment = new Map();
for (const d of smoke) {
  const { equipmentId, status, history = [] } = d.data();
  const e = byEquipment.get(equipmentId) || { ids: [], request: 0, rent: 0, reserved: 0, current: [] };
  e.ids.push(d.id);
  e.request += 1;
  if (history.some((h) => h.status === 'RETURNED')) e.rent += 1;
  if (['APPROVED', 'RENTED'].includes(status)) e.reserved += 1;
  if (status === 'RENTED') e.current.push(d.id);
  byEquipment.set(equipmentId, e);
}

for (const [equipmentId, e] of byEquipment) {
  await db.runTransaction(async (tx) => {
    const ref = db.collection('equipment').doc(equipmentId);
    const snap = await tx.get(ref);
    if (snap.exists) {
      const item = snap.data();
      tx.update(ref, {
        requestCount: Math.max(0, (item.requestCount || 0) - e.request),
        rentCount: Math.max(0, (item.rentCount || 0) - e.rent),
        reservedCount: Math.max(0, (item.reservedCount || 0) - e.reserved),
        ...(e.current.includes(item.currentRentalId) ? { currentRentalId: null } : {}),
      });
    }
    for (const id of e.ids) tx.delete(db.collection('rentals').doc(id));
  });
  console.log(`${equipmentId}: 신청 ${e.ids.length}건 삭제, 신청 -${e.request} 대여 -${e.rent} 예약 -${e.reserved}`);
}
