// Firestore Security Rules 테스트: 비로그인 / 본인 / 다른 사용자 / 관리자 각각 허용·거절 확인
import { readFileSync } from 'node:fs';
import { describe, it, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  initializeTestEnvironment, assertSucceeds, assertFails,
} from '@firebase/rules-unit-testing';
import {
  doc, getDoc, setDoc, updateDoc, deleteDoc, collection, getDocs, query, where, serverTimestamp, Timestamp, writeBatch,
} from 'firebase/firestore';

let env;
const [host, port] = process.env.FIRESTORE_EMULATOR_HOST.split(':');

beforeAll(async () => {
  env = await initializeTestEnvironment({
    projectId: process.env.FIREBASE_PROJECT_ID,
    firestore: { rules: readFileSync(new URL('../../firestore.rules', import.meta.url), 'utf8'), host, port: Number(port) },
  });
});
afterAll(() => env.cleanup());

beforeEach(async () => {
  await env.clearFirestore();
  // Rules를 거치지 않는 관리자 컨텍스트로 초기 데이터 준비
  await env.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    const now = Timestamp.now();
    await setDoc(doc(db, 'users/alice'), { email: 'alice@test.dev', displayName: 'Alice', role: 'user', createdAt: now, studentId: '2026000001' });
    await setDoc(doc(db, 'studentIds/2026000001'), { uid: 'alice' });
    await setDoc(doc(db, 'users/bob'), { email: 'bob@test.dev', displayName: 'Bob', role: 'user', createdAt: now });
    await setDoc(doc(db, 'users/admin'), { email: 'admin@test.dev', displayName: 'Admin', role: 'admin', createdAt: now });
    await setDoc(doc(db, 'equipment/cam'), { name: '카메라', category: '촬영', active: true });
    await setDoc(doc(db, 'rentals/r1'), { userId: 'alice', equipmentId: 'cam', status: 'REQUESTED', memo: '' });
    await setDoc(doc(db, 'rentals/r2'), { userId: 'alice', equipmentId: 'cam', status: 'APPROVED', memo: '' });
    await setDoc(doc(db, 'users/alice/favorites/cam'), { equipmentName: '카메라', note: '', createdAt: now });
  });
});

const as = (uid, email = `${uid}@test.dev`) => env.authenticatedContext(uid, { email }).firestore();
const anon = () => env.unauthenticatedContext().firestore();

// 회원가입과 같은 방식: 프로필 + 학번 문서를 한 번에 쓴다
function signup(uid, studentId, extra = {}) {
  const db = as(uid);
  const batch = writeBatch(db);
  batch.set(doc(db, `users/${uid}`), {
    email: `${uid}@test.dev`, displayName: uid, role: 'user', createdAt: serverTimestamp(), studentId, ...extra,
  });
  batch.set(doc(db, `studentIds/${studentId}`), { uid });
  return batch.commit();
}

describe('비로그인', () => {
  it('장비·신청·프로필을 읽을 수 없다', async () => {
    await assertFails(getDocs(collection(anon(), 'equipment')));
    await assertFails(getDoc(doc(anon(), 'rentals/r1')));
    await assertFails(getDoc(doc(anon(), 'users/alice')));
  });
});

describe('users (프로필)', () => {
  it('본인 프로필은 읽고 이름을 수정할 수 있다', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'users/alice')));
    await assertSucceeds(updateDoc(doc(as('alice'), 'users/alice'), { displayName: '앨리스' }));
  });

  it('다른 사용자의 프로필은 읽거나 수정할 수 없다', async () => {
    await assertFails(getDoc(doc(as('bob'), 'users/alice')));
    await assertFails(updateDoc(doc(as('bob'), 'users/alice'), { displayName: 'hacked' }));
  });

  it('스스로 관리자가 될 수 없다 (role 수정·admin으로 생성 거절)', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { role: 'admin' }));
    await assertFails(signup('carol', '2026000003', { role: 'admin' }));
  });

  it('가입: 프로필과 학번 문서를 함께 만들면 성공한다', async () => {
    await assertSucceeds(signup('carol', '2026000003'));
  });

  it('가입: 학번 없이, 형식이 틀린 학번, 학번 문서 없이는 거절', async () => {
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), {
      email: 'carol@test.dev', displayName: 'Carol', role: 'user', createdAt: serverTimestamp(),
    }));
    await assertFails(signup('carol', '12ab'));
    await assertFails(setDoc(doc(as('carol'), 'users/carol'), {
      email: 'carol@test.dev', displayName: 'Carol', role: 'user', createdAt: serverTimestamp(), studentId: '2026000003',
    }));
  });

  it('가입: 이미 쓰인 학번으로는 가입할 수 없다', async () => {
    await assertFails(signup('carol', '2026000001'));
  });

  it('학번: 다른 사람 명의로 만들거나, 이미 가입한 사람이 추가로 만들 수 없고, 바꾸거나 지울 수 없다', async () => {
    await assertFails(setDoc(doc(as('carol'), 'studentIds/2026000009'), { uid: 'bob' }));
    await assertFails(setDoc(doc(as('bob'), 'studentIds/2026000009'), { uid: 'bob' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { studentId: '2026000008' }));
    await assertFails(updateDoc(doc(as('alice'), 'studentIds/2026000001'), { uid: 'bob' }));
    await assertFails(deleteDoc(doc(as('alice'), 'studentIds/2026000001')));
  });

  it('학번 문서는 관리자만 읽을 수 있다', async () => {
    await assertFails(getDoc(doc(as('alice'), 'studentIds/2026000001')));
    await assertSucceeds(getDoc(doc(as('admin'), 'studentIds/2026000001')));
  });

  it('이름 검사: 빈 이름·31자 이상은 거절', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { displayName: '' }));
    await assertFails(updateDoc(doc(as('alice'), 'users/alice'), { displayName: 'x'.repeat(31) }));
  });

  it('프로필 삭제는 본인도 불가', async () => {
    await assertFails(deleteDoc(doc(as('alice'), 'users/alice')));
  });

  it('관리자는 다른 사용자 프로필을 읽을 수 있다', async () => {
    await assertSucceeds(getDoc(doc(as('admin'), 'users/alice')));
    await assertSucceeds(getDocs(collection(as('admin'), 'users')));
    await assertFails(getDocs(collection(as('alice'), 'users')));
  });
});

