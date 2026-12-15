// 이용 안내·약관·개인정보처리방침 공통 틀: 항목을 누르면 펼쳐지는 문서
export default function PolicyDoc({ title, intro, sections, footnote }) {
  return (
    <section className="guide-page">
      <h1>{title}</h1>
      <p className="muted">{intro}</p>
      {sections.map((s, i) => (
        <details key={s.title} className="guide-item" open={i === 0}>
          <summary>{s.title}</summary>
          <ul>
            {s.items.map((t) => <li key={t}>{t}</li>)}
          </ul>
        </details>
      ))}
      {footnote && <p className="guide-footnote muted">{footnote}</p>}
    </section>
  )
}
