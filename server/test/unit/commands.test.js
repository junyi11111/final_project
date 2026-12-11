// Command 패턴 단위 테스트: HTTP 없이 명령 객체를 CommandBus로 직접 실행한다
import { describe, it, expect, beforeEach } from 'vitest';
import { CommandBus } from '../../src/commands/CommandBus.js';
import {
  CreateRentalCommand, ApproveRentalCommand, CancelRentalCommand, PickupRentalCommand, ReturnRentalCommand,
} from '../../src/commands/rentalCommands.js';
import { InMemoryUnitOfWork } from '../../src/repositories/memory.js';

const NOW = new Date('2026-12-20T00:00:00Z');
const alice = { uid: 'alice', displayName: 'Alice' };
const admin = { uid: 'admin', role: 'admin' };

let uow;
let bus;
let logs;

beforeEach(() => {
  uow = new InMemoryUnitOfWork({
    equipment: { cam: { name: '카메라', active: true, requestCount: 0, reservedCount: 0, rentCount: 0, currentRentalId: null } },
  });
  logs = [];
  bus = new CommandBus({ uow, clock: () => NOW, logger: { info: (m) => logs.push(m) } });
});

const create = (id = 'r1', period = { startDate: '2026-12-21', endDate: '2026-12-22' }) =>
  bus.execute(new CreateRentalCommand({ requestId: id, equipmentId: 'cam', purpose: '촬영', ...period }), { user: alice });

describe('대여 명령 (Command)', () => {
  it('명령을 순서대로 실행하면 신청 → 승인 → 수령 → 반납이 된다', async () => {
    expect(await create()).toEqual({ id: 'r1', duplicate: false });
    expect(await bus.execute(new ApproveRentalCommand('r1'), { user: admin })).toBe('APPROVED');
    expect(await bus.execute(new PickupRentalCommand('r1'), { user: admin })).toBe('RENTED');
    expect(await bus.execute(new ReturnRentalCommand('r1'), { user: admin })).toBe('RETURNED');
    const { rentals, equipment } = uow.snapshot();
    expect(rentals.r1.history.map((h) => h.status)).toEqual(['REQUESTED', 'APPROVED', 'RENTED', 'RETURNED']);
    expect(rentals.r1.updatedAt).toEqual(NOW); // 주입한 clock 사용
    expect(equipment.cam).toMatchObject({ rentCount: 1, reservedCount: 0, currentRentalId: null });
  });

  it('명령은 실행 사용자(context.user)로 권한을 판단한다: 다른 사람의 취소는 403', async () => {
    await create();
    await expect(bus.execute(new CancelRentalCommand('r1'), { user: { uid: 'bob' } }))
      .rejects.toMatchObject({ status: 403, code: 'FORBIDDEN' });
    expect(uow.snapshot().rentals.r1.status).toBe('REQUESTED');
  });

  it('같은 명령 객체를 다시 실행해도 상태 규칙 때문에 두 번 반영되지 않는다', async () => {
    await create();
    const approve = new ApproveRentalCommand('r1');
    await bus.execute(approve, { user: admin });
    await expect(bus.execute(approve, { user: admin })).rejects.toMatchObject({ status: 409, code: 'INVALID_STATE' });
    expect(uow.snapshot().equipment.cam.reservedCount).toBe(1);
  });
});

describe('CommandBus (Invoker)', () => {
  it('성공·실패 모두 명령 이름·대상·사용자·결과를 로그로 남긴다', async () => {
    await create();
    await bus.execute(new CancelRentalCommand('r1'), { user: { uid: 'bob' } }).catch(() => {});
    expect(logs[0]).toMatch(/\[command\] CreateRentalCommand target=r1 user=alice result=ok \d+ms/);
    expect(logs[1]).toMatch(/\[command\] CancelRentalCommand target=r1 user=bob result=FORBIDDEN/);
  });

  it('명령 실행에 필요한 uow·clock·user를 context로 넣어 준다', async () => {
    let seen;
    await bus.execute({ execute: (ctx) => { seen = ctx; } }, { user: alice });
    expect(seen.uow).toBe(uow);
    expect(seen.clock()).toBe(NOW);
    expect(seen.user).toBe(alice);
  });
});
