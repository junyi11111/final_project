// 실제 Firebase + API 서버를 대상으로 핵심 흐름과 대표 예외를 확인하는 스모크 테스트.
// 사용법 (client 폴더에서):
//   BASE_URL=http://127.0.0.1:3000 DEMO_PASSWORD=... node --env-file=.env.local scripts/smoke-test.mjs
// 필요한 계정: admin@rental.test(관리자, set-role로 지정), user1@rental.test, user2@rental.test
// 계정이 없으면 user1/user2는 자동 가입한다.
// 전용 물품 '[smoke] 테스트 물품'을 만들고, 신청의 목적에는 '[smoke]'가 붙는다. 실행 후 server 폴더에서 npm run cleanup-smoke 로 지운다
// (Rules상 클라이언트는 신청을 삭제할 수 없으므로 Admin SDK 스크립트로 정리).
import { initializeApp, deleteApp } from 'firebase/app'
import { getAuth, signInWithEmailAndPassword, createUserWithEmailAndPassword } from 'firebase/auth'
import {
  getFirestore, doc, getDoc, updateDoc, serverTimestamp, collection, getDocs, writeBatch,
} from 'firebase/firestore'

const BASE = process.env.BASE_URL || 'http://127.0.0.1:3000'
const PW = process.env.DEMO_PASSWORD
if (!PW) throw new Error('DEMO_PASSWORD 환경변수가 필요합니다.')
const config = {
  apiKey: process.env.VITE_FIREBASE_API_KEY,
  authDomain: process.env.VITE_FIREBASE_AUTH_DOMAIN,
  projectId: process.env.VITE_FIREBASE_PROJECT_ID,
  appId: process.env.VITE_FIREBASE_APP_ID,
}

let pass = 0
let failCount = 0
function check(name, cond, detail = '') {
  if (cond) { pass++; console.log(`  PASS  ${name}`) } else { failCount++; console.log(`  FAIL  ${name} ${detail}`) }
}

async function session(email, name) {
  const app = initializeApp(config, email)
  const auth = getAuth(app)
  const db = getFirestore(app)
  try {
    await signInWithEmailAndPassword(auth, email, PW)
  } catch (e) {
    if (e.code !== 'auth/invalid-credential' && e.code !== 'auth/user-not-found') throw e
    await createUserWithEmailAndPassword(auth, email, PW)
  }
  const ref = doc(db, 'users', auth.currentUser.uid)
  if (!(await getDoc(ref)).exists()) {
    // 회원가입과 같은 방식: 프로필 + 학번 점유 문서를 한 번에 쓴다 (학번은 2099로 시작하는 임의 값)
    const studentId = `2099${String(Math.floor(Math.random() * 1e6)).padStart(6, '0')}`
    const batch = writeBatch(db)
    batch.set(ref, { email, displayName: name, studentId, role: 'user', createdAt: serverTimestamp() })
    batch.set(doc(db, 'studentIds', studentId), { uid: auth.currentUser.uid })
    await batch.commit()
  }
  const api = async (method, path, body) => {
    const token = await auth.currentUser.getIdToken()
    const res = await fetch(BASE + path, {
      method,
      headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
      body: body ? JSON.stringify(body) : undefined,
    })
    return { status: res.status, body: await res.json().catch(() => ({})) }
  }
  return { app, auth, db, uid: auth.currentUser.uid, api }
}

async function denied(promise) {
  try { await promise; return false } catch (e) { return e.code === 'permission-denied' }
}

const day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10)
const rid = () => crypto.randomUUID()

const admin = await session('admin@rental.test', '관리자')
const u1 = await session('user1@rental.test', '김학생')
const u2 = await session('user2@rental.test', '이학생')
// 스모크 테스트 전용 물품(수량 1개)을 관리자 API로 만들어 사용한다 → 실제 물품 데이터는 건드리지 않음
// (이름이 '[smoke]'로 시작 → 실행 후 npm run cleanup-smoke 가 신청과 함께 삭제)
const created = await admin.api('POST', '/api/equipment', { name: '[smoke] 테스트 물품', category: '테스트', quantity: 1 })
if (created.status !== 201) throw new Error('스모크 물품 생성 실패: ' + JSON.stringify(created.body))
const EQ = created.body.id
// 매 실행마다 다른 기간을 써서 이전 실행 결과와 겹치지 않게 한다
const base = 20 + Math.floor(Math.random() * 300)

