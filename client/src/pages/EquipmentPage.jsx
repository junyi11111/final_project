import { useEffect, useState } from 'react'
import {
  collection, getDocs, query, where, doc, setDoc, deleteDoc, serverTimestamp,
} from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage, fromSnapshot } from '../adapters/firebase'
import { api } from '../api'
import { notifications } from '../notify/NotificationCenter'

// 요청 ID 생성. crypto.randomUUID()는 HTTPS/localhost에서만 제공되므로
// HTTP 배포 환경에서도 동작하는 crypto.getRandomValues()를 사용한다. (Issue #1)
function newRequestId() {
  const bytes = crypto.getRandomValues(new Uint8Array(16))
  return Array.from(bytes, (b) => b.toString(16).padStart(2, '0')).join('')
}

function todayKST() {
  return new Date(Date.now() + 9 * 3600 * 1000).toISOString().slice(0, 10)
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

  async function load() {
    setLoading(true)
    setError('')
    try {
      const snap = await getDocs(query(collection(db, 'equipment'), where('active', '==', true)))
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
    setForm({ startDate: todayKST(), endDate: todayKST(), purpose: '', requestId: newRequestId() })
  }

  async function submit(e, item) {
    e.preventDefault()
    setFormError('')
    if (!form.startDate || !form.endDate) return setFormError('대여 기간을 입력해 주세요.')
    if (form.endDate < form.startDate) return setFormError('종료일은 시작일보다 빠를 수 없습니다.')
    if (!form.purpose.trim()) return setFormError('대여 목적을 입력해 주세요.')
    setSubmitting(true)
    try {
      await api.requestRental({ ...form, equipmentId: item.id })
      setOpenId(null)
      notifications.success(`'${item.name}' 대여 신청이 접수되었습니다. 내 신청에서 상태를 확인하세요.`)
    } catch (err) {
      setFormError(toUserMessage(err, '신청하지 못했습니다.'))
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
            <article key={item.id} className="item">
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
                {item.category} · {item.currentRentalId ? '대여 중' : '보관 중'}
                {item.reservedCount ? ` · 예약 ${item.reservedCount}건` : ''}
              </p>
              {item.description && <p className="item-desc">{item.description}</p>}
              {openId === item.id ? (
                <form className="item-form" onSubmit={(e) => submit(e, item)}>
                  <label>시작일<input type="date" min={todayKST()} value={form.startDate}
                    onChange={(e) => setForm({ ...form, startDate: e.target.value })} /></label>
                  <label>종료일<input type="date" min={form.startDate || todayKST()} value={form.endDate}
                    onChange={(e) => setForm({ ...form, endDate: e.target.value })} /></label>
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
