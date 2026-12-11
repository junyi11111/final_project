import { useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage } from '../adapters/firebase'

export default function ProfilePage({ user, profile }) {
  const [name, setName] = useState(profile?.displayName || '')
  const [message, setMessage] = useState('')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function save(e) {
    e.preventDefault()
    setMessage('')
    setError('')
    if (!name.trim()) return setError('이름을 입력해 주세요.')
    if (name.trim().length > 30) return setError('이름은 30자 이내로 입력해 주세요.')
    setSaving(true)
    try {
      await updateDoc(doc(db, 'users', user.uid), { displayName: name.trim() })
      setMessage('저장되었습니다.')
    } catch (err) {
      setError(toUserMessage(err, '저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  return (
    <section>
      <h2>내 정보</h2>
      <form className="card stack narrow" onSubmit={save}>
        <p>이메일: {user.email}</p>
        <p>역할: {profile?.role === 'admin' ? '관리자' : '일반 사용자'}</p>
        <label>이름<input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} /></label>
        {error && <p className="error">{error}</p>}
        {message && <p className="success">{message}</p>}
        <button className="primary" disabled={saving}>{saving ? '저장 중…' : '저장'}</button>
      </form>
    </section>
  )
}
