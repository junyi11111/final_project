// [Command 패턴] 장비 관리 명령 (관리자)
import { fail } from '../domain/errors.js';

export class CreateEquipmentCommand {
  /** @param {{name, category, description?, active?}} data 검사를 마친 입력 */
  constructor(data) { this.data = data; }

  execute({ uow, clock }) {
    const now = clock();
    return uow.run(async ({ equipment }) => equipment.create(null, {
      description: '',
      ...this.data,
      active: this.data.active ?? true,
      requestCount: 0,
      reservedCount: 0,
      rentCount: 0,
      currentRentalId: null,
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
    return uow.run(async ({ equipment }) => {
      const item = await equipment.findById(this.targetId);
      if (!item) throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
      if (this.patch.active === false && item.currentRentalId)
        throw fail(409, 'EQUIPMENT_IN_USE', '대여 중인 장비는 비활성화할 수 없습니다.');
      equipment.update(item.id, { ...this.patch, updatedAt: clock() });
      return item.id;
    });
  }
}
