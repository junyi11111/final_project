// [Observer 패턴] 처리 결과 알림
// Subject(NotificationCenter)는 구독자 목록만 알고, 알림이 오면 모두에게 전달한다.
// 화면(발행자)은 notifications.success('...')만 부르고, 누가 어떻게 보여 주는지는 모른다.
// 구독자(Observer): <Toaster> — 화면 구석에 잠시 표시. 필요하면 다른 구독자(기록, 소리 등)를 추가할 수 있다.

export class NotificationCenter {
  #listeners = new Set()
  #nextId = 1

  /** @param {(n: {id:number, type:'success'|'error'|'info', message:string}) => void} listener
   *  @returns 구독 해제 함수 */
  subscribe(listener) {
    this.#listeners.add(listener)
    return () => this.#listeners.delete(listener)
  }

  notify(type, message) {
    const notification = { id: this.#nextId++, type, message }
    for (const listener of [...this.#listeners]) {
      try {
        listener(notification)
      } catch (err) {
        console.error('알림 구독자 오류', err) // 한 구독자의 오류가 다른 구독자를 막지 않게
      }
    }
    return notification
  }

  success(message) { return this.notify('success', message) }
  error(message) { return this.notify('error', message) }
  info(message) { return this.notify('info', message) }

  get size() { return this.#listeners.size }
}

/** 앱 전체에서 쓰는 알림 센터 */
export const notifications = new NotificationCenter()
