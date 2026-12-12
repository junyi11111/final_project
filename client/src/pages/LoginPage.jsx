import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase'
import { toUserMessage } from '../adapters/firebase'

export default function LoginPage() {
  const [mode, setMode] = useState('login')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  const [error, setError] = useState('')
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!email.trim() || !password) return setError('이메일과 비밀번호를 입력해 주세요.')
    if (mode === 'signup') {
      if (!displayName.trim()) return setError('이름을 입력해 주세요.')
      if (displayName.trim().length > 30) return setError('이름은 30자 이내로 입력해 주세요.')
      if (password.length < 6) return setError('비밀번호는 6자 이상이어야 합니다.')
    }
    setLoading(true)
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      } else {
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        await updateProfile(cred.user, { displayName: displayName.trim() })
        await setDoc(doc(db, 'users', cred.user.uid), {
          email: cred.user.email,
          displayName: displayName.trim(),
          role: 'user',
          createdAt: serverTimestamp(),
        })
      }
      navigate('/', { replace: true })
    } catch (err) {
      setError(toUserMessage(err, '처리하지 못했습니다.'))
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="login-page">
      <header className="login-top">
        <span className="site-logo">Make rentals convenient</span>
      </header>

      <div className="login-body">
        <section className="login-hero hero-title" aria-hidden="true">
          <p className="hero-kicker">Convenience Item Rental Service</p>
          <div className="hero-big">
            <span className="hero-line1">Item</span>
            <span className="hero-line2"><span className="hero-bars" />Rental</span>
          </div>
        </section>

        <form className="login-form" onSubmit={handleSubmit}>
          <h1 className="login-title">{mode === 'login' ? 'Sign in' : 'Create account'}</h1>
          <p className="login-sub">동아리·학과 장비를 신청하고 대여 현황을 확인하세요.</p>
          <div className="login-tabs" role="tablist">
            <button type="button" role="tab" aria-selected={mode === 'login'} className={mode === 'login' ? 'on' : ''}
              onClick={() => { setMode('login'); setError('') }}>로그인</button>
            <button type="button" role="tab" aria-selected={mode === 'signup'} className={mode === 'signup' ? 'on' : ''}
              onClick={() => { setMode('signup'); setError('') }}>회원가입</button>
          </div>
          {mode === 'signup' && (
            <label className="login-field">이름
              <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={30} />
            </label>
          )}
          <label className="login-field">이메일
            <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
          </label>
          <label className="login-field">비밀번호
            <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
              autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
          </label>
          {error && <p className="error" role="alert">{error}</p>}
          <button className="primary login-submit" disabled={loading}>
            {loading ? '처리 중…' : mode === 'login' ? 'Sign in' : 'Join now'}
          </button>
        </form>
      </div>
    </div>
  )
}
