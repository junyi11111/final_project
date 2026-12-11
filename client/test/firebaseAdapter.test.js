// Adapter 단위 테스트: Firebase SDK 없이 오류·문서 모양만 흉내 내어 확인한다
import { describe, it, expect } from 'vitest'
import { toUserMessage, fromSnapshot, newestFirst } from '../src/adapters/firebase.js'
import { ApiError } from '../src/api/rentalApi.js'

const fbError = (code) => Object.assign(new Error(`Firebase: Error (${code}).`), { code })
const ts = (iso) => ({ toDate: () => new Date(iso) }) // Firestore Timestamp 흉내

describe('toUserMessage (오류 Adapter)', () => {
  it.each([
    ['auth/invalid-credential', '이메일 또는 비밀번호가 올바르지 않습니다.'],
    ['auth/email-already-in-use', '이미 가입된 이메일입니다.'],
    ['permission-denied', '권한이 없거나 지금 상태에서는 변경할 수 없습니다.'],
    ['unavailable', '서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.'],
  ])('Firebase %s → 한국어', (code, message) => {
    expect(toUserMessage(fbError(code), '실패')).toBe(message)
  })

  it('서버 API 오류는 서버가 보낸 한국어 메시지를 그대로 사용', () => {
    const err = new ApiError('같은 장비의 승인된 대여와 기간이 겹칩니다.', { status: 409, code: 'PERIOD_CONFLICT' })
    expect(toUserMessage(err, '실패')).toBe('같은 장비의 승인된 대여와 기간이 겹칩니다.')
  })

  it('화면별 문구(overrides)가 공통 문구보다 우선', () => {
    expect(toUserMessage(fbError('permission-denied'), '실패', { 'permission-denied': '메모는 신청 상태에서만 수정할 수 있습니다.' }))
      .toBe('메모는 신청 상태에서만 수정할 수 있습니다.')
  })

  it('모르는 오류는 기본 문구 + 코드', () => {
    expect(toUserMessage(fbError('resource-exhausted'), '목록을 불러오지 못했습니다.'))
      .toBe('목록을 불러오지 못했습니다. (resource-exhausted)')
    expect(toUserMessage(new Error('boom'), '실패')).toBe('실패 (boom)')
    expect(toUserMessage(undefined, '실패')).toBe('실패 (알 수 없는 오류)')
  })
})

describe('fromSnapshot (문서 Adapter)', () => {
  it('id를 붙이고 Timestamp를 Date로 바꾼다 (배열 안 history[].at 포함)', () => {
    const snap = {
      id: 'r1',
      data: () => ({
        status: 'APPROVED',
        createdAt: ts('2026-12-01T00:00:00Z'),
        history: [{ status: 'REQUESTED', at: ts('2026-12-01T00:00:00Z') }, { status: 'APPROVED', at: ts('2026-12-02T00:00:00Z') }],
        memo: '',
        currentRentalId: null,
      }),
    }
    const r = fromSnapshot(snap)
    expect(r.id).toBe('r1')
    expect(r.createdAt).toBeInstanceOf(Date)
    expect(r.history[1].at.toISOString()).toBe('2026-12-02T00:00:00.000Z')
    expect(r).toMatchObject({ status: 'APPROVED', memo: '', currentRentalId: null })
  })

  it('newestFirst: 최신순, 시각이 아직 없는 문서(서버 시각 대기 중)는 맨 앞', () => {
    const list = [
      { id: 'old', createdAt: new Date('2026-12-01') },
      { id: 'pending', createdAt: null },
      { id: 'new', createdAt: new Date('2026-12-05') },
    ]
    expect(list.sort(newestFirst).map((r) => r.id)).toEqual(['pending', 'new', 'old'])
  })
})
