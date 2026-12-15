import { useEffect, useState } from 'react'
import { api } from '../api'
import { toUserMessage } from '../adapters/firebase'
import { notifications } from '../notify/NotificationCenter'

// Q&A 게시판: 누구나 질문, 관리자만 답변. 비밀글은 작성자와 관리자만 열람 (가리는 일은 서버가 한다)
// - 질문 수정: 작성자, 답변 전까지 ("질문 수정"을 눌렀을 때만 편집 창)
// - 답변: 관리자. 답변이 없을 때만 입력 창이 보이고, 답변 뒤에는 "답변 수정"을 눌러야 다시 열린다
// - 목록은 10초마다, 그리고 창으로 돌아올 때 새로 읽어 다른 사람의 수정·답변이 바로 보인다
const EMPTY = { title: '', content: '', secret: false }
const REFRESH_MS = 10_000
const fmt = (v) => (v ? new Date(v).toLocaleDateString('ko-KR') : '')

function QuestionFields({ value, onChange }) {
  return (
    <>
      <label className="login-field">제목
        <input value={value.title} maxLength={60} onChange={(e) => onChange({ ...value, title: e.target.value })} />
      </label>
      <label className="login-field">내용
        <textarea rows={5} value={value.content} maxLength={1000}
          onChange={(e) => onChange({ ...value, content: e.target.value })} />
      </label>
      <label className="qna-secret">
        <input type="checkbox" checked={value.secret} onChange={(e) => onChange({ ...value, secret: e.target.checked })} />
        비밀글 (나와 관리자만 볼 수 있어요)
      </label>
    </>
  )
}

