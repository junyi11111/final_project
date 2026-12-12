// Observer 단위 테스트
import { describe, it, expect, vi } from 'vitest'
import { NotificationCenter } from '../src/notify/NotificationCenter.js'

describe('NotificationCenter (Observer)', () => {
  it('발행한 알림을 모든 구독자가 받는다', () => {
    const center = new NotificationCenter()
    const a = vi.fn()
    const b = vi.fn()
    center.subscribe(a)
    center.subscribe(b)
    center.success('신청이 접수되었습니다.')
    expect(a).toHaveBeenCalledWith({ id: 1, type: 'success', message: '신청이 접수되었습니다.' })
    expect(b).toHaveBeenCalledTimes(1)
  })

  it('구독 해제하면 더 이상 받지 않는다 (화면이 사라질 때)', () => {
    const center = new NotificationCenter()
    const a = vi.fn()
    const off = center.subscribe(a)
    off()
    center.info('x')
    expect(a).not.toHaveBeenCalled()
    expect(center.size).toBe(0)
  })

  it('구독자가 없어도 발행은 오류 없이 끝난다', () => {
    expect(new NotificationCenter().error('실패').type).toBe('error')
  })

  it('한 구독자의 오류가 다른 구독자 전달을 막지 않는다', () => {
    const center = new NotificationCenter()
    const spy = vi.spyOn(console, 'error').mockImplementation(() => {})
    const after = vi.fn()
    center.subscribe(() => { throw new Error('고장') })
    center.subscribe(after)
    center.success('ok')
    expect(after).toHaveBeenCalled()
    spy.mockRestore()
  })

  it('알림마다 고유 id (같은 문구를 연달아 보내도 구분)', () => {
    const center = new NotificationCenter()
    const ids = [center.success('같음').id, center.success('같음').id]
    expect(ids[0]).not.toBe(ids[1])
  })

  it('알림 처리 중에 구독 해제해도 이번 알림은 모두에게 전달된다', () => {
    const center = new NotificationCenter()
    const second = vi.fn()
    let off
    off = center.subscribe(() => off())
    center.subscribe(second)
    center.info('x')
    expect(second).toHaveBeenCalledTimes(1)
  })
})
