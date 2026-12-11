// [Chain of Responsibility 패턴] 대여 신청 입력 검사
// 처리기마다 한 가지만 검사하고, 통과하면 다음 처리기로 넘긴다. 처음 실패한 곳에서 400으로 멈춘다.
//   요청 식별자 → 장비 → 날짜 형식 → 기간 → 목적
import { fail } from './errors.js';
import { MAX_DAYS, todayKST, daysBetween } from './period.js';

const DATE_RE = /^\d{4}-\d{2}-\d{2}$/;
const isDate = (v) => typeof v === 'string' && DATE_RE.test(v) && !Number.isNaN(Date.parse(v));

export class InputHandler {
  #next = null;

  /** 다음 처리기를 연결하고, 이어서 연결할 수 있도록 그 처리기를 돌려준다 */
  setNext(handler) {
    this.#next = handler;
    return handler;
  }

  /** 자기 검사를 하고(값을 다듬을 수 있음) 다음 처리기로 넘긴다 */
  handle(input) {
    const checked = this.check(input) ?? input;
    return this.#next ? this.#next.handle(checked) : checked;
  }

  // eslint-disable-next-line no-unused-vars
  check(input) { throw new Error(`${this.constructor.name}.check()를 구현해야 합니다.`); }
}

export class RequestIdHandler extends InputHandler {
  check({ requestId }) {
    if (typeof requestId !== 'string' || !/^[A-Za-z0-9_-]{8,64}$/.test(requestId))
      throw fail(400, 'INVALID_INPUT', '요청 식별자가 올바르지 않습니다.');
  }
}

export class EquipmentIdHandler extends InputHandler {
  check({ equipmentId }) {
    if (typeof equipmentId !== 'string' || !equipmentId) throw fail(400, 'INVALID_INPUT', '장비를 선택해 주세요.');
  }
}

export class DateFormatHandler extends InputHandler {
  check({ startDate, endDate }) {
    if (!isDate(startDate) || !isDate(endDate)) throw fail(400, 'INVALID_INPUT', '대여 시작일과 종료일을 입력해 주세요.');
  }
}

export class PeriodHandler extends InputHandler {
  constructor(clock = () => new Date()) {
    super();
    this.clock = clock;
  }

  check({ startDate, endDate }) {
    if (startDate < todayKST(this.clock())) throw fail(400, 'INVALID_PERIOD', '시작일은 오늘 이후여야 합니다.');
    if (endDate < startDate) throw fail(400, 'INVALID_PERIOD', '종료일은 시작일보다 빠를 수 없습니다.');
    if (daysBetween(startDate, endDate) > MAX_DAYS) throw fail(400, 'INVALID_PERIOD', `대여 기간은 최대 ${MAX_DAYS}일입니다.`);
  }
}

export class PurposeHandler extends InputHandler {
  check(input) {
    const purpose = typeof input.purpose === 'string' ? input.purpose.trim() : '';
    if (!purpose) throw fail(400, 'INVALID_INPUT', '대여 목적을 입력해 주세요.');
    if (purpose.length > 200) throw fail(400, 'INVALID_INPUT', '대여 목적은 200자 이내로 입력해 주세요.');
    return { ...input, purpose }; // 앞뒤 공백을 다듬은 값을 넘긴다
  }
}

/** 대여 신청 검사 체인을 조립한다. 반환값의 handle(body)는 검사를 통과한 입력을 돌려준다 */
export function buildRentalRequestChain(clock) {
  const head = new RequestIdHandler();
  head.setNext(new EquipmentIdHandler())
    .setNext(new DateFormatHandler())
    .setNext(new PeriodHandler(clock))
    .setNext(new PurposeHandler());
  return head;
}
