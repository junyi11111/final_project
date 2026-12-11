// Repository + Unit of Work 단위 테스트 (DB 없이 메모리 구현으로 업무 규칙 검증)
import { describe, it, expect, beforeEach, afterEach } from 'vitest';
import { createApp } from '../../src/app.js';
import { InMemoryUnitOfWork } from '../../src/repositories/memory.js';

const day = (n) => new Date(Date.now() + 9 * 3600e3 + n * 86400e3).toISOString().slice(0, 10);

let uow;
let server;
let base;

// 토큰 문자열을 그대로 uid로 쓰는 가짜 인증
const verifyToken = async (token) => ({ uid: token, email: `${token}@test.dev` });
const call = (token) => async (method, path, body) => {
  const res = await fetch(base + path, {
    method,
    headers: { 'Content-Type': 'application/json', Authorization: `Bearer ${token}` },
    body: body ? JSON.stringify(body) : undefined,
  });
  return { status: res.status, body: await res.json() };
};

beforeEach(async () => {
  uow = new InMemoryUnitOfWork({
    users: {
      admin: { role: 'admin', displayName: '관리자' },
      alice: { role: 'user', displayName: 'Alice' },
    },
    equipment: {
      cam: { name: '카메라', active: true, requestCount: 0, reservedCount: 0, rentCount: 0, currentRentalId: null },
    },
  });
  await new Promise((resolve) => {
    server = createApp({ uow, verifyToken, logger: { info() {} } }).listen(0, '127.0.0.1', () => {
      base = `http://127.0.0.1:${server.address().port}`;
      resolve();
    });
  });
});
afterEach(() => server.close());

const newRequest = (id = 'request-0001') => ({ requestId: id, equipmentId: 'cam', startDate: day(2), endDate: day(3), purpose: '촬영' });

describe('InMemoryUnitOfWork', () => {
  it('Firestore 없이 신청 → 승인 흐름이 동작한다 (같은 인터페이스)', async () => {
    expect((await call('alice')('POST', '/api/rentals', newRequest())).status).toBe(201);
    expect((await call('admin')('POST', '/api/rentals/request-0001/approve')).status).toBe(200);
    const data = uow.snapshot();
    expect(data.rentals['request-0001'].status).toBe('APPROVED');
    expect(data.equipment.cam.reservedCount).toBe(1);
  });

  it('작업 중 예외가 나면 아무것도 저장되지 않는다 (rollback)', async () => {
    await expect(uow.run(async ({ rentals, equipment }) => {
      rentals.create('x', { status: 'REQUESTED' });
      equipment.update('cam', { requestCount: 99 });
      throw new Error('중간 실패');
    })).rejects.toThrow('중간 실패');
    const data = uow.snapshot();
    expect(data.rentals?.x).toBeUndefined();
    expect(data.equipment.cam.requestCount).toBe(0);
  });

  it('승인 중 장비 저장 실패를 주입하면 신청 상태도 그대로다', async () => {
    await call('alice')('POST', '/api/rentals', newRequest());
    uow.failOnWrite('equipment.update');
    const res = await call('admin')('POST', '/api/rentals/request-0001/approve');
    expect(res.status).toBe(500);
    const data = uow.snapshot();
    expect(data.rentals['request-0001'].status).toBe('REQUESTED');
    expect(data.equipment.cam.reservedCount).toBe(0);
  });

  it('반납 중 장비 저장 실패 → 대여 중 상태와 장비 정보가 그대로 유지된다', async () => {
    await call('alice')('POST', '/api/rentals', newRequest());
    await call('admin')('POST', '/api/rentals/request-0001/approve');
    await call('admin')('POST', '/api/rentals/request-0001/pickup');
    uow.failOnWrite('equipment.update');
    expect((await call('admin')('POST', '/api/rentals/request-0001/return')).status).toBe(500);
    const data = uow.snapshot();
    expect(data.rentals['request-0001'].status).toBe('RENTED');
    expect(data.equipment.cam.currentRentalId).toBe('request-0001');
    expect(data.equipment.cam.rentCount).toBe(0);
  });

  it('run()은 순서대로 실행되어 동시 요청도 한 건씩 처리된다', async () => {
    const results = await Promise.all([
      call('alice')('POST', '/api/rentals', newRequest('request-A001')),
      call('alice')('POST', '/api/rentals', { ...newRequest('request-B001') }),
    ]);
    // 같은 사용자·같은 기간이므로 두 번째는 중복으로 거절되어야 한다
    expect(results.map((r) => r.status).sort()).toEqual([201, 409]);
    expect(Object.keys(uow.snapshot().rentals)).toHaveLength(1);
  });
});
