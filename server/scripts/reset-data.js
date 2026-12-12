// 시연 데이터 초기화: npm run reset-data -- --yes
// 대여 기록 전체, 장비 전체, 모든 사용자의 관심 장비를 삭제한다 (사용자 계정·users 문서는 유지).
// 삭제 전 내용을 JSON으로 백업한다. 이후 npm run seed 로 현재 장비 목록을 다시 만든다.
import { writeFileSync } from 'node:fs';
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

if (!process.argv.includes('--yes')) {
  console.error('되돌릴 수 없는 삭제입니다. 실행하려면: npm run reset-data -- --yes [--backup 파일경로]');
  process.exit(1);
}
const backupPath = process.argv[process.argv.indexOf('--backup') + 1] || `backup-${Date.now()}.json`;

const { db } = FirebaseAdmin.getInstance();
const groups = {
  rentals: await db.collection('rentals').get(),
  equipment: await db.collection('equipment').get(),
  favorites: await db.collectionGroup('favorites').get(),
};

const backup = Object.fromEntries(Object.entries(groups).map(([k, snap]) =>
  [k, snap.docs.map((d) => ({ path: d.ref.path, data: d.data() }))]));
writeFileSync(backupPath, JSON.stringify(backup, null, 2));
console.log(`backup: ${backupPath}`);

const writer = db.bulkWriter();
for (const [name, snap] of Object.entries(groups)) {
  for (const doc of snap.docs) writer.delete(doc.ref);
  console.log(`delete ${name}: ${snap.size}`);
}
await writer.close();
console.log('done');
