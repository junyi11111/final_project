import { Link } from 'react-router-dom'

// 메인 페이지 (로그인 후 첫 화면)
// 가운데 문구는 화면에 고정(sticky)되고, 다음 단계에서 그 뒤로 배경 이미지가 스크롤된다.
export default function HomePage() {
  return (
    <section className="home">
      {/* 직접 제작한 배경(투명 PNG → WebP). 화면 너비에 맞춰 늘어나고 문구 뒤로 스크롤된다.
          폭 680px 이하(휴대폰)는 물건을 양옆으로 배치한 휴대폰용 배경 (두 배경 모두 가로:세로 = 1:2.5) */}
      <picture>
        <source
          media="(max-width: 680px)"
          srcSet="/images/home-bg-mobile-750.webp 750w, /images/home-bg-mobile-1200.webp 1200w"
          sizes="100vw"
        />
        <img
          className="home-bg"
          src="/images/home-bg-1200.webp"
          srcSet="/images/home-bg-1200.webp 1200w, /images/home-bg-2400.webp 2400w"
          sizes="100vw"
          width="2400"
          height="6000"
          alt=""
          decoding="async"
        />
      </picture>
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