console.log('[0] 역할 확인')
const adminProfile = (await getDoc(doc(admin.db, 'users', admin.uid))).data()
check('admin 계정의 role = admin', adminProfile.role === 'admin', `(role=${adminProfile.role})`)

console.log('[1] 인증·입력 검사')
const noAuth = await fetch(BASE + '/api/rentals', { method: 'POST' })
check('토큰 없는 신청 → 401', noAuth.status === 401)
let r = await u1.api('POST', '/api/rentals', { requestId: rid(), equipmentId: EQ, startDate: day(base + 2), endDate: day(base + 1), purpose: 'x' })
check('종료일 < 시작일 → 400', r.status === 400, JSON.stringify(r.body))
r = await u1.api('POST', '/api/rentals', { requestId: rid(), equipmentId: EQ, startDate: day(base), endDate: day(base + 9), purpose: 'x' })
check('8일 이상 → 400', r.status === 400, JSON.stringify(r.body))
r = await u1.api('POST', '/api/rentals', { requestId: rid(), equipmentId: EQ, startDate: day(base), endDate: day(base + 1), purpose: '  ' })
check('목적 누락 → 400', r.status === 400, JSON.stringify(r.body))

console.log('[2] 신청과 중복 요청')
const id1 = rid()
const req1 = { requestId: id1, equipmentId: EQ, startDate: day(base), endDate: day(base + 2), purpose: '[smoke] 스모크 테스트' }
const [a, b] = await Promise.all([u1.api('POST', '/api/rentals', req1), u1.api('POST', '/api/rentals', req1)])
check('같은 요청 동시 2회 → 한 건만 생성(201 + 200 duplicate)',
  [a.status, b.status].sort().join() === '200,201', `${a.status} ${b.status}`)
r = await u1.api('POST', '/api/rentals', { ...req1, requestId: rid(), startDate: day(base + 1), endDate: day(base + 3) })
check('본인의 겹치는 진행 중 신청 → 409', r.status === 409, JSON.stringify(r.body))

console.log('[3] 권한 위반')
r = await u2.api('POST', `/api/rentals/${id1}/cancel`)
check('다른 사용자가 취소 → 403', r.status === 403, JSON.stringify(r.body))
r = await u2.api('POST', `/api/rentals/${id1}/approve`)
check('일반 사용자가 승인 → 403', r.status === 403, JSON.stringify(r.body))
check('다른 사용자의 신청 문서 읽기 → Rules 거절', await denied(getDoc(doc(u2.db, 'rentals', id1))))
check('클라이언트가 상태를 직접 변경 → Rules 거절', await denied(updateDoc(doc(u1.db, 'rentals', id1), { status: 'APPROVED' })))
check('스스로 관리자 지정 → Rules 거절', await denied(updateDoc(doc(u1.db, 'users', u1.uid), { role: 'admin' })))
check('장비 직접 수정 → Rules 거절', await denied(updateDoc(doc(u1.db, 'equipment', EQ), { active: false })))
check('일반 사용자가 전체 신청 목록 조회 → Rules 거절', await denied(getDocs(collection(u1.db, 'rentals'))))
const unauthApp = initializeApp(config, 'anon')
check('비로그인 장비 조회 → Rules 거절', await denied(getDocs(collection(getFirestore(unauthApp), 'equipment'))))
const after = (await getDoc(doc(u1.db, 'rentals', id1))).data()
check('위반 시도 후 기존 데이터 유지(REQUESTED)', after.status === 'REQUESTED')

console.log('[4] 메모 직접 수정 (Rules 허용 범위)')
await updateDoc(doc(u1.db, 'rentals', id1), { memo: '오전 10시 수령 희망' })
check('신청 상태 본인 메모 수정 → 허용', (await getDoc(doc(u1.db, 'rentals', id1))).data().memo === '오전 10시 수령 희망')

