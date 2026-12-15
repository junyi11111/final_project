import { describe, it, expect } from 'vitest'
import { personLabel } from '../src/users/personLabel'

describe('personLabel', () => {
  it('이름(학번)', () => expect(personLabel({ displayName: '김학우', studentId: '2026112345' })).toBe('김학우(2026112345)'))
  it('바뀐 이름을 신청 당시 이름보다 먼저 쓴다', () => expect(personLabel({ displayName: '새이름' }, '옛이름')).toBe('새이름'))
  it('사용자 문서가 없으면 신청 당시 이름', () => expect(personLabel(undefined, '옛이름')).toBe('옛이름'))
})
