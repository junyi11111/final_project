// [Adapter 패턴] Firebase가 주는 형식을 화면이 기대하는 형식으로 바꾼다.
//  1) 오류: Firebase Auth / Firestore / 서버 API(ApiError)의 서로 다른 오류 → 한국어 메시지 문자열 하나
//  2) 문서: Firestore DocumentSnapshot(+Timestamp) → 평범한 객체 { id, ...필드 } (+Date)
// Firebase SDK를 import하지 않으므로(모양만 보고 판단) 브라우저 없이 테스트할 수 있다.

const MESSAGES = {
  // Firebase Auth
  'auth/invalid-credential': '이메일 또는 비밀번호가 올바르지 않습니다.',
  'auth/invalid-email': '이메일 형식이 올바르지 않습니다.',
  'auth/email-already-in-use': '이미 가입된 이메일입니다.',
  'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
  'auth/too-many-requests': '시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',
  'auth/network-request-failed': '네트워크 연결을 확인해 주세요.',
  // Firestore (Security Rules 거절 등)
  'permission-denied': '권한이 없거나 지금 상태에서는 변경할 수 없습니다.',
  unavailable: '서버에 연결할 수 없습니다. 인터넷 연결을 확인해 주세요.',
  'not-found': '대상을 찾을 수 없습니다. 새로고침 후 다시 시도해 주세요.',
  unauthenticated: '로그인이 필요합니다. 다시 로그인해 주세요.',
}

/**
 * @param {unknown} err Firebase 오류, 서버 API 오류(ApiError) 또는 일반 Error
 * @param {string} fallback 알 수 없는 오류일 때 앞에 붙일 문구 (예: '목록을 불러오지 못했습니다.')
 * @param {Record<string,string>} [overrides] 이 화면에서만 다르게 안내할 코드별 문구
 */
export function toUserMessage(err, fallback = '처리하지 못했습니다.', overrides = {}) {
  const code = err?.code
  if (code && overrides[code]) return overrides[code]
  if (err?.name === 'ApiError') return err.message // 서버가 이미 한국어로 보냄
  if (code && MESSAGES[code]) return MESSAGES[code]
  return `${fallback} (${code || err?.message || '알 수 없는 오류'})`
}

const isTimestamp = (v) => v != null && typeof v === 'object' && typeof v.toDate === 'function'

function convert(value) {
  if (isTimestamp(value)) return value.toDate()
  if (Array.isArray(value)) return value.map(convert)
  if (value && typeof value === 'object' && !(value instanceof Date)) {
    return Object.fromEntries(Object.entries(value).map(([k, v]) => [k, convert(v)]))
  }
  return value
}

/** Firestore 문서 → { id, ...필드 }. Timestamp는 Date로 (배열·중첩 객체 포함, 예: history[].at) */
export function fromSnapshot(snap) {
  return { id: snap.id, ...convert(snap.data()) }
}

/** 최신순 정렬 (createdAt이 아직 없으면 맨 앞) */
const LATEST = Number.MAX_SAFE_INTEGER
export const newestFirst = (a, b) => (b.createdAt?.getTime() ?? LATEST) - (a.createdAt?.getTime() ?? LATEST)