describe('favorites (관심 장비: 본인 전체 CRUD)', () => {
  it('본인은 생성·조회·수정·삭제할 수 있다', async () => {
    const db = as('alice');
    await assertSucceeds(setDoc(doc(db, 'users/alice/favorites/tri'), { equipmentName: '삼각대', note: '', createdAt: serverTimestamp() }));
    await assertSucceeds(getDocs(collection(db, 'users/alice/favorites')));
    await assertSucceeds(updateDoc(doc(db, 'users/alice/favorites/cam'), { note: '다음 학기' }));
    await assertSucceeds(deleteDoc(doc(db, 'users/alice/favorites/cam')));
  });

  it('다른 사용자는 읽기·쓰기·삭제 모두 거절', async () => {
    const db = as('bob');
    await assertFails(getDocs(collection(db, 'users/alice/favorites')));
    await assertFails(setDoc(doc(db, 'users/alice/favorites/x'), { equipmentName: 'x', note: '', createdAt: serverTimestamp() }));
    await assertFails(deleteDoc(doc(db, 'users/alice/favorites/cam')));
  });

  it('허용되지 않은 필드나 100자 초과 메모는 거절', async () => {
    const db = as('alice');
    await assertFails(setDoc(doc(db, 'users/alice/favorites/x'), { equipmentName: 'x', note: '', createdAt: serverTimestamp(), extra: 1 }));
    await assertFails(updateDoc(doc(db, 'users/alice/favorites/cam'), { note: 'x'.repeat(101) }));
  });
});

describe('equipment', () => {
  it('로그인 사용자는 읽을 수 있지만 쓸 수 없다 (관리자도 클라이언트 직접 쓰기 불가 → 서버 API만)', async () => {
    await assertSucceeds(getDocs(collection(as('alice'), 'equipment')));
    await assertFails(updateDoc(doc(as('alice'), 'equipment/cam'), { active: false }));
    await assertFails(setDoc(doc(as('admin'), 'equipment/new'), { name: 'x' }));
  });
});

describe('rentals', () => {
  it('본인 신청은 읽을 수 있고, 다른 사람 신청은 읽을 수 없다', async () => {
    await assertSucceeds(getDoc(doc(as('alice'), 'rentals/r1')));
    await assertSucceeds(getDocs(query(collection(as('alice'), 'rentals'), where('userId', '==', 'alice'))));
    await assertFails(getDoc(doc(as('bob'), 'rentals/r1')));
  });

  it('일반 사용자는 전체 목록을 조회할 수 없고, 관리자는 가능하다', async () => {
    await assertFails(getDocs(collection(as('alice'), 'rentals')));
    await assertSucceeds(getDocs(collection(as('admin'), 'rentals')));
  });

  it('클라이언트는 신청을 생성·삭제할 수 없다 (서버 API만)', async () => {
    await assertFails(setDoc(doc(as('alice'), 'rentals/new'), { userId: 'alice', equipmentId: 'cam', status: 'REQUESTED', memo: '' }));
    await assertFails(deleteDoc(doc(as('alice'), 'rentals/r1')));
  });

  it('클라이언트는 상태를 직접 바꿀 수 없다 (관리자 포함)', async () => {
    await assertFails(updateDoc(doc(as('alice'), 'rentals/r1'), { status: 'APPROVED' }));
    await assertFails(updateDoc(doc(as('admin'), 'rentals/r1'), { status: 'APPROVED' }));
  });

  it('메모: 본인 + 신청 상태 + memo 필드만 수정 가능', async () => {
    await assertSucceeds(updateDoc(doc(as('alice'), 'rentals/r1'), { memo: '오전 수령' }));
    await assertFails(updateDoc(doc(as('alice'), 'rentals/r2'), { memo: '승인 후 변경' }));
    await assertFails(updateDoc(doc(as('bob'), 'rentals/r1'), { memo: '남의 메모' }));
    await assertFails(updateDoc(doc(as('alice'), 'rentals/r1'), { memo: 'x'.repeat(201) }));
    await assertFails(updateDoc(doc(as('alice'), 'rentals/r1'), { memo: 'ok', purpose: '목적 변경' }));
  });
});

describe('정의되지 않은 컬렉션', () => {
  it('모든 접근 거절', async () => {
    await assertFails(getDoc(doc(as('admin'), 'secrets/x')));
    await assertFails(setDoc(doc(as('admin'), 'secrets/x'), { a: 1 }));
  });
});
