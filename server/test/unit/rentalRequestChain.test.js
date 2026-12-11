// Chain of Responsibility 단위 테스트
import { describe, it, expect } from 'vitest';
import { buildRentalRequestChain, InputHandler } from '../../src/domain/rentalRequestChain.js';

const chain = buildRentalRequestChain(() => new Date('2026-12-20T03:00:00Z')); // 한국 시간 12/20
const valid = { requestId: 'request-0001', equipmentId: 'cam', startDate: '2026-12-20', endDate: '2026-12-26', purpose: '  촬영  ' };
const codeOf = (input) => { try { chain.handle(input); return 'OK'; } catch (e) { return `${e.status} ${e.code}`; } };

describe('대여 신청 입력 검사 체인', () => {
  it('모두 통과하면 다듬은 입력을 돌려준다 (목적 공백 제거)', () => {
    expect(chain.handle(valid)).toEqual({ ...valid, purpose: '촬영' });
  });

  it.each([
    ['요청 id 형식', { requestId: 'short' }, '400 INVALID_INPUT'],
    ['장비 없음', { equipmentId: '' }, '400 INVALID_INPUT'],
    ['날짜 형식', { startDate: '2026/12/21' }, '400 INVALID_INPUT'],
    ['과거 시작일', { startDate: '2026-12-19' }, '400 INVALID_PERIOD'],
    ['종료일 < 시작일', { endDate: '2026-12-19', startDate: '2026-12-21' }, '400 INVALID_PERIOD'],
    ['8일', { endDate: '2026-12-27' }, '400 INVALID_PERIOD'],
    ['목적 공백', { purpose: '   ' }, '400 INVALID_INPUT'],
    ['목적 201자', { purpose: 'a'.repeat(201) }, '400 INVALID_INPUT'],
  ])('%s → %s', (_, patch, expected) => {
    expect(codeOf({ ...valid, ...patch })).toBe(expected);
  });

  it('처음 실패한 처리기에서 멈춘다 (여러 값이 틀리면 앞쪽 오류)', () => {
    let error;
    try { chain.handle({ ...valid, requestId: 'x', purpose: '' }); } catch (e) { error = e; }
    expect(error.message).toBe('요청 식별자가 올바르지 않습니다.');
  });

  it('기존 코드를 바꾸지 않고 새 처리기를 체인 앞에 연결할 수 있다', () => {
    class NoSundayHandler extends InputHandler {
      check({ startDate }) { if (new Date(startDate).getUTCDay() === 0) throw new Error('일요일 시작 불가'); }
    }
    const head = new NoSundayHandler();
    head.setNext(chain);
    expect(() => head.handle(valid)).toThrow('일요일 시작 불가'); // 2026-12-20은 일요일
    expect(head.handle({ ...valid, startDate: '2026-12-21' }).purpose).toBe('촬영');
  });
});
