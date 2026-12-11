import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth'
import { doc, setDoc, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase'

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
      const messages = {
        'auth/invalid-credential': '이메일 또는 비밀번호가 올바르지 않습니다.',
        'auth/invalid-email': '이메일 형식이 올바르지 않습니다.',
        'auth/email-already-in-use': '이미 가입된 이메일입니다.',
        'auth/weak-password': '비밀번호는 6자 이상이어야 합니다.',
        'auth/too-many-requests': '시도가 너무 많습니다. 잠시 후 다시 시도해 주세요.',
        'auth/network-request-failed': '네트워크 연결을 확인해 주세요.',
      }
      setError(messages[err.code] || `처리하지 못했습니다. (${err.code || err.message})`)
    } finally {
      setLoading(false)
    }
  }

  return (
    <div className="auth-wrap">
      <form className="card auth" onSubmit={handleSubmit}>
        <h1>장비 대여</h1>
        <p className="muted">동아리·학과 장비를 신청하고 대여 현황을 확인하세요.</p>
        <div className="tabs">
          <button type="button" className={mode === 'login' ? 'on' : ''} onClick={() => { setMode('login'); setError('') }}>로그인</button>
          <button type="button" className={mode === 'signup' ? 'on' : ''} onClick={() => { setMode('signup'); setError('') }}>회원가입</button>
        </div>
        {mode === 'signup' && (
          <label>이름
            <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={30} />
          </label>
        )}
        <label>이메일
          <input type="email" value={email} onChange={(e) => setEmail(e.target.value)} autoComplete="email" />
        </label>
        <label>비밀번호
          <input type="password" value={password} onChange={(e) => setPassword(e.target.value)}
            autoComplete={mode === 'login' ? 'current-password' : 'new-password'} />
        </label>
        {error && <p className="error" role="alert">{error}</p>}
        <button className="primary" disabled={loading}>
          {loading ? '처리 중…' : mode === 'login' ? '로그인' : '가입하기'}
        </button>
      </form>
    </div>
  )
}
