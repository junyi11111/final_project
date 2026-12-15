import { useState } from 'react'
import { doc, updateDoc } from 'firebase/firestore'
import { db } from '../firebase'
import { toUserMessage } from '../adapters/firebase'
import { notifications } from '../notify/NotificationCenter'
import { api } from '../api'
import Avatar from '../components/Avatar'
import { resizeImage, ACCEPT } from '../images/resizeImage'

export default function ProfilePage({ user, profile }) {
  const [name, setName] = useState(profile?.displayName || '')
  const [error, setError] = useState('')
  const [saving, setSaving] = useState(false)
  const [photoBusy, setPhotoBusy] = useState(false)

  // 사진 변경: 화면에서 정사각형·320px로 줄여 올린다. 프로필 문서는 서버가 바꾸고, 헤더는 실시간 구독으로 바로 반영된다
  async function changePhoto(e) {
    const file = e.target.files?.[0]
    e.target.value = ''
    if (!file) return
    setError('')
    setPhotoBusy(true)
    try {
      await api.uploadAvatar(await resizeImage(file, { max: 320, square: true }))
      notifications.success('프로필 사진을 바꿨습니다.')
    } catch (err) {
      setError(toUserMessage(err, '사진을 올리지 못했습니다.'))
    } finally {
      setPhotoBusy(false)
    }
  }

  async function resetPhoto() {
    setError('')
    setPhotoBusy(true)
    try {
      await api.resetAvatar()
      notifications.info('기본 프로필 사진으로 바꿨습니다.')
    } catch (err) {
      setError(toUserMessage(err, '바꾸지 못했습니다.'))
    } finally {
      setPhotoBusy(false)
    }
  }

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

  return (
    <section className="mine profile">
      <header className="page-hero hero-title">
        <p className="hero-kicker">Account</p>
        <h2 className="hero-big page-hero-big">
          <span className="hero-line2">My<span className="hero-bars" />Profile</span>
        </h2>
      </header>

      <div className="profile-body">
        <div className="avatar-edit">
          <Avatar src={profile?.photoURL} size={132} className="avatar-lg" alt="프로필 사진" />
          <div className="avatar-actions">
            <label className={`text-btn file-btn ${photoBusy ? 'busy' : ''}`}>
              {photoBusy ? '올리는 중…' : '사진 변경'}
              <input type="file" accept={ACCEPT} onChange={changePhoto} disabled={photoBusy} hidden />
            </label>
            {profile?.photoURL && (
              <button type="button" className="text-btn" onClick={resetPhoto} disabled={photoBusy}>기본 사진으로</button>
            )}
          </div>
        </div>
        <dl className="profile-info">
          <div><dt>이메일</dt><dd>{user.email}</dd></div>
          <div><dt>학번</dt><dd>{profile?.studentId || '-'}</dd></div>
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
