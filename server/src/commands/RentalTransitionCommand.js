// [Template Method 패턴] 대여 상태 변경 명령의 공통 골격
//
// execute()가 처리 순서를 고정하고, 하위 명령은 달라지는 단계(훅)만 재정의한다.
//   1) 신청 조회 (없으면 404)          ─┐
//   2) authorize  : 권한 확인            │ 읽기 단계
//   3) transition : 상태 전이 (State)    │ (Firestore 트랜잭션 규칙: 모든 읽기는 쓰기보다 먼저)
//   4) loadRelated: 장비 등 추가 조회    │
//   5) check      : 추가 조건 확인      ─┘
//   6) 신청 저장 (상태·시각·이력 + extraFields)  ─┐ 쓰기 단계
//   7) updateRelated: 장비 등 갱신                ─┘
// 하위 클래스는 execute()를 재정의하지 않는다. 그래서 '읽기 → 쓰기' 순서와 이력 기록이 항상 지켜진다.
import { fail } from '../domain/errors.js';
import { stateOf } from '../domain/rentalState.js';

export class RentalTransitionCommand {
  constructor(rentalId) {
    this.targetId = rentalId;
  }

  /** 템플릿 메서드: 순서를 바꾸지 말 것 */
  execute({ uow, clock, user }) {
    return uow.run(async (repos) => {
      // ---- 읽기 단계 ----
      const rental = await repos.rentals.findById(this.targetId);
      if (!rental) throw fail(404, 'NOT_FOUND', '신청을 찾을 수 없습니다.');
      this.authorize(rental, user);
      const current = stateOf(rental.status);
      const next = this.transition(current);
      const related = await this.loadRelated(repos, rental, current, next);
      await this.check(repos, rental, related);

      // ---- 쓰기 단계 ----
      const now = clock();
      repos.rentals.update(rental.id, {
        ...this.extraFields(),
        status: next.code,
        updatedAt: now,
        history: [...rental.history, { status: next.code, by: user.uid, at: now }],
      });
      this.updateRelated(repos, { rental, related, current, next, now });
      return next.code;
    });
  }

  // ---- 훅 메서드 (기본 동작) ----

  /** 권한 확인. 기본: 추가 확인 없음 (관리자 확인은 라우트에서 처리) */
  // eslint-disable-next-line no-unused-vars
  authorize(rental, user) {}

  /** 반드시 재정의: 현재 상태에서 다음 상태를 얻는다 (허용되지 않으면 State가 409) */
  // eslint-disable-next-line no-unused-vars
  transition(current) {
    throw new Error(`${this.constructor.name}.transition()을 구현해야 합니다.`);
  }

  /** 추가로 읽을 데이터. 기본: 없음 */
  // eslint-disable-next-line no-unused-vars
  async loadRelated(repos, rental, current, next) { return null; }

  /** 추가 조건 확인. 기본: 없음 */
  // eslint-disable-next-line no-unused-vars
  async check(repos, rental, related) {}

  /** 신청 문서에 함께 저장할 필드. 기본: 없음 */
  extraFields() { return {}; }

  /** 관련 문서 갱신. 기본: 없음 */
  // eslint-disable-next-line no-unused-vars
  updateRelated(repos, ctx) {}
}

/** 장비 문서를 읽어 오는 공통 훅 (없으면 404) */
export async function loadEquipment(repos, rental, { inactiveAs409 = false } = {}) {
  const item = await repos.equipment.findById(rental.equipmentId);
  if (inactiveAs409) {
    if (!item || !item.active) throw fail(409, 'EQUIPMENT_INACTIVE', '비활성화된 장비는 승인할 수 없습니다.');
  } else if (!item) {
    throw fail(404, 'NOT_FOUND', '장비를 찾을 수 없습니다.');
  }
  return item;
}
