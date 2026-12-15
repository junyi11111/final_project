// 관리자 화면에서 사람을 표시하는 방식: 이름(학번). 동명이인을 학번으로 구분한다.
// 이름은 users 문서(실시간)에서 읽고, 문서가 없으면 신청 당시 저장된 이름을 쓴다.
export function personLabel(user, fallbackName = '') {
  const name = user?.displayName || fallbackName || user?.email || '알 수 없음'
  return user?.studentId ? `${name}(${user.studentId})` : name
}
