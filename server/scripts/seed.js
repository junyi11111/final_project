// 시연용 장비 데이터 입력: npm run seed (이미 같은 id가 있으면 건너뜀)
import { initializeApp, applicationDefault } from 'firebase-admin/app';
import { getFirestore, Timestamp } from 'firebase-admin/firestore';

initializeApp({ credential: applicationDefault(), projectId: process.env.FIREBASE_PROJECT_ID });
const db = getFirestore();

const items = [
  ['cam-01', '미러리스 카메라 A7', '촬영', '렌즈 1개, 배터리 2개 포함'],
  ['cam-02', '액션캠 GoPro', '촬영', '방수 하우징 포함'],
  ['mic-01', '무선 마이크 세트', '음향', '송신기 2, 수신기 1'],
  ['tri-01', '카메라 삼각대', '촬영', '최대 높이 160cm'],
  ['prj-01', '빔프로젝터', '발표', 'HDMI 케이블 포함'],
  ['lap-01', '노트북 (행사용)', '전산', '충전기 포함'],
];

for (const [id, name, category, description] of items) {
  const ref = db.collection('equipment').doc(id);
  const now = Timestamp.now();
  const created = await db.runTransaction(async (tx) => {
    if ((await tx.get(ref)).exists) return false;
    tx.create(ref, {
      name, category, description, active: true,
      requestCount: 0, reservedCount: 0, rentCount: 0, currentRentalId: null,
      createdAt: now, updatedAt: now,
    });
    return true;
  });
  console.log(`${created ? 'created' : 'skipped'} ${id} ${name}`);
}
