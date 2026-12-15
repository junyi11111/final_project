import { useEffect, useState } from 'react'
import { collection, getDocs, onSnapshot } from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage, fromSnapshot } from '../adapters/firebase'
import { getSortStrategy, sortRentals, DEFAULT_SORT } from '../sort/rentalSort'
import SortSelect from '../components/SortSelect'
import EquipmentThumb from '../components/EquipmentThumb'
import { api } from '../api'
import { remainingOf, totalOf } from '../equipment/stock'
import { resizeImage, ACCEPT } from '../images/resizeImage'
import { notifications } from '../notify/NotificationCenter'
import { personLabel } from '../users/personLabel'

const STATUS_LABEL = {
  REQUESTED: '신청', APPROVED: '승인', RENTED: '대여 중',
  RETURNED: '반납 완료', CANCELLED: '취소', REJECTED: '거절',
}
const FILTERS = ['REQUESTED', 'APPROVED', 'RENTED', 'ALL']

export default function AdminPage() {
  const [rentals, setRentals] = useState([])
  const [equipment, setEquipment] = useState([])
  const [filter, setFilter] = useState('REQUESTED')
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(null)
  const [newItem, setNewItem] = useState({ name: '', category: '', description: '', quantity: 1 })
  const [newPhoto, setNewPhoto] = useState(null) // 등록할 때 함께 올릴 사진 (data URL)
  const [editing, setEditing] = useState(null)
  const [sortKey, setSortKey] = useState(DEFAULT_SORT)

  async function load() {
    setLoading(true)
    try {
      const [rs, es] = await Promise.all([getDocs(collection(db, 'rentals')), getDocs(collection(db, 'equipment'))])
      setRentals(rs.docs.map(fromSnapshot))
      setEquipment(es.docs.map(fromSnapshot).sort((a, b) => a.name.localeCompare(b.name)))
    } catch (err) {
      setError(toUserMessage(err, '데이터를 불러오지 못했습니다.'))
    } finally {
      setLoading(false)
    }
  }

  useEffect(() => { load() }, [])

  // 사용자 이름·학번은 실시간 구독: 신청 후(대여 중이어도) 이름을 바꾸면 바로 반영된다
  const [users, setUsers] = useState({})
  useEffect(() => onSnapshot(collection(db, 'users'),
    (snap) => setUsers(Object.fromEntries(snap.docs.map((d) => [d.id, d.data()]))),
    () => {}), [])
  const whoOf = (r) => personLabel(users[r.userId], r.userName)

  // 서버 호출 공통 처리: 진행 표시 → api 호출 → 목록 새로고침 → 오류 표시
  async function run(key, task) {
    setBusy(key)
    setError('')
    try {
      await task()
      await load()
      return true
    } catch (err) {
      setError(toUserMessage(err, '처리하지 못했습니다.'))
      return false
    } finally {
      setBusy(null)
    }
  }

  async function act(rental, action) {
    let task
    if (action === 'reject') {
      const reason = prompt('거절 사유를 입력하세요.')
      if (reason === null) return
      task = () => api.reject(rental.id, reason)
    } else {
      const byAction = { approve: api.approve, pickup: api.pickup, return: api.returnRental }
      task = () => byAction[action](rental.id)
    }
    const ok = await run(rental.id, task)
    if (ok) notifications.success(`'${rental.equipmentName}' (${whoOf(rental)}) 처리 완료`)
  }

  async function addEquipment(e) {
    e.preventDefault()
    if (!newItem.name.trim() || !newItem.category.trim()) return setError('장비 이름과 분류를 입력해 주세요.')
    // 물품을 만든 뒤 사진을 올린다 (사진 실패 시 물품은 남고, 목록에서 다시 올릴 수 있음)
    const ok = await run('new', async () => {
      const { id } = await api.createEquipment(newItem)
      if (newPhoto) await api.uploadEquipmentImage(id, newPhoto)
    })
    if (ok) {
      setNewItem({ name: '', category: '', description: '', quantity: 1 })
      setNewPhoto(null)
      notifications.success('장비를 등록했습니다.')
    }
  }

  async function pickPhoto(e, onReady) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    try {
      onReady(await resizeImage(file, { max: 800 }))
    } catch (err) {
      setError(err.message)
    }
  }

  async function changeItemPhoto(e, item) {
    await pickPhoto(e, async (image) => {
      const ok = await run(item.id, () => api.uploadEquipmentImage(item.id, image))
      if (ok) notifications.success(`'${item.name}' 사진을 바꿨습니다.`)
    })
  }

  async function saveEdit(e) {
    e.preventDefault()
    const { id, name, category, description } = editing
    const quantity = Number(editing.quantity)
    const ok = await run(id, () => api.updateEquipment(id, { name, category, description, quantity }))
    if (ok) {
      setEditing(null)
      notifications.success('장비 정보를 수정했습니다.')
    }
  }

  const imageOf = Object.fromEntries(equipment.map((e) => [e.id, e.imageUrl]))
  const visible = sortRentals(rentals.filter((r) => filter === 'ALL' || r.status === filter), getSortStrategy(sortKey))

  if (loading) return <p className="muted center-text">불러오는 중…</p>

  const countOf = (f) => (f === 'ALL' ? rentals.length : rentals.filter((r) => r.status === f).length)

  return (
    <section className="mine admin">
      <header className="page-hero hero-title">
        <p className="hero-kicker">Rental Management</p>
        <h2 className="hero-big page-hero-big">
          <span className="hero-line2">Admin<span className="hero-bars" />Desk</span>
        </h2>
        <p className="page-hero-sub">승인 대기 {countOf('REQUESTED')}건 · 수령 대기 {countOf('APPROVED')}건 · 대여 중 {countOf('RENTED')}건</p>
      </header>

      {error && <p className="error center-text" role="alert">{error}</p>}

      <div className="cat-pills" role="tablist" aria-label="상태">
        {FILTERS.map((f) => (
          <button key={f} type="button" role="tab" aria-selected={filter === f}
            className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f === 'ALL' ? '전체' : STATUS_LABEL[f]} {countOf(f)}
          </button>
        ))}
      </div>
      <div className="mine-toolbar"><SortSelect value={sortKey} onChange={setSortKey} /></div>
      {visible.length === 0 ? <p className="mine-empty-small">해당 상태의 신청이 없습니다.</p> : (
        <ul className="mine-list">
          {visible.map((r) => (
            <li key={r.id} className="mine-row">
              <EquipmentThumb equipmentId={r.equipmentId} src={imageOf[r.equipmentId]} name={r.equipmentName} />
              <div className="mine-info">
                <h3 className="mine-name">{r.equipmentName}</h3>
                <p className="mine-period">{r.startDate} — {r.endDate}</p>
                <p className="mine-purpose"><strong>{whoOf(r)}</strong> · {r.purpose}</p>
                {r.memo && <p className="muted small">메모: {r.memo}</p>}
                {r.status === 'REJECTED' && r.rejectReason && <p className="muted small">거절 사유: {r.rejectReason}</p>}
              </div>
              <div className="mine-side">
                <span className={`status-pill ${r.status}`}>{STATUS_LABEL[r.status]}</span>
                {r.status === 'REQUESTED' && <div className="admin-actions">
                  <button className="box-dark" disabled={busy === r.id} onClick={() => act(r, 'approve')}>승인</button>
                  <button className="text-btn danger-text" disabled={busy === r.id} onClick={() => act(r, 'reject')}>거절</button>
                </div>}
                {r.status === 'APPROVED' && <button className="box-dark" disabled={busy === r.id} onClick={() => act(r, 'pickup')}>수령 처리</button>}
                {r.status === 'RENTED' && <button className="box-dark" disabled={busy === r.id} onClick={() => act(r, 'return')}>반납 확인</button>}
              </div>
            </li>
          ))}
        </ul>
      )}

      <header className="sub-head">
        <h2>Inventory</h2>
        <p>장비 관리</p>
      </header>
      <form className="inv-form" onSubmit={addEquipment}>
        <input placeholder="장비 이름" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
        <input placeholder="분류 (예: 스포츠)" value={newItem.category} onChange={(e) => setNewItem({ ...newItem, category: e.target.value })} />
        <input placeholder="설명" value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} />
        <label className="inv-qty">수량
          <input type="number" min="1" max="99" value={newItem.quantity}
            onChange={(e) => setNewItem({ ...newItem, quantity: Number(e.target.value) })} />
        </label>
        <label className="inv-photo" title="사진 선택">
          {newPhoto ? <img src={newPhoto} alt="선택한 사진" /> : <span>+ 사진</span>}
          <input type="file" accept={ACCEPT} hidden onChange={(e) => pickPhoto(e, setNewPhoto)} />
        </label>
        <button className="box-dark" disabled={busy === 'new'}>장비 등록</button>
      </form>
      <ul className="mine-list">
        {equipment.map((item) => (
          <li key={item.id} className={`mine-row inv-row ${item.active ? '' : 'inactive'}`}>
            <EquipmentThumb equipmentId={item.id} src={item.imageUrl} name={item.name} />
            {editing?.id === item.id ? (
              <div className="mine-info inv-edit">
                <input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} aria-label="장비 이름" />
                <input value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} aria-label="분류" />
                <input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} aria-label="설명" />
                <label className="inv-qty">수량
                  <input type="number" min="1" max="99" value={editing.quantity}
                    onChange={(e) => setEditing({ ...editing, quantity: e.target.value })} />
                </label>
              </div>
            ) : (
              <div className="mine-info">
                <h3 className="mine-name">{item.name}</h3>
                <p className="mine-purpose">{item.category}{item.description ? ` · ${item.description}` : ''}</p>
                <p className="muted small">
                  수량 {item.quantity || 1}개 · 대여 중 {item.rentedCount || 0}개 · 승인 {item.reservedCount || 0}건 · 대여 {item.rentCount || 0}회 · 신청 {item.requestCount || 0}회
                </p>
              </div>
            )}
            <div className="mine-side">
              <span className={`status-pill ${!item.active ? 'CANCELLED' : remainingOf(item) === 0 ? 'RENTED' : 'REQUESTED'}`}>
                {!item.active ? '비활성' : `남은 ${remainingOf(item)} / ${totalOf(item)}`}
              </span>
              {editing?.id === item.id ? (
                <div className="admin-actions">
                  <button className="box-dark" onClick={saveEdit} disabled={busy === item.id}>저장</button>
                  <button className="text-btn" onClick={() => setEditing(null)}>취소</button>
                </div>
              ) : (
                <div className="admin-actions">
                  <button className="text-btn" onClick={() => setEditing({ ...item, quantity: item.quantity || 1 })}>수정</button>
                  <label className={`text-btn file-btn ${busy === item.id ? 'busy' : ''}`}>사진 변경
                    <input type="file" accept={ACCEPT} hidden disabled={busy === item.id} onChange={(e) => changeItemPhoto(e, item)} />
                  </label>
                  <button className={`text-btn ${item.active ? 'danger-text' : ''}`} disabled={busy === item.id}
                    onClick={() => run(item.id, () => api.updateEquipment(item.id, { active: !item.active }))}>
                    {item.active ? '비활성화' : '다시 활성화'}
                  </button>
                </div>
              )}
            </div>
          </li>
        ))}
      </ul>
    </section>
  )
}
