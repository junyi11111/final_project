// [Facade 패턴] 화면이 서버 API를 쓰는 단 하나의 창구.
// 화면은 "무엇을 할지"(api.approve(id))만 말하고, 토큰 발급·주소·HTTP 메서드·JSON 해석·오류 메시지 변환은
// 이 안에서 처리한다. getToken/fetch를 주입받으므로 브라우저·Firebase 없이 테스트할 수 있다.

export class ApiError extends Error {
  constructor(message, { status = 0, code = 'NETWORK' } = {}) {
    super(message)
    this.name = 'ApiError' // 빌드 시 클래스 이름이 줄어들어도 구분할 수 있도록 명시
    this.status = status
    this.code = code
  }
}

export function createRentalApi({ getToken, fetchImpl = (...a) => fetch(...a), baseUrl = '' }) {
  async function request(method, path, body) {
    let res
    try {
      const token = await getToken()
      res = await fetchImpl(baseUrl + path, {
        method,
        headers: { ...(body ? { 'Content-Type': 'application/json' } : {}), Authorization: `Bearer ${token}` },
        body: body ? JSON.stringify(body) : undefined,
      })
    } catch {
      throw new ApiError('서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.')
    }
    const data = (await res.json().catch(() => null)) ?? {}
    if (!res.ok) {
      throw new ApiError(data.error?.message || `요청 실패 (HTTP ${res.status})`, {
        status: res.status,
        code: data.error?.code || 'HTTP_ERROR',
      })
    }
    return data
  }

  const transition = (action) => (rentalId, body) =>
    request('POST', `/api/rentals/${encodeURIComponent(rentalId)}/${action}`, body)

  return {
    /** 대여 신청. requestId가 같으면 서버가 중복 생성하지 않는다 */
    requestRental: ({ requestId, equipmentId, startDate, endDate, purpose }) =>
      request('POST', '/api/rentals', { requestId, equipmentId, startDate, endDate, purpose }),
    cancel: transition('cancel'),
    approve: transition('approve'),
    reject: (rentalId, reason) => transition('reject')(rentalId, { reason }),
    pickup: transition('pickup'),
    returnRental: transition('return'),
    /** 물품의 예약된 기간(날짜만)과 내 진행 중 신청 기간 */
    getSchedule: (equipmentId) => request('GET', `/api/equipment/${encodeURIComponent(equipmentId)}/schedule`),
    createEquipment: (data) => request('POST', '/api/equipment', data),
    /** 물품 사진 올리기 (관리자). image = data URL */
    uploadEquipmentImage: (equipmentId, image) => request('PUT', `/api/equipment/${encodeURIComponent(equipmentId)}/image`, { image }),
    /** 내 프로필 사진 올리기 / 기본 사진으로 */
    uploadAvatar: (image) => request('PUT', '/api/me/avatar', { image }),
    resetAvatar: () => request('DELETE', '/api/me/avatar'),
    updateEquipment: (id, patch) => request('PATCH', `/api/equipment/${encodeURIComponent(id)}`, patch),
    /** Q&A: 목록(비밀글은 서버가 가려서 줌) · 질문 쓰기 · 답변(관리자) · 삭제(작성자·관리자) */
    listQuestions: () => request('GET', '/api/questions'),
    askQuestion: ({ title, content, secret }) => request('POST', '/api/questions', { title, content, secret }),
    updateQuestion: (id, { title, content, secret }) => request('PATCH', `/api/questions/${encodeURIComponent(id)}`, { title, content, secret }),
    answerQuestion: (id, content) => request('PUT', `/api/questions/${encodeURIComponent(id)}/answer`, { content }),
    deleteQuestion: (id) => request('DELETE', `/api/questions/${encodeURIComponent(id)}`),
  }
}
