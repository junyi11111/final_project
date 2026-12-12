// API 통합 테스트: 실제 HTTP 요청 → 인증 → 권한 → 상태·조건 → Firestore 트랜잭션 저장까지 검증
// 각 테스트는 [준비 상태] → [수행 동작] → [예상 결과] 순서로 작성한다.
import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import {
  startServer, resetEmulators, createUser, seedEquipment, client, day, rid, getDoc, db,
} from './helpers.js';

let server;
let admin;
let alice;
let bob;
let anon;
let asAdmin;
let asAlice;
let asBob;

beforeAll(async () => { server = await startServer(); });
afterAll(() => server.close());

beforeEach(async () => {
  await resetEmulators();
  [admin, alice, bob] = await Promise.all([
    createUser('admin@test.dev', { role: 'admin' }),
    createUser('alice@test.dev'),
    createUser('bob@test.dev'),
  ]);
  asAdmin = client(server.base, admin.token);
  asAlice = client(server.base, alice.token);
  asBob = client(server.base, bob.token);
  anon = client(server.base, null);
  await seedEquipment('cam');
});

const request = (overrides = {}) => ({
  requestId: rid(), equipmentId: 'cam', startDate: day(3), endDate: day(5), purpose: '행사 촬영', ...overrides,
});

async function createRental(as, overrides) {
  const body = request(overrides);
  const res = await as('POST', '/api/rentals', body);
  expect(res.status).toBe(201);
  return body.requestId;
}

async function countRentals() {
  return (await db().collection('rentals').get()).size;
}

describe('인증', () => {
  it('토큰 없이 신청하면 401, 아무것도 저장되지 않는다', async () => {
    const res = await anon('POST', '/api/rentals', request());
    expect(res.status).toBe(401);
    expect(res.body.error.code).toBe('UNAUTHENTICATED');
    expect(await countRentals()).toBe(0);
  });

  it('위조된 토큰은 401', async () => {
    const res = await client(server.base, 'not-a-real-token')('POST', '/api/rentals', request());
    expect(res.status).toBe(401);
  });
});

describe('신청 (정상·입력 오류)', () => {
  it('조건을 만족하면 REQUESTED로 저장되고 장비 신청 수가 증가한다', async () => {
    const id = await createRental(asAlice);
    const rental = await getDoc('rentals', id);
    expect(rental).toMatchObject({ status: 'REQUESTED', userId: alice.uid, equipmentId: 'cam', purpose: '행사 촬영' });
    expect(rental.history.map((h) => h.status)).toEqual(['REQUESTED']);
    expect((await getDoc('equipment', 'cam')).requestCount).toBe(1);
  });

  it.each([
    ['목적 누락', { purpose: '   ' }],
    ['날짜 형식 오류', { startDate: '2026/12/30' }],
    ['종료일 < 시작일', { startDate: day(5), endDate: day(3) }],
    ['과거 시작일', { startDate: day(-1), endDate: day(1) }],
    ['최대 7일 초과', { startDate: day(1), endDate: day(8) }],
    ['요청 ID 형식 오류', { requestId: 'x' }],
  ])('%s → 400, 저장되지 않음', async (_, overrides) => {
    const res = await asAlice('POST', '/api/rentals', request(overrides));
    expect(res.status).toBe(400);
    expect(res.body.error.message).toBeTruthy();
    expect(await countRentals()).toBe(0);
  });

  it('정확히 7일은 허용된다 (경계값)', async () => {
    await createRental(asAlice, { startDate: day(1), endDate: day(7) });
  });

  it('없는 장비 → 404, 비활성 장비 → 409', async () => {
    expect((await asAlice('POST', '/api/rentals', request({ equipmentId: 'none' }))).status).toBe(404);
    await seedEquipment('old', { active: false });
    expect((await asAlice('POST', '/api/rentals', request({ equipmentId: 'old' }))).status).toBe(409);
    expect(await countRentals()).toBe(0);
  });
});

