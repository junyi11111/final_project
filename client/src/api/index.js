// 앱 전체에서 쓰는 API 창구 (현재 로그인한 사용자의 ID 토큰을 사용)
import { auth } from '../firebase'
import { createRentalApi } from './rentalApi'

export { ApiError } from './rentalApi'
export const api = createRentalApi({ getToken: () => auth.currentUser.getIdToken() })
