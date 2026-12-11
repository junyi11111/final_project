import { Link } from 'react-router-dom'

// 메인 페이지 (로그인 후 첫 화면)
// 가운데 문구는 화면에 고정(sticky)되고, 다음 단계에서 그 뒤로 배경 이미지가 스크롤된다.
export default function HomePage() {
  return (
    <section className="home">
      <div className="hero-sticky">
        <div className="hero-title">
          <p className="hero-kicker">Convenience Item Rental Service</p>
          <h1 className="hero-big">
            <span className="hero-line1">Item</span>
            <span className="hero-line2"><span className="hero-bars" aria-hidden="true" />Rental</span>
          </h1>
        </div>
        <Link to="/equipment" className="rent-now">Rental Now</Link>
      </div>
    </section>
  )
}
