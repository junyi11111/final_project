import { useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage } from '../adapters/firebase'
import { notifications } from '../notify/NotificationCenter'

export default function ProfilePage({ user, profile }) {
  const [name, setName] = useState(profile?.displayName || '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)

  async function save(e) {
    e.preventDefault()
    setError('')
    if (!name.trim()) return setError('이름을 입력해 주세요.')
    if (name.trim().length > 30) return setError('이름은 30자 이내로 입력해 주세요.')
    setSaving(true)
    try {
      await updateDoc(doc(db, 'users', user.uid), { displayName: name.trim() })
      notifications.success('이름을 저장했습니다.')
    } catch (err) {
      setError(toUserMessage(err, '저장하지 못했습니다.'))
    } finally {
      setSaving(false)
    }
  }

  const initial = (profile?.displayName || user.email || '?').slice(0, 1).toUpperCase()

  return (
    <section className="mine profile">
      <header className="page-hero hero-title">
        <p className="hero-kicker">Account</p>
        <h2 className="hero-big page-hero-big">
          <span className="hero-line2">My<span className="hero-bars" />Profile</span>
        </h2>
      </header>

      <div className="profile-body">
        <div className="avatar" aria-hidden="true">{initial}</div>
        <dl className="profile-info">
          <div><dt>이메일</dt><dd>{user.email}</dd></div>
          <div><dt>역할</dt><dd>{profile?.role === 'admin' ? '관리자' : '일반 사용자'}</dd></div>
        </dl>
        <form className="profile-form" onSubmit={save}>
          <label className="login-field">이름
            <input value={name} maxLength={30} onChange={(e) => setName(e.target.value)} />
          </label>
          {error && <p className="error">{error}</p>}
          <button className="primary login-submit" disabled={saving}>{saving ? '저장 중…' : 'Save'}</button>
        </form>
      </div>
    </section>
  )
}
