// 이용 안내·약관·개인정보처리방침 공통 틀
// 머리는 다른 페이지(내 신청·Q&A)와 같은 큰 제목(왼쪽 단어 ≡ 오른쪽 단어), 본문은 누르면 펼쳐지는 항목
export default function PolicyDoc({ kicker, left, right, title, intro, sections, footnote }) {
  return (
    <section className="guide-page">
      <header className="page-hero hero-title">
        <p className="hero-kicker">{kicker}</p>
        <h2 className="hero-big page-hero-big">
          <span className="hero-line2">{left}<span className="hero-bars" aria-hidden="true" />{right}</span>
        </h2>
        <p className="page-hero-sub"><strong>{title}</strong></p>
      </header>
      <p className="guide-intro">{intro}</p>
      <div className="guide-list">
        {sections.map((s, i) => (
          <details key={s.title} className="guide-item" open={i === 0}>
            <summary>{s.title}</summary>
            <ul>
              {s.items.map((t) => <li key={t}>{t}</li>)}
            </ul>
          </details>
        ))}
      </div>
      {footnote && <p className="guide-footnote muted">{footnote}</p>}
    </section>
  )
}
