// 시연용 장비 데이터 입력: npm run seed (이미 같은 id가 있으면 건너뜀)
import { Timestamp } from 'firebase-admin/firestore';
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

const { db } = FirebaseAdmin.getInstance();

// [id, 이름, 분류, 설명, 수량]
const ITEMS = [
  ['umbrella-01', '장우산', '생활', '갑자기 비가 올 때 쓰는 큰 장우산', 5],
  ['powerbank-01', '보조배터리', '전자기기', '10,000mAh, USB-C 케이블 포함', 4],
  ['watch-01', '손목시계', '생활', '시험·행사 때 시간 확인용 아날로그 시계', 3],
  ['basketball-01', '농구공', '스포츠', '7호 공식 규격', 3],
  ['soccer-01', '축구공', '스포츠', '5호 공식 규격', 3],
  ['calculator-01', '공학용 계산기', '학습', '시험에 쓸 수 있는 공학용 계산기', 5],
  ['mat-01', '돗자리', '야외', '4~5인용 체크무늬 돗자리', 2],
];

for (const [id, name, category, description, quantity] of ITEMS) {
  const ref = db.collection('equipment').doc(id);
  const now = Timestamp.now();
  const created = await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    tx.create(ref, {
      name, category, description, imageUrl: `/images/equipment/${id}.webp`, active: true, quantity,
      requestCount: 0, reservedCount: 0, rentCount: 0, rentedCount: 0,
      createdAt: now, updatedAt: now,
    });
    return true;
  });
  console.log(`${created ? 'created' : 'skipped'} ${id} ${name}`);
}