describe('중복 요청', () => {
  it('같은 요청을 동시에 두 번 보내도 한 건만 생성된다', async () => {
    const body = request();
    const results = await Promise.all([asAlice('POST', '/api/rentals', body), asAlice('POST', '/api/rentals', body)]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 201]);
    expect(await countRentals()).toBe(1);
    expect((await getDoc('equipment', 'cam')).requestCount).toBe(1);
  });

  it('같은 장비에 본인의 진행 중 신청과 기간이 겹치면 409', async () => {
    await createRental(asAlice, { startDate: day(3), endDate: day(5) });
    const res = await asAlice('POST', '/api/rentals', request({ startDate: day(5), endDate: day(6) }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_REQUEST');
    expect(await countRentals()).toBe(1);
  });

  it('다른 사람의 요청 ID를 재사용하면 409', async () => {
    const id = await createRental(asAlice);
    const res = await asBob('POST', '/api/rentals', request({ requestId: id }));
    expect(res.status).toBe(409);
    expect((await getDoc('rentals', id)).userId).toBe(alice.uid);
  });
});

describe('권한', () => {
  it('일반 사용자는 승인·거절·수령·반납을 할 수 없다 (403, 상태 유지)', async () => {
    const id = await createRental(asAlice);
    for (const action of ['approve', 'reject', 'pickup', 'return']) {
      const res = await asAlice('POST', `/api/rentals/${id}/${action}`, { reason: 'x' });
      expect(res.status, action).toBe(403);
    }
    expect((await getDoc('rentals', id)).status).toBe('REQUESTED');
  });

  it('다른 사람의 신청은 취소할 수 없다 (403, 상태 유지)', async () => {
    const id = await createRental(asAlice);
    const res = await asBob('POST', `/api/rentals/${id}/cancel`);
    expect(res.status).toBe(403);
    expect((await getDoc('rentals', id)).status).toBe('REQUESTED');
  });

  it('일반 사용자는 장비를 등록·수정할 수 없다', async () => {
    expect((await asAlice('POST', '/api/equipment', { name: 'x', category: 'y' })).status).toBe(403);
    expect((await asAlice('PATCH', '/api/equipment/cam', { active: false })).status).toBe(403);
    expect((await getDoc('equipment', 'cam')).active).toBe(true);
  });
});

describe('상태 전이', () => {
  it('정상 흐름: 신청 → 승인 → 수령 → 반납, 장비 정보도 함께 바뀐다', async () => {
    const id = await createRental(asAlice);

    expect((await asAdmin('POST', `/api/rentals/${id}/approve`)).status).toBe(200);
    expect((await getDoc('equipment', 'cam')).reservedCount).toBe(1);

    expect((await asAdmin('POST', `/api/rentals/${id}/pickup`)).status).toBe(200);
    expect((await getDoc('equipment', 'cam')).rentedCount).toBe(1);

    expect((await asAdmin('POST', `/api/rentals/${id}/return`)).status).toBe(200);
    const eq = await getDoc('equipment', 'cam');
    expect(eq).toMatchObject({ rentedCount: 0, reservedCount: 0, rentCount: 1 });
    const rental = await getDoc('rentals', id);
    expect(rental.status).toBe('RETURNED');
    expect(rental.history.map((h) => h.status)).toEqual(['REQUESTED', 'APPROVED', 'RENTED', 'RETURNED']);
  });

  it('본인은 신청·승인 상태에서 취소할 수 있고, 승인 취소 시 예약 수가 줄어든다', async () => {
    const a = await createRental(asAlice, { startDate: day(1), endDate: day(2) });
    expect((await asAlice('POST', `/api/rentals/${a}/cancel`)).status).toBe(200);
    expect((await getDoc('rentals', a)).status).toBe('CANCELLED');

    const b = await createRental(asAlice, { startDate: day(3), endDate: day(4) });
    await asAdmin('POST', `/api/rentals/${b}/approve`);
    expect((await asAlice('POST', `/api/rentals/${b}/cancel`)).status).toBe(200);
    expect((await getDoc('equipment', 'cam')).reservedCount).toBe(0);
  });

  it('거절은 사유가 필요하고, 사유와 함께 REJECTED로 저장된다', async () => {
    const id = await createRental(asAlice);
    expect((await asAdmin('POST', `/api/rentals/${id}/reject`, { reason: ' ' })).status).toBe(400);
    expect((await asAdmin('POST', `/api/rentals/${id}/reject`, { reason: '점검 중' })).status).toBe(200);
    expect(await getDoc('rentals', id)).toMatchObject({ status: 'REJECTED', rejectReason: '점검 중' });
  });

  it.each([
    ['취소한 신청의 승인', ['cancel'], 'approve'],
    ['거절된 신청의 취소', ['reject'], 'cancel'],
    ['승인 전 수령', [], 'pickup'],
    ['대여 전 반납', ['approve'], 'return'],
    ['대여 중 취소', ['approve', 'pickup'], 'cancel'],
    ['재승인', ['approve'], 'approve'],
    ['반납 완료 후 재반납', ['approve', 'pickup', 'return'], 'return'],
  ])('허용되지 않은 전이: %s → 409, 상태 유지', async (_, setup, action) => {
    const id = await createRental(asAlice);
    for (const step of setup) {
      const as = step === 'cancel' ? asAlice : asAdmin;
      expect((await as('POST', `/api/rentals/${id}/${step}`, { reason: '사유' })).status).toBe(200);
    }
    const before = await getDoc('rentals', id);
    const as = action === 'cancel' ? asAlice : asAdmin;
    const res = await as('POST', `/api/rentals/${id}/${action}`, { reason: '사유' });
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('INVALID_STATE');
    expect((await getDoc('rentals', id)).status).toBe(before.status);
  });

  it('없는 신청에 대한 처리 → 404', async () => {
    expect((await asAdmin('POST', '/api/rentals/nothing/approve')).status).toBe(404);
  });
});

describe('기간 겹침과 동시 처리', () => {
  it('같은 장비의 승인된 기간과 겹치면 승인할 수 없다', async () => {
    const a = await createRental(asAlice, { startDate: day(3), endDate: day(5) });
    const b = await createRental(asBob, { startDate: day(5), endDate: day(7) });
    expect((await asAdmin('POST', `/api/rentals/${a}/approve`)).status).toBe(200);
    const res = await asAdmin('POST', `/api/rentals/${b}/approve`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PERIOD_CONFLICT');
    expect((await getDoc('rentals', b)).status).toBe('REQUESTED');
  });

  it('겹치지 않는 기간은 둘 다 승인된다', async () => {
    const a = await createRental(asAlice, { startDate: day(1), endDate: day(2) });
    const b = await createRental(asBob, { startDate: day(3), endDate: day(4) });
    expect((await asAdmin('POST', `/api/rentals/${a}/approve`)).status).toBe(200);
    expect((await asAdmin('POST', `/api/rentals/${b}/approve`)).status).toBe(200);
    expect((await getDoc('equipment', 'cam')).reservedCount).toBe(2);
  });

  it('겹치는 두 신청을 동시에 승인해도 하나만 승인된다 (트랜잭션)', async () => {
    const a = await createRental(asAlice, { startDate: day(3), endDate: day(5) });
    const b = await createRental(asBob, { startDate: day(4), endDate: day(6) });
    const results = await Promise.all([
      asAdmin('POST', `/api/rentals/${a}/approve`),
      asAdmin('POST', `/api/rentals/${b}/approve`),
    ]);
    expect(results.map((r) => r.status).sort()).toEqual([200, 409]);
    const statuses = [(await getDoc('rentals', a)).status, (await getDoc('rentals', b)).status].sort();
    expect(statuses).toEqual(['APPROVED', 'REQUESTED']);
    expect((await getDoc('equipment', 'cam')).reservedCount).toBe(1);
  });

  it('수량 1개: 이전 대여가 반납되지 않으면 다음 건을 수령 처리할 수 없다', async () => {
    const a = await createRental(asAlice, { startDate: day(1), endDate: day(2) });
    const b = await createRental(asBob, { startDate: day(3), endDate: day(4) });
    await asAdmin('POST', `/api/rentals/${a}/approve`);
    await asAdmin('POST', `/api/rentals/${b}/approve`);
    await asAdmin('POST', `/api/rentals/${a}/pickup`);
    const res = await asAdmin('POST', `/api/rentals/${b}/pickup`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('EQUIPMENT_IN_USE');
  });
});

describe('장비 관리 (관리자)', () => {
  it('등록·수정하고, 삭제 대신 비활성화한다', async () => {
    const created = await asAdmin('POST', '/api/equipment', { name: '삼각대', category: '촬영' });
    expect(created.status).toBe(201);
    const id = created.body.id;
    expect((await asAdmin('PATCH', `/api/equipment/${id}`, { name: '삼각대 L' })).status).toBe(200);
    expect((await asAdmin('PATCH', `/api/equipment/${id}`, { active: false })).status).toBe(200);
    expect(await getDoc('equipment', id)).toMatchObject({ name: '삼각대 L', active: false });
  });

  it('입력 오류는 400, 대여 중 장비 비활성화는 409', async () => {
    expect((await asAdmin('POST', '/api/equipment', { name: '' , category: 'x' })).status).toBe(400);
    expect((await asAdmin('PATCH', '/api/equipment/cam', {})).status).toBe(400);
    const id = await createRental(asAlice);
    await asAdmin('POST', `/api/rentals/${id}/approve`);
    await asAdmin('POST', `/api/rentals/${id}/pickup`);
    expect((await asAdmin('PATCH', '/api/equipment/cam', { active: false })).status).toBe(409);
    expect((await getDoc('equipment', 'cam')).active).toBe(true);
  });
});

describe('요청 형식', () => {
  it('잘못된 JSON은 400, 없는 API는 404', async () => {
    const res = await fetch(`${server.base}/api/rentals`, {
      method: 'POST', headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${alice.token}` }, body: '{bad',
    });
    expect(res.status).toBe(400);
    expect((await anon('GET', '/api/nothing')).status).toBe(404);
  });

  it('지원하지 않는 상태 변경 동작은 404 (로그인 여부와 무관), 일반 사용자의 관리자 동작은 403', async () => {
    const id = await createRental(asAlice);
    expect((await anon('POST', `/api/rentals/${id}/delete`)).status).toBe(404);
    expect((await asAlice('POST', `/api/rentals/${id}/toString`)).status).toBe(404);
    expect((await asAlice('POST', `/api/rentals/${id}/approve`)).status).toBe(403);
    expect((await getDoc('rentals', id)).status).toBe('REQUESTED');
  });
});

describe('수량 (물품 여러 개 · 1인 1개)', () => {
  beforeEach(() => seedEquipment('ball', { quantity: 2 }));
  const ball = (o) => ({ equipmentId: 'ball', ...o });

  it('수량 2개: 같은 기간 2명까지 승인, 3번째는 신청 단계에서 PERIOD_UNAVAILABLE', async () => {
    const a = await createRental(asAlice, ball({ startDate: day(3), endDate: day(5) }));
    const b = await createRental(asBob, ball({ startDate: day(4), endDate: day(6) }));
    expect((await asAdmin('POST', `/api/rentals/${a}/approve`)).status).toBe(200);
    expect((await asAdmin('POST', `/api/rentals/${b}/approve`)).status).toBe(200);
    expect((await getDoc('equipment', 'ball')).reservedCount).toBe(2);

    const res = await asAdmin('POST', '/api/rentals', request(ball({ startDate: day(5), endDate: day(5) })));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PERIOD_UNAVAILABLE');
    expect(res.body.error.message).toContain('총 2개');
    // 한 개만 나간 날(3일·6일)은 신청 가능
    expect((await asAdmin('POST', '/api/rentals', request(ball({ startDate: day(6), endDate: day(6) })))).status).toBe(201);
    // 예약 현황: 2개 모두 나간 날(4~5일)만 full
    const view = await asAdmin('GET', '/api/equipment/ball/schedule');
    expect(view.body).toMatchObject({ quantity: 2, full: [{ startDate: day(4), endDate: day(5) }] });
  });

  it('수량 2개: 신청 상태 3건이 겹치면 2건까지만 승인, 3번째 승인은 PERIOD_CONFLICT', async () => {
    const ids = [];
    for (const as of [asAlice, asBob, asAdmin]) ids.push(await createRental(as, ball({ startDate: day(3), endDate: day(4) })));
    expect((await asAdmin('POST', `/api/rentals/${ids[0]}/approve`)).status).toBe(200);
    expect((await asAdmin('POST', `/api/rentals/${ids[1]}/approve`)).status).toBe(200);
    const res = await asAdmin('POST', `/api/rentals/${ids[2]}/approve`);
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PERIOD_CONFLICT');
    expect((await getDoc('rentals', ids[2])).status).toBe('REQUESTED');
  });

  it('1인 1개: 수량이 남아도 본인 진행 중 신청과 겹치면 DUPLICATE_REQUEST', async () => {
    await createRental(asAlice, ball({ startDate: day(3), endDate: day(4) }));
    const res = await asAlice('POST', '/api/rentals', request(ball({ startDate: day(4), endDate: day(5) })));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('DUPLICATE_REQUEST');
  });

  it('수량 2개: 동시에 2개 수령 가능, rentedCount가 늘고 반납 시 줄어든다', async () => {
    const a = await createRental(asAlice, ball({ startDate: day(1), endDate: day(2) }));
    const b = await createRental(asBob, ball({ startDate: day(1), endDate: day(2) }));
    for (const id of [a, b]) await asAdmin('POST', `/api/rentals/${id}/approve`);
    for (const id of [a, b]) expect((await asAdmin('POST', `/api/rentals/${id}/pickup`)).status).toBe(200);
    expect((await getDoc('equipment', 'ball')).rentedCount).toBe(2);
    await asAdmin('POST', `/api/rentals/${a}/return`);
    expect(await getDoc('equipment', 'ball')).toMatchObject({ rentedCount: 1, reservedCount: 1, rentCount: 1 });
  });

  it('관리자 수량 입력: 1~99 정수만, 승인된 수보다 적게 줄일 수 없음', async () => {
    for (const quantity of [0, 1.5, '3', 100]) {
      expect((await asAdmin('POST', '/api/equipment', { name: '공', category: '스포츠', quantity })).status).toBe(400);
    }
    const created = await asAdmin('POST', '/api/equipment', { name: '공', category: '스포츠', quantity: 4 });
    expect(created.status).toBe(201);
    expect(await getDoc('equipment', created.body.id)).toMatchObject({ quantity: 4, rentedCount: 0 });

    const a = await createRental(asAlice, ball({ startDate: day(3), endDate: day(4) }));
    const b = await createRental(asBob, ball({ startDate: day(4), endDate: day(5) }));
    for (const id of [a, b]) await asAdmin('POST', `/api/rentals/${id}/approve`);
    const low = await asAdmin('PATCH', '/api/equipment/ball', { quantity: 1 });
    expect(low.status).toBe(409);
    expect(low.body.error.code).toBe('QUANTITY_TOO_LOW');
    expect((await getDoc('equipment', 'ball')).quantity).toBe(2);
    expect((await asAdmin('PATCH', '/api/equipment/ball', { quantity: 5 })).status).toBe(200);
    expect((await getDoc('equipment', 'ball')).quantity).toBe(5);
  });
});

describe('예약 현황 · 예약된 기간 신청 거절', () => {
  it('승인된 기간과 겹치는 신청은 신청 단계에서 409 PERIOD_UNAVAILABLE, 저장되지 않음', async () => {
    const a = await createRental(asAlice, { startDate: day(3), endDate: day(5) });
    expect((await asAdmin('POST', `/api/rentals/${a}/approve`)).status).toBe(200);
    const before = await countRentals();
    const res = await asBob('POST', '/api/rentals', request({ startDate: day(5), endDate: day(6) }));
    expect(res.status).toBe(409);
    expect(res.body.error.code).toBe('PERIOD_UNAVAILABLE');
    expect(res.body.error.message).toContain(day(5)); // 겹치는 날
    expect(await countRentals()).toBe(before);
    expect((await getDoc('equipment', 'cam')).requestCount).toBe(1);
  });

  it('승인 전(신청 상태)끼리는 겹쳐도 신청 가능, 겹치지 않는 기간은 승인 후에도 신청 가능', async () => {
    await createRental(asAlice, { startDate: day(3), endDate: day(5) });
    await createRental(asBob, { startDate: day(4), endDate: day(6) });
    const a = await createRental(asAlice, { equipmentId: 'cam', startDate: day(8), endDate: day(9) });
    expect((await asAdmin('POST', `/api/rentals/${a}/approve`)).status).toBe(200);
    expect((await asBob('POST', '/api/rentals', request({ startDate: day(10), endDate: day(11) }))).status).toBe(201);
  });

  it('예약 현황: 남은 수량이 없는 날짜만, 본인 진행 중 신청은 mine으로 (신청자 정보 없음)', async () => {
    const a = await createRental(asAlice, { startDate: day(3), endDate: day(4) });
    const b = await createRental(asAlice, { startDate: day(6), endDate: day(7) });
    await asAdmin('POST', `/api/rentals/${a}/approve`);
    await asAdmin('POST', `/api/rentals/${b}/approve`);
    await asAdmin('POST', `/api/rentals/${b}/pickup`);
    await createRental(asBob, { startDate: day(9), endDate: day(9) });
    const c = await createRental(asBob, { startDate: day(12), endDate: day(12) });
    await asBob('POST', `/api/rentals/${c}/cancel`);

    const bobView = await asBob('GET', '/api/equipment/cam/schedule');
    expect(bobView.status).toBe(200);
    expect(bobView.body).toEqual({
      equipmentId: 'cam',
      quantity: 1,
      full: [{ startDate: day(3), endDate: day(4) }, { startDate: day(6), endDate: day(7) }],
      mine: [{ startDate: day(9), endDate: day(9) }],
    });
    expect(JSON.stringify(bobView.body)).not.toContain(alice.uid);
    const aliceView = await asAlice('GET', '/api/equipment/cam/schedule');
    // 본인의 승인·대여 중 건도 mine (1인 1개라 같은 날 다시 신청 불가)
    expect(aliceView.body.mine).toEqual([{ startDate: day(3), endDate: day(4) }, { startDate: day(6), endDate: day(7) }]);
  });

  it('승인 건을 본인이 취소하면 예약 현황에서 바로 빠지고, 그 기간에 다른 사람이 신청할 수 있다', async () => {
    const a = await createRental(asAlice, { startDate: day(3), endDate: day(4) });
    await asAdmin('POST', `/api/rentals/${a}/approve`);
    expect((await asBob('GET', '/api/equipment/cam/schedule')).body.full).toEqual([{ startDate: day(3), endDate: day(4) }]);
    expect((await asBob('POST', '/api/rentals', request({ startDate: day(3), endDate: day(3) }))).status).toBe(409);

    expect((await asAlice('POST', `/api/rentals/${a}/cancel`)).status).toBe(200);
    expect((await asBob('GET', '/api/equipment/cam/schedule')).body.full).toEqual([]);
    expect((await getDoc('equipment', 'cam')).reservedCount).toBe(0);
    expect((await asBob('POST', '/api/rentals', request({ startDate: day(3), endDate: day(4) }))).status).toBe(201);
  });

  it('거절된 건도 예약 현황에 나오지 않는다', async () => {
    const a = await createRental(asAlice, { startDate: day(3), endDate: day(4) });
    await asAdmin('POST', `/api/rentals/${a}/reject`, { reason: '점검' });
    const view = await asAlice('GET', '/api/equipment/cam/schedule');
    expect(view.body).toMatchObject({ full: [], mine: [] });
  });

  it('예약 현황: 비로그인 401, 없는 물품 404', async () => {
    expect((await anon('GET', '/api/equipment/cam/schedule')).status).toBe(401);
    expect((await asBob('GET', '/api/equipment/nope/schedule')).status).toBe(404);
  });
});

describe('처리 도중 오류 (실제 Firestore 트랜잭션 원자성)', () => {
  // 장비 문서를 쓰는 순간 실패하도록 저장소를 감싼 앱을 따로 띄운다.
  // 신청 문서 변경은 이미 트랜잭션에 기록된 뒤이므로, 원자성이 깨지면 신청만 바뀐 채로 남게 된다.
  let faultyServer;
  beforeAll(async () => {
    const { createApp } = await import('../src/app.js');
    const { FirestoreUnitOfWork } = await import('../src/repositories/firestore.js');
    const { default: FirebaseAdmin } = await import('../src/infra/FirebaseAdmin.js');
    const { db: firestore, auth } = FirebaseAdmin.getInstance();
    const inner = new FirestoreUnitOfWork(firestore);
    const faultyUow = {
      readOnly: () => inner.readOnly(),
      run: (work) => inner.run((repos) => work({
        ...repos,
        equipment: new Proxy(repos.equipment, {
          get(target, prop) {
            if (prop === 'update') return () => { throw new Error('주입된 저장 실패: equipment.update'); };
            const v = target[prop];
            return typeof v === 'function' ? v.bind(target) : v;
          },
        }),
      })),
    };
    const app = createApp({ uow: faultyUow, verifyToken: (t) => auth.verifyIdToken(t), logger: { info() {} } });
    faultyServer = await new Promise((resolve) => {
      const s = app.listen(0, '127.0.0.1', () => resolve({ base: `http://127.0.0.1:${s.address().port}`, close: () => s.close() }));
    });
  });
  afterAll(() => faultyServer.close());

  it('승인 중 장비 저장이 실패하면 신청 상태도 바뀌지 않는다 (500, 일부만 반영되지 않음)', async () => {
    const id = await createRental(asAlice);
    const res = await client(faultyServer.base, admin.token)('POST', `/api/rentals/${id}/approve`);
    expect(res.status).toBe(500);
    expect(res.body.error.code).toBe('INTERNAL');
    const rental = await getDoc('rentals', id);
    expect(rental.status).toBe('REQUESTED');
    expect(rental.history).toHaveLength(1);
    expect((await getDoc('equipment', 'cam')).reservedCount).toBe(0);
  });

  it('신청 중 장비 저장이 실패하면 신청 문서도 생성되지 않는다', async () => {
    const res = await client(faultyServer.base, alice.token)('POST', '/api/rentals', request());
    expect(res.status).toBe(500);
    expect(await countRentals()).toBe(0);
    expect((await getDoc('equipment', 'cam')).requestCount).toBe(0);
  });
});
