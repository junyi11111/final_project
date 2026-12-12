import { useEffect, useState } from 'react'
import {
  collection, getDocs, query, where, doc, updateDoc, deleteDoc,
} from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage, fromSnapshot } from '../adapters/firebase'
import { getSortStrategy, sortRentals, DEFAULT_SORT } from '../sort/rentalSort'
import SortSelect from '../components/SortSelect'
import EquipmentThumb from '../components/EquipmentThumb'
import { Link } from 'react-router-dom'
import { api } from '../api'
import { notifications } from '../notify/NotificationCenter'

const STATUS_LABEL = {
  REQUESTED: '신청', APPROVED: '승인', RENTED: '대여 중',
  RETURNED: '반납 완료', CANCELLED: '취소', REJECTED: '거절',
}

export default function MyRentalsPage({ user }) {
  const [rentals, setRentals] = useState([])
  const [favorites, setFavorites] = useState([])
  const [imageOf, setImageOf] = useState({}) // 물품 id → 사진 주소 (관리자가 올린 사진 포함)
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busyId, setBusyId] = useState(null)
  const [memoDraft, setMemoDraft] = useState({})
  const [noteDraft, setNoteDraft] = useState({})
  const [sortKey, setSortKey] = useState(DEFAULT_SORT)
  const sorted = sortRentals(rentals, getSortStrategy(sortKey))

  async function load() {
    setLoading(true)
    setError('')
    try {
      const snap = await getDocs(query(collection(db, 'rentals'), where('userId', '==', user.uid)))
      setRentals(snap.docs.map(fromSnapshot))
      const favSnap = await getDocs(collection(db, 'users', user.uid, 'favorites'))
      setFavorites(favSnap.docs.map(fromSnapshot))
      const eqSnap = await getDocs(collection(db, 'equipment'))
      setImageOf(Object.fromEntries(eqSnap.docs.map((d) => [d.id, d.get('imageUrl')])))
    } catch (err) {
      setError(toUserMessage(err, '목록을 불러오지 못했습니다.'))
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
      await api.cancel(rental.id)
      notifications.success(`'${rental.equipmentName}' 신청을 취소했습니다.`)
      await load()
    } catch (err) {
      setError(toUserMessage(err, '취소하지 못했습니다.'))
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
      notifications.success('메모를 저장했습니다.')
      await load()
    } catch (err) {
      setError(toUserMessage(err, '메모를 저장하지 못했습니다.', {
        'permission-denied': '메모는 신청 상태에서만 수정할 수 있습니다.',
      }))
    } finally {
      setBusyId(null)
    }
  }

  async function saveNote(fav) {
    try {
      await updateDoc(doc(db, 'users', user.uid, 'favorites', fav.id), { note: noteDraft[fav.id] ?? '' })
      setNoteDraft({ ...noteDraft, [fav.id]: undefined })
      notifications.success('관심 장비 메모를 저장했습니다.')
      await load()
    } catch (err) {
      setError(toUserMessage(err, '관심 장비 메모를 저장하지 못했습니다.'))
    }
  }

  async function removeFavorite(fav) {
    try {
      await deleteDoc(doc(db, 'users', user.uid, 'favorites', fav.id))
      notifications.info(`'${fav.equipmentName}'을(를) 관심 장비에서 뺐습니다.`)
      await load()
    } catch (err) {
      setError(toUserMessage(err, '관심 장비를 삭제하지 못했습니다.'))
    }
  }

  if (loading) return <p className="muted center-text">불러오는 중…</p>

  const activeCount = rentals.filter((r) => ['REQUESTED', 'APPROVED', 'RENTED'].includes(r.status)).length

  return (
    <section className="mine">
      <header className="page-hero hero-title">
        <p className="hero-kicker">Your Rental History</p>
        <h2 className="hero-big page-hero-big">
          <span className="hero-line2">My<span className="hero-bars" />Rentals</span>
        </h2>
        <p className="page-hero-sub">진행 중 {activeCount}건 · 전체 {rentals.length}건</p>
      </header>

      {error && <p className="error center-text">{error}</p>}

      {rentals.length === 0 ? (
        <div className="mine-empty">
          <p>아직 신청한 내역이 없습니다.</p>
          <Link className="rent-now" to="/equipment">Rental Now</Link>
        </div>
      ) : (
        <>
          <div className="mine-toolbar"><SortSelect value={sortKey} onChange={setSortKey} /></div>
          <ul className="mine-list">
            {sorted.map((r) => (
              <li key={r.id} className="mine-row">
                <EquipmentThumb equipmentId={r.equipmentId} src={imageOf[r.equipmentId]} name={r.equipmentName} />
                <div className="mine-info">
                  <h3 className="mine-name">{r.equipmentName}</h3>
                  <p className="mine-period">{r.startDate} — {r.endDate}</p>
                  <p className="mine-purpose">{r.purpose}</p>
                  {r.status === 'REJECTED' && <p className="error small">거절 사유: {r.rejectReason}</p>}
                  {r.status === 'REQUESTED' ? (
                    <div className="mine-memo">
                      <input placeholder="관리자에게 남길 메모" maxLength={200}
                        value={memoDraft[r.id] ?? r.memo ?? ''}
                        onChange={(e) => setMemoDraft({ ...memoDraft, [r.id]: e.target.value })} />
                      <button className="text-btn" disabled={busyId === r.id} onClick={() => saveMemo(r)}>메모 저장</button>
                    </div>
                  ) : r.memo ? <p className="muted small">메모: {r.memo}</p> : null}
                </div>
                <div className="mine-side">
                  <span className={`status-pill ${r.status}`}>{STATUS_LABEL[r.status]}</span>
                  {['REQUESTED', 'APPROVED'].includes(r.status) && (
                    <button className="text-btn danger-text" disabled={busyId === r.id} onClick={() => cancel(r)}>
                      {busyId === r.id ? '처리 중…' : '신청 취소'}
                    </button>
                  )}
                </div>
              </li>
            ))}
          </ul>
        </>
      )}

      <header className="sub-head">
        <h2>Favorites</h2>
        <p>관심 장비</p>
      </header>
      {favorites.length === 0 ? <p className="mine-empty-small">장비 목록에서 ☆를 눌러 관심 장비를 추가하세요.</p> : (
        <div className="fav-grid">
          {favorites.map((f) => (
            <article key={f.id} className="fav">
              <EquipmentThumb equipmentId={f.id} src={imageOf[f.id]} name={f.equipmentName} className="fav-thumb" />
              <h3 className="mine-name">{f.equipmentName}</h3>
              <input placeholder="메모" maxLength={100} value={noteDraft[f.id] ?? f.note ?? ''}
                onChange={(e) => setNoteDraft({ ...noteDraft, [f.id]: e.target.value })} />
              <div className="fav-actions">
                <button className="text-btn" onClick={() => saveNote(f)}>저장</button>
                <button className="text-btn danger-text" onClick={() => removeFavorite(f)}>삭제</button>
              </div>
            </article>
          ))}
        </div>
      )}
    </section>
  )
}
