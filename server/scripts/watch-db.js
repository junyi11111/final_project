// 시연용 DB 보기 (읽기 전용): npm run watch-db
// Firestore의 최근 대여 신청 5건과 장비 숫자를 표로 보여 주고, DB가 바뀔 때마다 다시 그린다.
// 아무것도 쓰지 않는다. 끝낼 때는 Ctrl+C.
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

const { db } = FirebaseAdmin.getInstance();
let rentals = [];
let equipment = new Map();

const time = (t) => (t?.toDate ? t.toDate().toLocaleTimeString('ko-KR', { hour12: false }) : '');

function draw() {
  console.clear();
  console.log(`Firestore 실시간 보기 (${new Date().toLocaleTimeString('ko-KR', { hour12: false })} 갱신)\n`);
  console.log('[rentals] 최근 신청 5건');
  console.table(rentals.map((r) => ({
    문서ID: r.id.slice(0, 12),
    장비: equipment.get(r.equipmentId)?.name ?? r.equipmentId,
    신청자: r.userName ?? '',
    기간: `${r.startDate} ~ ${r.endDate}`,
    status: r.status,
    이력: (r.history || []).map((h) => h.status).join('→'),
    신청시각: time(r.createdAt),
  })));
  const used = new Set(rentals.map((r) => r.equipmentId));
  console.log('\n[equipment] 위 신청의 장비');
  console.table([...equipment.values()].filter((e) => used.has(e.id)).map((e) => ({
    장비: e.name,
    수량: e.quantity ?? 1,
    reservedCount: e.reservedCount ?? 0,
    rentedCount: e.rentedCount ?? 0,
    requestCount: e.requestCount ?? 0,
    rentCount: e.rentCount ?? 0,
  })));
  console.log('\n(읽기 전용 · 끝내려면 Ctrl+C)');
}

db.collection('equipment').onSnapshot((snap) => {
  equipment = new Map(snap.docs.map((d) => [d.id, { id: d.id, ...d.data() }]));
  draw();
});
db.collection('rentals').orderBy('createdAt', 'desc').limit(5).onSnapshot((snap) => {
  rentals = snap.docs.map((d) => ({ id: d.id, ...d.data() }));
  draw();
});
