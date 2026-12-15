import { useEffect, useState } from 'react'
import { Routes, Route, Navigate, useLocation } from 'react-router-dom'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { doc, onSnapshot } from 'firebase/firestore'
import { auth, db } from './firebase'
import Header from './components/Header'
import Footer from './components/Footer'
import LoginPage from './pages/LoginPage'
import HomePage from './pages/HomePage'
import EquipmentPage from './pages/EquipmentPage'
import MyRentalsPage from './pages/MyRentalsPage'
import ProfilePage from './pages/ProfilePage'
import AdminPage from './pages/AdminPage'
import GuidePage from './pages/GuidePage'
import PrivacyPage from './pages/PrivacyPage'
import TermsPage from './pages/TermsPage'
import QnaPage from './pages/QnaPage'
import Toaster from './components/Toaster'

export default function App() {
  const [user, setUser] = useState(undefined) // undefined: 확인 중, null: 비로그인
  // 프로필: undefined = 불러오는 중, null = 없음. 로딩과 '관리자 아님'을 구분해야 새로고침 시 권한 판단이 틀리지 않는다 (Issue #3)
  const [profile, setProfile] = useState(undefined)
  const location = useLocation()

  useEffect(() => onAuthStateChanged(auth, (u) => setUser(u)), [])

  // 페이지를 옮기면 맨 위부터 보이게 한다 (푸터 링크를 누르면 아래에 머무르는 문제)
  useEffect(() => { window.scrollTo(0, 0) }, [location.pathname])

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
      <Header displayName={profile?.displayName || user.email} photoURL={profile?.photoURL} isAdmin={isAdmin} onLogout={() => signOut(auth)} />
      <main className={location.pathname === '/' ? 'full' : ''}>
        <Routes>
          <Route path="/" element={<HomePage />} />
          <Route path="/equipment" element={<EquipmentPage user={user} />} />
          <Route path="/my" element={<MyRentalsPage user={user} />} />
          <Route path="/profile" element={<ProfilePage key={profile?.displayName ?? ''} user={user} profile={profile} />} />
          <Route path="/qna" element={<QnaPage isAdmin={isAdmin} />} />
          <Route path="/guide" element={<GuidePage />} />
          <Route path="/privacy" element={<PrivacyPage />} />
          <Route path="/terms" element={<TermsPage />} />
          <Route path="/admin" element={isAdmin ? <AdminPage /> : <Navigate to="/" replace />} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Routes>
      </main>
      <Footer />
      <Toaster />
    </div>
  )
}
