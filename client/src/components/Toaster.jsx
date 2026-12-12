// [Observer] NotificationCenter를 구독해 알림을 화면 오른쪽 아래에 잠시 보여 준다
import { useEffect, useState } from 'react'
import { notifications } from '../notify/NotificationCenter'

const SHOW_MS = 3500

export default function Toaster({ center = notifications }) {
  const [items, setItems] = useState([])

  useEffect(() => {
    const timers = new Set()
    const unsubscribe = center.subscribe((n) => {
      setItems((list) => [...list.slice(-2), n]) // 최대 3개
      const t = setTimeout(() => {
        setItems((list) => list.filter((x) => x.id !== n.id))
        timers.delete(t)
      }, SHOW_MS)
      timers.add(t)
    })
    return () => {
      unsubscribe()
      timers.forEach(clearTimeout)
    }
  }, [center])

  return (
    <div className="toaster" role="status" aria-live="polite">
      {items.map((n) => (
        <div key={n.id} className={`toast ${n.type}`}>
          {n.message}
          <button type="button" aria-label="닫기" onClick={() => setItems((l) => l.filter((x) => x.id !== n.id))}>×</button>
        </div>
      ))}
    </div>
  )
}