export default function QnaPage({ isAdmin }) {
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [writing, setWriting] = useState(false)
  const [draft, setDraft] = useState(EMPTY)
  const [openId, setOpenId] = useState(null)
  const [editQ, setEditQ] = useState(null) // { id, title, content, secret } 수정 중인 질문
  const [editA, setEditA] = useState(null) // { id, content } 작성·수정 중인 답변
  const [busy, setBusy] = useState(null)

  const reload = () => api.listQuestions().then(setList, () => {})

  // 첫 목록 + 주기적 새로고침 (setState는 응답이 온 뒤에만 한다)
  useEffect(() => {
    api.listQuestions()
      .then(setList, (err) => setError(toUserMessage(err, '질문 목록을 불러오지 못했습니다.')))
      .finally(() => setLoading(false))
    const refresh = () => { if (document.visibilityState === 'visible') reload() }
    const timer = setInterval(refresh, REFRESH_MS)
    window.addEventListener('focus', refresh)
    document.addEventListener('visibilitychange', refresh)
    return () => {
      clearInterval(timer)
      window.removeEventListener('focus', refresh)
      document.removeEventListener('visibilitychange', refresh)
    }
  }, [])

  async function run(key, task, done) {
    setBusy(key)
    setError('')
    try {
      await task()
      if (done) notifications.success(done)
      return true
    } catch (err) {
      setError(toUserMessage(err, '처리하지 못했습니다.'))
      return false
    } finally {
      await reload() // 실패했어도 최신 상태로 (예: 그 사이 답변이 달림)
      setBusy(null)
    }
  }

  async function submit(e) {
    e.preventDefault()
    if (!draft.title.trim() || !draft.content.trim()) return setError('제목과 내용을 입력해 주세요.')
    if (await run('new', () => api.askQuestion(draft), '질문을 등록했습니다.')) {
      setDraft(EMPTY)
      setWriting(false)
    }
  }

  async function saveQuestion(e) {
    e.preventDefault()
    if (!editQ.title.trim() || !editQ.content.trim()) return setError('제목과 내용을 입력해 주세요.')
    const { id, ...body } = editQ
    if (await run(id, () => api.updateQuestion(id, body), '질문을 수정했습니다.')) setEditQ(null)
  }

  async function saveAnswer(q) {
    const content = editA.content.trim()
    if (!content) return setError('답변 내용을 입력해 주세요.')
    const msg = q.answer ? '답변을 수정했습니다.' : '답변을 등록했습니다.'
    if (await run(q.id, () => api.answerQuestion(q.id, content), msg)) setEditA(null)
  }

  function remove(q) {
    if (!window.confirm('이 질문을 삭제할까요?')) return
    run(q.id, () => api.deleteQuestion(q.id), '질문을 삭제했습니다.')
  }

  function toggle(q) {
    setOpenId(openId === q.id ? null : q.id)
    setEditQ(null)
    setEditA(null)
    setError('')
  }

  return (
    <section className="qna-page">
      <header className="page-hero hero-title">
        <p className="hero-kicker">Customer Support</p>
        <h2 className="hero-big page-hero-big"><span className="hero-line2">Q<span className="hero-bars" />A</span></h2>
        <p className="page-hero-sub">궁금한 점을 남기면 관리자가 답변해 드립니다.</p>
      </header>

      <div className="qna-toolbar">
        <span className="muted small">질문 {list.length}개</span>
        <button type="button" className="box-dark" onClick={() => { setWriting((w) => !w); setError('') }}>
          {writing ? '닫기' : '질문하기'}
        </button>
      </div>

      {writing && (
        <form className="qna-form" onSubmit={submit}>
          <QuestionFields value={draft} onChange={setDraft} />
          <button className="primary login-submit" disabled={busy === 'new'}>{busy === 'new' ? '등록 중…' : '등록'}</button>
        </form>
      )}

      {error && <p className="error" role="alert">{error}</p>}

      {loading ? <p className="mine-empty-small">불러오는 중…</p> : list.length === 0 ? (
        <p className="mine-empty-small">아직 질문이 없습니다. 첫 질문을 남겨 보세요.</p>
      ) : (
        <ul className="qna-list">
          {list.map((q) => {
            const open = openId === q.id && q.canView
            const editingQ = editQ?.id === q.id
            const editingA = editA?.id === q.id
            return (
              <li key={q.id} className={`qna-item ${q.canView ? '' : 'locked'}`}>
                <button type="button" className="qna-head" disabled={!q.canView} onClick={() => toggle(q)} aria-expanded={open}>
                  <span className={`qna-badge ${q.answered ? 'done' : ''}`}>{q.answered ? '답변 완료' : '답변 대기'}</span>
                  <span className="qna-title">
                    {q.secret && <span className="qna-lock" aria-label="비밀글">🔒 </span>}
                    {q.title}
                  </span>
                  <span className="qna-meta">
                    {q.authorName}{isAdmin && q.authorStudentId ? `(${q.authorStudentId})` : ''} · {fmt(q.createdAt)}
                    {q.edited && ' · 수정됨'}
                  </span>
                </button>

                {open && (
                  <div className="qna-body">
                    {editingQ ? (
                      <form className="qna-form qna-edit" onSubmit={saveQuestion}>
                        <QuestionFields value={editQ} onChange={setEditQ} />
                        <div className="qna-actions">
                          <button type="button" className="text-btn" onClick={() => setEditQ(null)}>취소</button>
                          <button className="box-dark" disabled={busy === q.id}>{busy === q.id ? '저장 중…' : '수정 완료'}</button>
                        </div>
                      </form>
                    ) : (
                      <p className="qna-content">{q.content}</p>
                    )}

                    {q.answer && !editingA && (
                      <div className="qna-answer">
                        <p className="qna-answer-label">관리자 답변 · {fmt(q.answer.answeredAt)}</p>
                        <p className="qna-content">{q.answer.content}</p>
                      </div>
                    )}

                    {isAdmin && (editingA || !q.answer) && (
                      <div className="qna-answer-form">
                        <textarea rows={3} maxLength={1000} placeholder="답변을 입력하세요"
                          value={editingA ? editA.content : ''}
                          onChange={(e) => setEditA({ id: q.id, content: e.target.value })} />
                        <div className="qna-actions">
                          {q.answer && <button type="button" className="text-btn" onClick={() => setEditA(null)}>취소</button>}
                          <button type="button" className="box-dark" disabled={busy === q.id || !editingA} onClick={() => saveAnswer(q)}>
                            {q.answer ? '수정 완료' : '답변 등록'}
                          </button>
                        </div>
                      </div>
                    )}

                    {!editingQ && !editingA && (
                      <div className="qna-actions qna-tools">
                        {q.mine && !q.answered && (
                          <button type="button" className="text-btn"
                            onClick={() => setEditQ({ id: q.id, title: q.title, content: q.content, secret: q.secret })}>질문 수정</button>
                        )}
                        {isAdmin && q.answer && (
                          <button type="button" className="text-btn"
                            onClick={() => setEditA({ id: q.id, content: q.answer.content })}>답변 수정</button>
                        )}
                        {(q.mine || isAdmin) && (
                          <button type="button" className="text-btn danger-text" disabled={busy === q.id} onClick={() => remove(q)}>삭제</button>
                        )}
                      </div>
                    )}
                  </div>
                )}
              </li>
            )
          })}
        </ul>
      )}
    </section>
  )
}
