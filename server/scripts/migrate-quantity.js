// 수량 기능 도입용 1회 변환: npm run migrate-quantity
// - quantity가 없는 물품에 기본 수량 입력 (seed.js의 수량, 목록에 없는 물품은 1개). 이미 있으면 유지
// - rentedCount = 실제 '대여 중'(RENTED) 신청 수로 계산
// - 예전 필드 currentRentalId 삭제
// 여러 번 실행해도 결과가 같다.
import { FieldValue } from 'firebase-admin/firestore';
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

const DEFAULT_QTY = {
  'umbrella-01': 5, 'powerbank-01': 4, 'watch-01': 3, 'basketball-01': 3,
  'soccer-01': 3, 'calculator-01': 5, 'mat-01': 2,
};

const { db } = FirebaseAdmin.getInstance();
const equipment = await db.collection('equipment').get();
const rented = await db.collection('rentals').where('status', '==', 'RENTED').get();
const rentedBy = {};
for (const d of rented.docs) rentedBy[d.get('equipmentId')] = (rentedBy[d.get('equipmentId')] || 0) + 1;

for (const doc of equipment.docs) {
  const data = doc.data();
  const quantity = Number.isInteger(data.quantity) ? data.quantity : (DEFAULT_QTY[doc.id] ?? 1);
  const rentedCount = rentedBy[doc.id] || 0;
  await doc.ref.update({ quantity, rentedCount, currentRentalId: FieldValue.delete() });
  console.log(`${doc.id} ${data.name}: 수량 ${quantity}, 대여 중 ${rentedCount}`);
}
