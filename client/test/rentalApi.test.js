// Facade 단위 테스트: 가짜 fetch·토큰으로 서버 없이 확인한다
import { describe, it, expect } from 'vitest'
import { createRentalApi, ApiError } from '../src/api/rentalApi.js'

function setup(response = { status: 200, body: { ok: true } }) {
  const calls = []
  const fetchImpl = async (url, init) => {
    calls.push({ url, ...init, body: init.body && JSON.parse(init.body) })
    if (response instanceof Error) throw response
    return { ok: response.status < 400, status: response.status, json: async () => response.body }
  }
  return { api: createRentalApi({ getToken: async () => 'TOKEN', fetchImpl }), calls }
}

describe('rentalApi (Facade)', () => {
  it.each([
    ['approve', (a) => a.approve('r1'), 'POST', '/api/rentals/r1/approve', undefined],
    ['cancel', (a) => a.cancel('r1'), 'POST', '/api/rentals/r1/cancel', undefined],
    ['pickup', (a) => a.pickup('r1'), 'POST', '/api/rentals/r1/pickup', undefined],
    ['returnRental', (a) => a.returnRental('r1'), 'POST', '/api/rentals/r1/return', undefined],
    ['reject', (a) => a.reject('r1', '사유'), 'POST', '/api/rentals/r1/reject', { reason: '사유' }],
    ['createEquipment', (a) => a.createEquipment({ name: 'A' }), 'POST', '/api/equipment', { name: 'A' }],
    ['updateEquipment', (a) => a.updateEquipment('cam', { active: false }), 'PATCH', '/api/equipment/cam', { active: false }],
  ])('%s → 올바른 주소·메서드·토큰으로 호출', async (_, call, method, url, body) => {
    const { api, calls } = setup()
    await call(api)
    expect(calls[0]).toMatchObject({ method, url, body })
    expect(calls[0].headers.Authorization).toBe('Bearer TOKEN')
  })

  it('requestRental은 필요한 필드만 보낸다', async () => {
    const { api, calls } = setup({ status: 201, body: { id: 'x', duplicate: false } })
    const res = await api.requestRental({ requestId: 'x', equipmentId: 'cam', startDate: 'a', endDate: 'b', purpose: 'p', extra: 1 })
    expect(res).toEqual({ id: 'x', duplicate: false })
    expect(calls[0].body).toEqual({ requestId: 'x', equipmentId: 'cam', startDate: 'a', endDate: 'b', purpose: 'p' })
  })

  it('id 안의 특수문자를 주소에 안전하게 넣는다', async () => {
    const { api, calls } = setup()
    await api.approve('a/b')
    expect(calls[0].url).toBe('/api/rentals/a%2Fb/approve')
  })

  it('서버 오류는 서버의 한국어 메시지·코드를 담은 ApiError', async () => {
    const { api } = setup({ status: 409, body: { error: { code: 'PERIOD_CONFLICT', message: '기간이 겹칩니다.' } } })
    await expect(api.approve('r1')).rejects.toMatchObject({ name: 'ApiError', status: 409, code: 'PERIOD_CONFLICT', message: '기간이 겹칩니다.' })
  })

  it('JSON이 아닌 오류 응답(502 등)도 상태 코드로 안내', async () => {
    const { api } = setup({ status: 502, body: undefined })
    const err = await api.cancel('r1').catch((e) => e)
    expect(err).toBeInstanceOf(ApiError)
    expect(err.message).toBe('요청 실패 (HTTP 502)')
  })

  it('네트워크 실패는 연결 안내 메시지', async () => {
    const { api } = setup(new TypeError('Failed to fetch'))
    await expect(api.cancel('r1')).rejects.toMatchObject({ code: 'NETWORK', message: expect.stringContaining('서버에 연결할 수 없습니다') })
  })
})
