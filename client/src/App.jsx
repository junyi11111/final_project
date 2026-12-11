import { useEffect, useState } from 'react'
import { Routes, Route, NavLink, Navigate } from 'react-router-dom'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from './firebase'
import LoginPage from './pages/LoginPage'
import EquipmentPage from './pages/EquipmentPage'
import MyRentalsPage from './pages/MyRentalsPage'
import ProfilePage from './pages/ProfilePage'
import AdminPage from './pages/AdminPage'

export default function App() {
  const [user, setUser] = useState(undefined) // undefined: 확인 중, null: 비로그인
  // 프로필: undefined = 불러오는 중, null = 없음. 로딩과 '관리자 아님'을 구분해야 새로고침 시 권한 판단이 틀리지 않는다 (Issue #3)
  const [profile, setProfile] = useState(undefined)

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), [])

  // 프로필(역할 포함)을 실시간으로 구독한다. 가입 직후 문서가 생성되면 바로 반영된다.
  useEffect(() => {
    if (user === undefined) return // 로그인 확인 중에는 프로필 상태를 건드리지 않는다
    if (user === null) {
      setProfile(null)
      return
    }
    setProfile(undefined)
    return onSnapshot(
      doc(db, 'users', user.uid),
      (snap) => setProfile(snap.exists() ? { id: snap.id, ...snap.data() } : null),
      () => setProfile(null),
    )
  }, [user])

  if (user === undefined) return <div className="center muted">로그인 상태 확인 중…</div>

  if (!user) {
    return (
      <Routes>
        <Route path="/login" element={<LoginPage />} />
        <Route path="*" element={<Navigate to="/login" replace />} />
      </Routes>
    )
  }

  if (profile === undefined) return <div className="center muted">사용자 정보를 불러오는 중…</div>

  const isAdmin = profile?.role === 'admin'

  return (
    <div className="layout">
      <header className="topbar">
        <strong className="brand">장비 대여</strong>
        <nav>
          <NavLink to="/" end>장비 목록</NavLink>
          <NavLink to="/my">내 신청</NavLink>
          <NavLink to="/profile">내 정보</NavLink>
          {isAdmin && <NavLink to="/admin">관리자</NavLink>}
        </nav>
        <div className="who">
          <span>{profile?.displayName || user.email}{isAdmin && ' (관리자)'}</span>
          <button className="ghost" onClick={() => signOut(auth)}>로그아웃</button>
        </div>
      </header>
      <main>
        <Routes>
          <Route path="/" element={<EquipmentPage user={user} />} />
          <Route path="/my" element={<MyRentalsPage user={user} />} />
          <Route path="/profile" element={<ProfilePage key={profile?.displayName ?? ''} user={user} profile={profile} />} />
          <Route path="/admin" element={isAdmin ? <AdminPage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
    </div>
  )
}
