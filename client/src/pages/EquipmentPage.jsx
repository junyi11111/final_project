import { useEffect, useRef, useState } from 'react'
import {
  collection, getDocs, doc, setDoc, deleteDoc, serverTimestamp,
} from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage, fromSnapshot } from '../adapters/firebase'
import { api } from '../api'
import { notifications } from '../notify/NotificationCenter'
import DateRangePicker from '../components/DateRangePicker'
import { checkRange, todayKST } from '../calendar/dates'

// 달력이 열려 있는 동안 예약 현황을 다시 불러오는 간격 (다른 사람의 취소·승인 반영)
const SCHEDULE_REFRESH_MS = 10000

// 요청 ID 생성. crypto.randomUUID()는 HTTPS/localhost에서만 제공되므로
// HTTP 배포 환경에서도 동작하는 crypto.getRandomValues()를 사용한다. (Issue #1)
function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

// 지금 보관 중인(빌려 갈 수 있는) 수량 = 총 수량 − 대여 중
function remainingLabel(item) {
  const total = item.quantity || 1
  const left = Math.max(0, total - (item.rentedCount || 0))
  return left === 0 ? `모두 대여 중 (0 / ${total})` : `남은 수량 ${left} / ${total}`
}

export default function EquipmentPage({ user }) {
  const [items, setItems] = useState([])
  const [favorites, setFavorites] = useState({})
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [category, setCategory] = useState('전체')
  const [openId, setOpenId] = useState(null)
  const [form, setForm] = useState({ startDate: '', endDate: '', purpose: '', requestId: '' })
  const [submitting, setSubmitting] = useState(false)
  const [formError, setFormError] = useState('')
  const [schedule, setSchedule] = useState({ loading: false, quantity: 1, full: [], mine: [] })

  async function load() {
    setLoading(true)
    setError('')
    try {
      // 비활성 물품도 불러와 자리를 유지하고 '대여 중지'로 표시한다
      const snap = await getDocs(collection(db, 'equipment'))
      setItems(snap.docs.map(fromSnapshot).sort((a, b) => a.name.localeCompare(b.name)))
      const favSnap = await getDocs(collection(db, 'users', user.uid, 'favorites'))
      setFavorites(Object.fromEntries(favSnap.docs.map((d) => [d.id, d.data()])))
    } catch (err) {
      setError(toUserMessage(err, '장비 목록을 불러오지 못했습니다.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [user.uid])

  async function toggleFavorite(item) {
    const ref = doc(db, 'users', user.uid, 'favorites', item.id)
    try {
      if (favorites[item.id]) {
        await deleteDoc(ref)
        const next = { ...favorites }
        delete next[item.id]
        setFavorites(next)
        notifications.info(`'${item.name}'을(를) 관심 장비에서 뺐습니다.`)
      } else {
        const data = { equipmentName: item.name, note: '', createdAt: serverTimestamp() }
        await setDoc(ref, data)
        setFavorites({ ...favorites, [item.id]: data })
        notifications.success(`'${item.name}'을(를) 관심 장비에 추가했습니다.`)
      }
    } catch (err) {
      setError(toUserMessage(err, '관심 장비를 저장하지 못했습니다.'))
    }
  }

  function openForm(id) {
    setOpenId(id)
    setFormError('')
    // 폼을 열 때마다 새 요청 ID를 만든다. 같은 제출이 두 번 전송돼도 서버는 한 건만 만든다.
    setForm({ startDate: '', endDate: '', purpose: '', requestId: newRequestId() })
    loadSchedule(id)
  }

  // 예약된 기간은 서버가 날짜만 알려 준다 (다른 사람의 신청 문서는 Rules상 읽을 수 없음)
  // silent: 달력을 연 상태에서 다시 불러올 때는 '불러오는 중' 표시 없이 바꾼다
  async function loadSchedule(id, { silent = false } = {}) {
    if (!silent) setSchedule({ loading: true, quantity: 1, full: [], mine: [] })
    try {
      const { quantity, full, mine } = await api.getSchedule(id)
      if (openIdRef.current !== id) return // 그 사이 다른 물품을 열었으면 무시
      setSchedule({ loading: false, quantity, full, mine })
      // 이미 고른 기간이 새로 예약되었으면 선택을 풀고 알려 준다
      setForm((f) => {
        if (!f.startDate) return f
        const check = checkRange(f.startDate, f.endDate || f.startDate, { today: todayKST(), booked: full, mine })
        if (check.ok) return f
        setFormError(`선택한 기간의 수량이 방금 모두 예약되었습니다. ${check.reason}`)
        return { ...f, startDate: '', endDate: '' }
      })
    } catch (err) {
      if (silent) return // 자동 새로고침 실패는 조용히 넘기고 다음 주기에 다시 시도
      setSchedule({ loading: false, quantity: 1, full: [], mine: [] })
      setFormError(toUserMessage(err, '예약 현황을 불러오지 못했습니다.'))
    }
  }

  // 달력이 열려 있는 동안: 10초마다, 그리고 다른 탭·앱에서 돌아왔을 때 예약 현황을 다시 불러온다
  // (예: 내 신청 탭에서 승인 건을 취소하고 돌아오면 그 날짜가 바로 선택 가능해짐)
  const openIdRef = useRef(null)
  useEffect(() => {
    openIdRef.current = openId
    if (!openId) return
    const refresh = () => { if (document.visibilityState === 'visible') loadSchedule(openId, { silent: true }) }
    const timer = setInterval(refresh, SCHEDULE_REFRESH_MS)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [openId])

  async function submit(e, item) {
    e.preventDefault()
    setFormError('')
    if (!form.startDate) return setFormError('달력에서 대여 시작일을 선택해 주세요.')
    const period = { startDate: form.startDate, endDate: form.endDate || form.startDate }
    if (!form.purpose.trim()) return setFormError('대여 목적을 입력해 주세요.')
    setSubmitting(true)
    try {
      await api.requestRental({ ...form, ...period, equipmentId: item.id })
      setOpenId(null)
      notifications.success(`'${item.name}' 대여 신청이 접수되었습니다. 내 신청에서 상태를 확인하세요.`)
    } catch (err) {
      setFormError(toUserMessage(err, '신청하지 못했습니다.'))
      // 그 사이 다른 신청이 승인되었을 수 있으므로 예약 현황을 다시 불러온다
      if (['PERIOD_UNAVAILABLE', 'DUPLICATE_REQUEST'].includes(err.code)) loadSchedule(item.id)
    } finally {
      setSubmitting(false)
    }
  }

  const categories = ['전체', ...new Set(items.map((i) => i.category))]
  const visible = items.filter((i) => category === '전체' || i.category === category)

  return (
    <section className="catalog-page">
      <h2 className="sr-only">장비 목록</h2>
      <div className="cat-pills" role="tablist" aria-label="분류">
        {categories.map((c) => (
          <button key={c} type="button" role="tab" aria-selected={category === c}
            className={category === c ? 'on' : ''} onClick={() => setCategory(c)}>{c}</button>
        ))}
      </div>
      {error && <p className="error">{error} <button className="link" onClick={load}>다시 시도</button></p>}
      {loading ? <p className="muted center-text">불러오는 중…</p> : visible.length === 0 ? (
        <p className="empty">대여 가능한 장비가 없습니다.</p>
      ) : (
        <div className="catalog">
          {visible.map((item) => (
            <article key={item.id} className={`item${item.active ? '' : ' off'}`} aria-disabled={!item.active || undefined}>
              <div className="item-photo">
                {item.imageUrl
                  ? <img src={item.imageUrl} alt={item.name} loading="lazy" />
                  : <span className="item-placeholder" aria-hidden="true">{item.name.slice(0, 1)}</span>}
                <button className={`star ${favorites[item.id] ? 'on' : ''}`} title="관심 장비"
                  aria-label={favorites[item.id] ? '관심 장비에서 빼기' : '관심 장비에 추가'}
                  onClick={() => toggleFavorite(item)}>{favorites[item.id] ? '★' : '☆'}</button>
              </div>
              <h3 className="item-name">{item.name}</h3>
              <p className="item-meta">
                {item.category} · {!item.active ? '대여 중지' : remainingLabel(item)}
              </p>
              <p className="item-desc" title={item.description || undefined}>{item.description}</p>
              {!item.active ? (
                <button className="item-rent" disabled tabIndex={-1}>Unavailable</button>
              ) : openId === item.id ? (
                <form className="item-form" onSubmit={(e) => submit(e, item)}>
                  {schedule.loading ? <p className="muted small">예약 현황을 불러오는 중…</p> : (
                    <DateRangePicker value={form} booked={schedule.full} mine={schedule.mine}
                      onChange={(range) => setForm({ ...form, ...range })} onReason={setFormError} />
                  )}
                  <p className="drp-summary">
                    {form.startDate
                      ? `${form.startDate} ~ ${form.endDate || form.startDate} (최대 7일, 종료일을 누르지 않으면 하루)`
                      : '시작일과 종료일을 차례로 눌러 주세요.'}
                    <br />총 {schedule.quantity}개 · 1인 1개 대여
                  </p>
                  <label>대여 목적<input value={form.purpose} maxLength={200}
                    onChange={(e) => setForm({ ...form, purpose: e.target.value })} placeholder="예: 동아리 행사" /></label>
                  {formError && <p className="error">{formError}</p>}
                  <div className="item-actions">
                    <button className="primary" disabled={submitting}>{submitting ? '신청 중…' : '신청하기'}</button>
                    <button type="button" className="ghost" onClick={() => setOpenId(null)}>닫기</button>
                  </div>
                </form>
              ) : (
                <button className="item-rent" onClick={() => openForm(item.id)}>Rental Now</button>
              )}
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