console.log('[5] 승인과 기간 겹침')
const id2 = rid()
r = await u2.api('POST', '/api/rentals', { requestId: id2, equipmentId: EQ, startDate: day(base + 2), endDate: day(base + 3), purpose: '[smoke] 겹치는 신청' })
check('다른 사용자의 겹치는 신청 접수 → 201', r.status === 201, JSON.stringify(r.body))
const eqBefore = (await getDoc(doc(admin.db, 'equipment', EQ))).data()
r = await admin.api('POST', `/api/rentals/${id1}/approve`)
check('관리자 승인 → 200', r.status === 200, JSON.stringify(r.body))
r = await admin.api('POST', `/api/rentals/${id1}/approve`)
check('같은 건 재승인 → 409', r.status === 409, JSON.stringify(r.body))
r = await admin.api('POST', `/api/rentals/${id2}/approve`)
check('기간이 겹치는 건 승인 → 409 PERIOD_CONFLICT', r.status === 409 && r.body.error?.code === 'PERIOD_CONFLICT', JSON.stringify(r.body))
r = await u2.api('POST', '/api/rentals', { requestId: rid(), equipmentId: EQ, startDate: day(base + 1), endDate: day(base + 1), purpose: '[smoke] 예약된 기간' })
check('승인된 기간에 새 신청 → 409 PERIOD_UNAVAILABLE', r.status === 409 && r.body.error?.code === 'PERIOD_UNAVAILABLE', JSON.stringify(r.body))
r = await u2.api('GET', `/api/equipment/${EQ}/schedule`)
check('예약 현황에 마감 기간 표시 (수량 1, 신청자 정보 없음)', r.status === 200 && r.body.quantity === 1 && r.body.full?.some((x) => x.startDate === day(base)) && !JSON.stringify(r.body).includes(u1.uid), JSON.stringify(r.body))
check('승인 후 메모 수정 → Rules 거절', await denied(updateDoc(doc(u1.db, 'rentals', id1), { memo: '변경' })))
r = await admin.api('POST', `/api/rentals/${id2}/reject`, { reason: '기간 중복' })
check('관리자 거절 → 200', r.status === 200, JSON.stringify(r.body))
r = await u2.api('POST', `/api/rentals/${id2}/cancel`)
check('거절된 신청 취소 → 409', r.status === 409, JSON.stringify(r.body))

console.log('[6] 수령·반납 (신청 + 장비 동시 변경)')
r = await u1.api('POST', `/api/rentals/${id1}/return`)
check('일반 사용자가 반납 처리 → 403', r.status === 403)
r = await admin.api('POST', `/api/rentals/${id1}/return`)
check('승인 상태에서 반납 → 409', r.status === 409)
r = await admin.api('POST', `/api/rentals/${id1}/pickup`)
check('수령 처리 → 200', r.status === 200, JSON.stringify(r.body))
let eq = (await getDoc(doc(admin.db, 'equipment', EQ))).data()
check('장비 rentedCount 1 (대여 중)', eq.rentedCount === 1, `rentedCount=${eq.rentedCount}`)
r = await u1.api('POST', `/api/rentals/${id1}/cancel`)
check('대여 중 취소 → 409', r.status === 409)
r = await admin.api('POST', `/api/rentals/${id1}/return`)
check('반납 확인 → 200', r.status === 200, JSON.stringify(r.body))
eq = (await getDoc(doc(admin.db, 'equipment', EQ))).data()
check('장비 rentedCount 0 (반납)', eq.rentedCount === 0, `rentedCount=${eq.rentedCount}`)
check('장비 rentCount +1', eq.rentCount === (eqBefore.rentCount || 0) + 1, `${eqBefore.rentCount} → ${eq.rentCount}`)
check('장비 reservedCount 원래대로', eq.reservedCount === eqBefore.reservedCount, `${eqBefore.reservedCount} → ${eq.reservedCount}`)
const final = (await getDoc(doc(u1.db, 'rentals', id1))).data()
check('이력 REQUESTED→APPROVED→RENTED→RETURNED', final.history.map((h) => h.status).join('>') === 'REQUESTED>APPROVED>RENTED>RETURNED')
r = await admin.api('POST', `/api/rentals/${id1}/return`)
check('이미 반납된 건 재반납 → 409', r.status === 409)

console.log(`\n결과: PASS ${pass} / FAIL ${failCount}`)
await Promise.all([admin.app, u1.app, u2.app, unauthApp].map((x) => deleteApp(x)))
process.exit(failCount ? 1 : 0)
