import { useEffect, useState } from 'react'
import { collection, getDocs } from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage, fromSnapshot } from '../adapters/firebase'
import { getSortStrategy, sortRentals, DEFAULT_SORT } from '../sort/rentalSort'
import SortSelect from '../components/SortSelect'
import { api } from '../api'
import { notifications } from '../notify/NotificationCenter'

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
  const [newItem, setNewItem] = useState({ name: '', category: '', description: '' })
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
    if (ok) notifications.success(`'${rental.equipmentName}' (${rental.userName}) 처리 완료`)
  }

  async function addEquipment(e) {
    e.preventDefault()
    if (!newItem.name.trim() || !newItem.category.trim()) return setError('장비 이름과 분류를 입력해 주세요.')
    const ok = await run('new', () => api.createEquipment(newItem))
    if (ok) {
      setNewItem({ name: '', category: '', description: '' })
      notifications.success('장비를 등록했습니다.')
    }
  }

  async function saveEdit(e) {
    e.preventDefault()
    const { id, name, category, description } = editing
    const ok = await run(id, () => api.updateEquipment(id, { name, category, description }))
    if (ok) {
      setEditing(null)
      notifications.success('장비 정보를 수정했습니다.')
    }
  }

  const visible = sortRentals(rentals.filter((r) => filter === 'ALL' || r.status === filter), getSortStrategy(sortKey))

  if (loading) return <p className="muted">불러오는 중…</p>

  return (
    <section>
      <h2>대여 신청 관리</h2>
      {error && <p className="error" role="alert">{error}</p>}
      <div className="tabs">
        {FILTERS.map((f) => (
          <button key={f} className={filter === f ? 'on' : ''} onClick={() => setFilter(f)}>
            {f === 'ALL' ? '전체' : STATUS_LABEL[f]} ({f === 'ALL' ? rentals.length : rentals.filter((r) => r.status === f).length})
          </button>
        ))}
      </div>
      <SortSelect value={sortKey} onChange={setSortKey} />
      {visible.length === 0 ? <p className="empty">해당 상태의 신청이 없습니다.</p> : (
        <table className="table">
          <thead><tr><th>장비</th><th>신청자</th><th>기간</th><th>목적·메모</th><th>상태</th><th>처리</th></tr></thead>
          <tbody>
            {visible.map((r) => (
              <tr key={r.id}>
                <td>{r.equipmentName}</td>
                <td>{r.userName}</td>
                <td>{r.startDate} ~ {r.endDate}</td>
                <td>{r.purpose}{r.memo && <div className="muted small">메모: {r.memo}</div>}</td>
                <td><span className={`badge ${r.status}`}>{STATUS_LABEL[r.status]}</span></td>
                <td className="actions">
                  {r.status === 'REQUESTED' && <>
                    <button className="primary" disabled={busy === r.id} onClick={() => act(r, 'approve')}>승인</button>
                    <button className="danger" disabled={busy === r.id} onClick={() => act(r, 'reject')}>거절</button>
                  </>}
                  {r.status === 'APPROVED' && <button className="primary" disabled={busy === r.id} onClick={() => act(r, 'pickup')}>수령 처리</button>}
                  {r.status === 'RENTED' && <button className="primary" disabled={busy === r.id} onClick={() => act(r, 'return')}>반납 확인</button>}
                </td>
              </tr>
            ))}
          </tbody>
        </table>
      )}

      <h2>장비 관리</h2>
      <form className="card row wrap" onSubmit={addEquipment}>
        <input placeholder="장비 이름" value={newItem.name} onChange={(e) => setNewItem({ ...newItem, name: e.target.value })} />
        <input placeholder="분류 (예: 촬영)" value={newItem.category} onChange={(e) => setNewItem({ ...newItem, category: e.target.value })} />
        <input placeholder="설명" value={newItem.description} onChange={(e) => setNewItem({ ...newItem, description: e.target.value })} />
        <button className="primary" disabled={busy === 'new'}>장비 등록</button>
      </form>
      <table className="table">
        <thead><tr><th>이름</th><th>분류</th><th>설명</th><th>상태</th><th>대여 횟수</th><th></th></tr></thead>
        <tbody>
          {equipment.map((item) => editing?.id === item.id ? (
            <tr key={item.id}>
              <td><input value={editing.name} onChange={(e) => setEditing({ ...editing, name: e.target.value })} /></td>
              <td><input value={editing.category} onChange={(e) => setEditing({ ...editing, category: e.target.value })} /></td>
              <td><input value={editing.description} onChange={(e) => setEditing({ ...editing, description: e.target.value })} /></td>
              <td colSpan={2}></td>
              <td className="actions">
                <button className="primary" onClick={saveEdit} disabled={busy === item.id}>저장</button>
                <button className="ghost" onClick={() => setEditing(null)}>취소</button>
              </td>
            </tr>
          ) : (
            <tr key={item.id} className={item.active ? '' : 'inactive'}>
              <td>{item.name}</td>
              <td>{item.category}</td>
              <td>{item.description}</td>
              <td>{!item.active ? '비활성' : item.currentRentalId ? '대여 중' : '보관 중'}</td>
              <td>{item.rentCount || 0}</td>
              <td className="actions">
                <button className="ghost" onClick={() => setEditing(item)}>수정</button>
                <button className={item.active ? 'danger' : 'primary'} disabled={busy === item.id}
                  onClick={() => run(item.id, () => api.updateEquipment(item.id, { active: !item.active }))}>
                  {item.active ? '비활성화' : '다시 활성화'}
                </button>
              </td>
            </tr>
          ))}
        </tbody>
      </table>
    </section>
  )
}
