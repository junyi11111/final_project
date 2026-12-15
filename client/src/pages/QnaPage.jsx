import { useEffect, useState } from 'react'
import { api } from '../api'
import { toUserMessage } from '../adapters/firebase'
import { notifications } from '../notify/NotificationCenter'

// Q&A 게시판: 누구나 질문, 관리자만 답변. 비밀글은 작성자와 관리자만 열람 (가리는 일은 서버가 한다)
const EMPTY = { title: '', content: '', secret: false }
const fmt = (v) => (v ? new Date(v).toLocaleDateString('ko-KR') : '')

export default function QnaPage({ isAdmin }) {
  const [list, setList] = useState([])
  const [loading, setLoading] = useState(true)
  const [error, setError] = useState('')
  const [writing, setWriting] = useState(false)
  const [draft, setDraft] = useState(EMPTY)
  const [openId, setOpenId] = useState(null)
  const [answerDraft, setAnswerDraft] = useState({})
  const [busy, setBusy] = useState(null)

  async function load() {
    try {
      setList(await api.listQuestions())
      setError('')
    } catch (err) {
      setError(toUserMessage(err, '질문 목록을 불러오지 못했습니다.'))
    } finally {
      setLoading(false)
    }
  }
  // 첫 목록 (setState는 응답이 온 뒤에만 한다)
  useEffect(() => {
    api.listQuestions()
      .then(setList, (err) => setError(toUserMessage(err, '질문 목록을 불러오지 못했습니다.')))
      .finally(() => setLoading(false))
  }, [])

  async function run(key, task, done) {
    setBusy(key)
    setError('')
    try {
      await task()
      if (done) notifications.success(done)
      await load()
      return true
    } catch (err) {
      setError(toUserMessage(err, '처리하지 못했습니다.'))
      return false
    } finally {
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

  function remove(q) {
    if (!window.confirm('이 질문을 삭제할까요?')) return
    run(q.id, () => api.deleteQuestion(q.id), '질문을 삭제했습니다.')
  }

  async function answer(q) {
    const content = (answerDraft[q.id] ?? q.answer?.content ?? '').trim()
    if (!content) return setError('답변 내용을 입력해 주세요.')
    if (await run(q.id, () => api.answerQuestion(q.id, content), '답변을 등록했습니다.'))
      setAnswerDraft((d) => ({ ...d, [q.id]: undefined }))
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
          <label className="login-field">제목
            <input value={draft.title} maxLength={60} onChange={(e) => setDraft({ ...draft, title: e.target.value })} />
          </label>
          <label className="login-field">내용
            <textarea rows={5} value={draft.content} maxLength={1000}
              onChange={(e) => setDraft({ ...draft, content: e.target.value })} />
          </label>
          <label className="qna-secret">
            <input type="checkbox" checked={draft.secret} onChange={(e) => setDraft({ ...draft, secret: e.target.checked })} />
            비밀글 (나와 관리자만 볼 수 있어요)
          </label>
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
            return (
              <li key={q.id} className={`qna-item ${q.canView ? '' : 'locked'}`}>
                <button type="button" className="qna-head" disabled={!q.canView}
                  onClick={() => setOpenId(open ? null : q.id)} aria-expanded={open}>
                  <span className={`qna-badge ${q.answered ? 'done' : ''}`}>{q.answered ? '답변 완료' : '답변 대기'}</span>
                  <span className="qna-title">
                    {q.secret && <span className="qna-lock" aria-label="비밀글">🔒 </span>}
                    {q.title}
                  </span>
                  <span className="qna-meta">
                    {q.authorName}{isAdmin && q.authorStudentId ? `(${q.authorStudentId})` : ''} · {fmt(q.createdAt)}
                  </span>
                </button>
                {open && (
                  <div className="qna-body">
                    <p className="qna-content">{q.content}</p>
                    {q.answer && (
                      <div className="qna-answer">
                        <p className="qna-answer-label">관리자 답변 · {fmt(q.answer.answeredAt)}</p>
                        <p className="qna-content">{q.answer.content}</p>
                      </div>
                    )}
                    {isAdmin && (
                      <div className="qna-answer-form">
                        <textarea rows={3} maxLength={1000} placeholder="답변을 입력하세요"
                          value={answerDraft[q.id] ?? q.answer?.content ?? ''}
                          onChange={(e) => setAnswerDraft((d) => ({ ...d, [q.id]: e.target.value }))} />
                        <button type="button" className="box-dark" disabled={busy === q.id} onClick={() => answer(q)}>
                          {q.answer ? '답변 수정' : '답변 등록'}
                        </button>
                      </div>
                    )}
                    {(q.mine || isAdmin) && (
                      <button type="button" className="text-btn danger-text" disabled={busy === q.id} onClick={() => remove(q)}>삭제</button>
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
