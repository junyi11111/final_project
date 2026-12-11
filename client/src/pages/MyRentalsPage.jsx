import { useEffect, useState } from 'react'
import {
  collection, getDocs, query, where, doc, updateDoc, deleteDoc,
} from 'firebase/firestore'
import { auth, db } from '../firebase'

const STATUS_LABEL = {
  REQUESTED: '신청', APPROVED: '승인', RENTED: '대여 중',
  RETURNED: '반납 완료', CANCELLED: '취소', REJECTED: '거절',
}

export default function MyRentalsPage({ user }) {
  const [rentals, setRentals] = useState([])
  const [favorites, setFavorites] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [memoDraft, setMemoDraft] = useState({})
  const [noteDraft, setNoteDraft] = useState({})

  async function load() {
    setLoading(true)
    setError('')
    try {
      const snap = await getDocs(query(collection(db, 'rentals'), where('userId', '==', user.uid)))
      setRentals(snap.docs.map((d) => ({ id: d.id, ...d.data() }))
        .sort((a, b) => b.createdAt.toMillis() - a.createdAt.toMillis()))
      const favSnap = await getDocs(collection(db, 'users', user.uid, 'favorites'))
      setFavorites(favSnap.docs.map((d) => ({ id: d.id, ...d.data() })))
    } catch (err) {
      setError(`목록을 불러오지 못했습니다. (${err.code || err.message})`)
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [user.uid])

  async function cancel(rental) {
    if (!confirm(`'${rental.equipmentName}' 신청을 취소할까요?`)) return
    setBusyId(rental.id)
    setError('')
    try {
      const token = await auth.currentUser.getIdToken()
      const res = await fetch(`/api/rentals/${rental.id}/cancel`, {
        method: 'POST',
        headers: { Authorization: `Bearer ${token}` },
      })
      const body = await res.json().catch(() => ({}))
      if (!res.ok) throw new Error(body.error?.message || `요청 실패 (HTTP ${res.status})`)
      await load()
    } catch (err) {
      setError(err.message === 'Failed to fetch' ? '서버에 연결할 수 없습니다.' : err.message)
    } finally {
      setBusyId(null)
    }
  }

  // 메모 수정은 서버를 거치지 않고 Firestore에 직접 저장한다 (Rules: 본인 + 신청 상태 + memo 필드만)
  async function saveMemo(rental) {
    setBusyId(rental.id)
    setError('')
    try {
      await updateDoc(doc(db, 'rentals', rental.id), { memo: memoDraft[rental.id] ?? '' })
      setMemoDraft({ ...memoDraft, [rental.id]: undefined })
      await load()
    } catch (err) {
      setError(err.code === 'permission-denied'
        ? '메모는 신청 상태에서만 수정할 수 있습니다.'
        : `메모를 저장하지 못했습니다. (${err.code || err.message})`)
    } finally {
      setBusyId(null)
    }
  }

  async function saveNote(fav) {
    try {
      await updateDoc(doc(db, 'users', user.uid, 'favorites', fav.id), { note: noteDraft[fav.id] ?? '' })
      setNoteDraft({ ...noteDraft, [fav.id]: undefined })
      await load()
    } catch (err) {
      setError(`관심 장비 메모를 저장하지 못했습니다. (${err.code || err.message})`)
    }
  }

  async function removeFavorite(fav) {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'favorites', fav.id))
      await load()
    } catch (err) {
      setError(`관심 장비를 삭제하지 못했습니다. (${err.code || err.message})`)
    }
  }

  if (loading) return <p className="muted">불러오는 중…</p>

  return (
    <section>
      <h2>내 신청</h2>
      {error && <p className="error">{error}</p>}
      {rentals.length === 0 ? <p className="empty">아직 신청한 내역이 없습니다.</p> : (
        <div className="list">
          {rentals.map((r) => (
            <article key={r.id} className="card">
              <div className="row">
                <h3>{r.equipmentName}</h3>
                <span className={`badge ${r.status}`}>{STATUS_LABEL[r.status]}</span>
              </div>
              <p>{r.startDate} ~ {r.endDate} · {r.purpose}</p>
              {r.status === 'REJECTED' && <p className="error small">거절 사유: {r.rejectReason}</p>}
              {r.status === 'REQUESTED' ? (
                <div className="row">
                  <input placeholder="관리자에게 남길 메모" maxLength={200}
                    value={memoDraft[r.id] ?? r.memo ?? ''}
                    onChange={(e) => setMemoDraft({ ...memoDraft, [r.id]: e.target.value })} />
                  <button className="ghost" disabled={busyId === r.id} onClick={() => saveMemo(r)}>메모 저장</button>
                </div>
              ) : r.memo ? <p className="muted small">메모: {r.memo}</p> : null}
              {['REQUESTED', 'APPROVED'].includes(r.status) && (
                <button className="danger" disabled={busyId === r.id} onClick={() => cancel(r)}>
                  {busyId === r.id ? '처리 중…' : '신청 취소'}
                </button>
              )}
            </article>
          ))}
        </div>
      )}

      <h2>관심 장비</h2>
      {favorites.length === 0 ? <p className="empty">장비 목록에서 ☆를 눌러 관심 장비를 추가하세요.</p> : (
        <div className="list">
          {favorites.map((f) => (
            <article key={f.id} className="card row">
              <strong>{f.equipmentName}</strong>
              <input placeholder="메모" maxLength={100} value={noteDraft[f.id] ?? f.note ?? ''}
                onChange={(e) => setNoteDraft({ ...noteDraft, [f.id]: e.target.value })} />
              <button className="ghost" onClick={() => saveNote(f)}>저장</button>
              <button className="danger" onClick={() => removeFavorite(f)}>삭제</button>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
