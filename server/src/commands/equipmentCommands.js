// [Command 패턴] 장비 관리 명령 (관리자)
import { fail } from '../domain/errors.js';
import { stateOf } from '../domain/rentalState.js';
import { busiestDay, quantityOf, todayKST } from '../domain/period.js';

export class CreateEquipmentCommand {
  /** @param {{name, category, description?, quantity?, active?}} data 검사를 마친 입력 */
  constructor(data) { this.data = data; }

  execute({ uow, clock }) {
    const now = clock();
    return uow.run(async ({ equipment }) => equipment.create(null, {
      description: '',
      ...this.data,
      quantity: this.data.quantity ?? 1,
      active: this.data.active ?? true,
      requestCount: 0,
      reservedCount: 0,
      rentCount: 0,
      rentedCount: 0,
      createdAt: now,
      updatedAt: now,
    }));
  }
}

// 삭제 대신 비활성화: 대여 이력이 장비를 참조하므로 문서를 지우지 않는다
export class UpdateEquipmentCommand {
  constructor(equipmentId, patch) {
    this.targetId = equipmentId;
    this.patch = patch;
  }

  execute({ uow, clock }) {
    const now = clock();
    return uow.run(async ({ equipment, rentals }) => {
      const item = await equipment.findById(this.targetId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (this.patch.active === false && (item.rentedCount || 0) > 0)
        throw fail(409, 'EQUIPMENT_IN_USE', '대여 중인 장비는 비활성화할 수 없습니다.');
      // 수량을 줄일 때: 지금 나가 있는 수나, 앞으로 승인된 날 중 가장 많이 나가는 수보다 적게 할 수 없다
      if (this.patch.quantity !== undefined && this.patch.quantity < quantityOf(item)) {
        const today = todayKST(now);
        const holding = (await rentals.findByEquipment(item.id))
          .filter((r) => stateOf(r.status).holdsEquipment && r.endDate >= today);
        const far = holding.reduce((m, r) => (r.endDate > m ? r.endDate : m), today);
        const peak = Math.max(item.rentedCount || 0, busiestDay(holding, { startDate: today, endDate: far }).count);
        if (this.patch.quantity < peak)
          throw fail(409, 'QUANTITY_TOO_LOW', `이미 ${peak}개가 대여·승인되어 있어 수량을 ${this.patch.quantity}개로 줄일 수 없습니다.`);
      }
      equipment.update(item.id, { ...this.patch, updatedAt: now });
      return item.id;
    });
  }
}
