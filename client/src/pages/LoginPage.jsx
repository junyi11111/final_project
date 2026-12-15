import { useState } from 'react'
import { useNavigate } from 'react-router-dom'
import {
  signInWithEmailAndPassword,
  createUserWithEmailAndPassword,
  updateProfile,
} from 'firebase/auth'
import { doc, writeBatch, serverTimestamp } from 'firebase/firestore'
import { auth, db } from '../firebase'
import { toUserMessage } from '../adapters/firebase'

// 학번: 숫자 8~10자리. 같은 학번으로 두 번 가입할 수 없다 (서버 확인 + Firestore Rules)
const STUDENT_ID = /^\d{8,10}$/
const SIGNUP_ERROR_KEY = 'signupError'

async function studentIdAvailable(sid) {
  const res = await fetch(`/api/student-ids/${sid}/available`)
  if (!res.ok) throw new Error('학번을 확인하지 못했습니다. 잠시 후 다시 시도해 주세요.')
  return (await res.json()).available
}

export default function LoginPage() {
  const [mode, setMode] = useState('login')
  const [studentId, setStudentId] = useState('')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [displayName, setDisplayName] = useState('')
  // 가입 도중 실패하면 계정을 지우고 로그인 화면이 다시 그려지므로, 오류 문구를 잠시 저장해 두었다가 보여 준다
  const [error, setError] = useState(() => {
    const saved = sessionStorage.getItem(SIGNUP_ERROR_KEY) || ''
    sessionStorage.removeItem(SIGNUP_ERROR_KEY)
    return saved
  })
  const [loading, setLoading] = useState(false)
  const navigate = useNavigate()

  async function handleSubmit(e) {
    e.preventDefault()
    setError('')
    if (!email.trim() || !password) return setError('이메일과 비밀번호를 입력해 주세요.')
    if (mode === 'signup') {
      if (!displayName.trim()) return setError('이름을 입력해 주세요.')
      if (displayName.trim().length > 30) return setError('이름은 30자 이내로 입력해 주세요.')
      if (!STUDENT_ID.test(studentId)) return setError('학번은 숫자 8~10자리로 입력해 주세요.')
      if (password.length < 6) return setError('비밀번호는 6자 이상이어야 합니다.')
    }
    setLoading(true)
    try {
      if (mode === 'login') {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      } else {
        if (!(await studentIdAvailable(studentId))) {
          setLoading(false)
          return setError('이미 가입된 학번입니다. 학번을 다시 확인해 주세요.')
        }
        const cred = await createUserWithEmailAndPassword(auth, email.trim(), password)
        try {
          await updateProfile(cred.user, { displayName: displayName.trim() })
          // 프로필과 학번 점유 문서를 한 번에 쓴다. 학번이 그 사이 쓰였다면 Rules가 거절한다
          const batch = writeBatch(db)
          batch.set(doc(db, 'users', cred.user.uid), {
            email: cred.user.email,
            displayName: displayName.trim(),
            studentId,
            role: 'user',
            createdAt: serverTimestamp(),
          })
          batch.set(doc(db, 'studentIds', studentId), { uid: cred.user.uid })
          await batch.commit()
        } catch (err) {
          // 프로필을 못 만들었으면 방금 만든 계정도 지워서, 같은 이메일로 다시 가입할 수 있게 한다
          sessionStorage.setItem(SIGNUP_ERROR_KEY, toUserMessage(err, '가입하지 못했습니다.', {
            'permission-denied': '이미 가입된 학번이거나 입력값이 올바르지 않습니다.',
          }))
          await cred.user.delete().catch(() => {})
          throw err
        }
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
            <>
              <label className="login-field">이름
                <input value={displayName} onChange={(e) => setDisplayName(e.target.value)} maxLength={30} />
              </label>
              <label className="login-field">학번
                <input value={studentId} inputMode="numeric" maxLength={10} placeholder="예: 2026112345"
                  onChange={(e) => setStudentId(e.target.value.replace(/\D/g, ''))} />
              </label>
            </>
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
