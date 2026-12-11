// Template Method 단위 테스트: 공통 골격이 순서·이력 기록을 보장하는지 확인한다
import { describe, it, expect, beforeEach } from 'vitest';
import { RentalTransitionCommand } from '../../src/commands/RentalTransitionCommand.js';
import {
  CreateRentalCommand, ApproveRentalCommand, RejectRentalCommand,
  CancelRentalCommand, PickupRentalCommand, ReturnRentalCommand,
} from '../../src/commands/rentalCommands.js';
import { InMemoryUnitOfWork } from '../../src/repositories/memory.js';

const NOW = new Date('2026-12-20T00:00:00Z');
const alice = { uid: 'alice', displayName: 'Alice' };
const admin = { uid: 'admin' };

// 저장소 호출 순서를 기록하는 UnitOfWork 래퍼
function recordingUow(inner, log) {
  const wrap = (name, repo) => new Proxy(repo, {
    get(target, prop) {
      const v = target[prop];
      if (typeof v !== 'function') return v;
      return (...args) => {
        log.push(`${['create', 'update'].includes(prop) ? 'write' : 'read'}:${name}.${String(prop)}`);
        return v.apply(target, args);
      };
    },
  });
  return { run: (work) => inner.run((r) => work({ rentals: wrap('rentals', r.rentals), equipment: wrap('equipment', r.equipment), users: r.users })) };
}

let uow;
const ctx = (user, u = uow) => ({ uow: u, clock: () => NOW, user });

beforeEach(async () => {
  uow = new InMemoryUnitOfWork({
    equipment: { cam: { name: '카메라', active: true, requestCount: 0, reservedCount: 0, rentCount: 0, currentRentalId: null } },
  });
  await new CreateRentalCommand({ requestId: 'r1', equipmentId: 'cam', startDate: '2026-12-21', endDate: '2026-12-22', purpose: '촬영' })
    .execute(ctx(alice));
});

describe('RentalTransitionCommand (Template Method)', () => {
  it('훅을 정해진 순서로 호출한다', async () => {
    const calls = [];
    class Spy extends RentalTransitionCommand {
      authorize() { calls.push('authorize'); }
      transition(current) { calls.push('transition'); return current.reject(); }
      async loadRelated() { calls.push('loadRelated'); return null; }
      async check() { calls.push('check'); }
      extraFields() { calls.push('extraFields'); return {}; }
      updateRelated() { calls.push('updateRelated'); }
    }
    await new Spy('r1').execute(ctx(admin));
    expect(calls).toEqual(['authorize', 'transition', 'loadRelated', 'check', 'extraFields', 'updateRelated']);
  });

  it('transition만 구현해도 동작하고, 상태·시각·이력이 공통으로 기록된다', async () => {
    class MinimalReject extends RentalTransitionCommand {
      transition(current) { return current.reject(); }
    }
    expect(await new MinimalReject('r1').execute(ctx(admin))).toBe('REJECTED');
    const r = uow.snapshot().rentals.r1;
    expect(r.updatedAt).toEqual(NOW);
    expect(r.history.at(-1)).toEqual({ status: 'REJECTED', by: 'admin', at: NOW });
  });

  it('transition을 구현하지 않으면 오류', async () => {
    await expect(new RentalTransitionCommand('r1').execute(ctx(admin))).rejects.toThrow(/transition\(\)을 구현/);
  });

  it('조건 확인(check)에서 거절되면 아무것도 쓰지 않는다', async () => {
    class Blocked extends RentalTransitionCommand {
      transition(current) { return current.approve(); }
      check() { throw Object.assign(new Error('막힘'), { status: 409 }); }
    }
    await expect(new Blocked('r1').execute(ctx(admin))).rejects.toThrow('막힘');
    expect(uow.snapshot().rentals.r1.status).toBe('REQUESTED');
  });

  it.each([
    ['승인', () => new ApproveRentalCommand('r1'), admin],
    ['거절', () => new RejectRentalCommand('r1', '사유'), admin],
    ['취소', () => new CancelRentalCommand('r1'), alice],
  ])('%s: 모든 읽기가 쓰기보다 먼저 실행된다 (트랜잭션 규칙)', async (_, make, user) => {
    const log = [];
    await make().execute(ctx(user, recordingUow(uow, log)));
    const firstWrite = log.findIndex((l) => l.startsWith('write'));
    expect(firstWrite).toBeGreaterThan(0);
    expect(log.slice(firstWrite).every((l) => l.startsWith('write'))).toBe(true);
  });

  it('수령·반납도 읽기 → 쓰기 순서를 지킨다', async () => {
    await new ApproveRentalCommand('r1').execute(ctx(admin));
    for (const cmd of [new PickupRentalCommand('r1'), new ReturnRentalCommand('r1')]) {
      const log = [];
      await cmd.execute(ctx(admin, recordingUow(uow, log)));
      const firstWrite = log.findIndex((l) => l.startsWith('write'));
      expect(log.slice(firstWrite).every((l) => l.startsWith('write'))).toBe(true);
      expect(log.filter((l) => l.startsWith('write'))).toEqual(['write:rentals.update', 'write:equipment.update']);
    }
  });
});
