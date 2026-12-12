// 스모크 테스트가 만든 신청 정리: npm run cleanup-smoke
// 목적(purpose)이 '[smoke]'로 시작하는 신청만 삭제하고, 그 신청이 장비 카운터에 더한 값을 되돌린다.
// 스모크 테스트가 만든 물품(이름이 '[smoke]'로 시작)은 그 신청들과 함께 통째로 삭제한다.
// 사용자가 직접 만든 기록은 건드리지 않는다.
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

const { db } = FirebaseAdmin.getInstance();
const all = await db.collection('rentals').get();
const smoke = all.docs.filter((d) => String(d.get('purpose') || '').startsWith('[smoke]'));
const smokeItems = (await db.collection('equipment').get()).docs.filter((d) => String(d.get('name') || '').startsWith('[smoke]'));
if (smoke.length === 0 && smokeItems.length === 0) {
  console.log('정리할 스모크 테스트 신청 없음');
  process.exit(0);
}

const byEquipment = new Map();
for (const d of smoke) {
  const { equipmentId, status, history = [] } = d.data();
  const e = byEquipment.get(equipmentId) || { ids: [], request: 0, rent: 0, reserved: 0, rented: 0 };
  e.ids.push(d.id);
  e.request += 1;
  if (history.some((h) => h.status === 'RETURNED')) e.rent += 1;
  if (['APPROVED', 'RENTED'].includes(status)) e.reserved += 1;
  if (status === 'RENTED') e.rented += 1;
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
        rentedCount: Math.max(0, (item.rentedCount || 0) - e.rented),
      });
    }
    for (const id of e.ids) tx.delete(db.collection('rentals').doc(id));
  });
  console.log(`${equipmentId}: 신청 ${e.ids.length}건 삭제, 신청 -${e.request} 대여 -${e.rent} 예약 -${e.reserved}`);
}

for (const d of smokeItems) {
  const left = await db.collection('rentals').where('equipmentId', '==', d.id).get();
  const batch = db.batch();
  left.docs.forEach((r) => batch.delete(r.ref));
  batch.delete(d.ref);
  await batch.commit();
  console.log(`스모크 물품 ${d.id} 삭제 (남은 신청 ${left.size}건 함께 삭제)`);
}
