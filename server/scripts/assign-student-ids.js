// 학번이 없는 기존 사용자에게 학번을 만들어 준다 (학번 기능 추가 전에 가입한 계정용, 한 번만 실행)
// 형식: 2026 + 무작위 6자리. 이미 쓰인 학번은 피한다. users.studentId와 studentIds/{학번} 문서를 함께 쓴다.
//   npm run assign-student-ids            → 바꿀 내용만 보여 줌 (저장 안 함)
//   npm run assign-student-ids -- --apply → 실제 저장
import FirebaseAdmin from '../src/infra/FirebaseAdmin.js';

const apply = process.argv.includes('--apply');
const { db } = FirebaseAdmin.getInstance();

const users = (await db.collection('users').get()).docs;
const taken = new Set((await db.collection('studentIds').get()).docs.map((d) => d.id));
for (const u of users) if (u.data().studentId) taken.add(u.data().studentId);

function newId() {
  for (;;) {
    const id = `2026${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`;
    if (!taken.has(id)) { taken.add(id); return id; }
  }
}

const targets = users.filter((u) => !u.data().studentId);
console.log(`전체 ${users.length}명 중 학번 없는 사용자 ${targets.length}명`);
for (const u of targets) {
  const sid = newId();
  console.log(`  ${u.data().displayName ?? '(이름 없음)'} <${u.data().email}> → ${sid}`);
  if (!apply) continue;
  const batch = db.batch();
  batch.update(u.ref, { studentId: sid });
  batch.create(db.collection('studentIds').doc(sid), { uid: u.id });
  await batch.commit();
}
console.log(apply ? '저장했습니다.' : '확인만 했습니다. 저장하려면 -- --apply 를 붙이세요.');
