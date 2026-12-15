// 하단 푸터 (아이웹 템플릿 배치 참고). 이용 안내·약관·개인정보처리방침 페이지로 연결한다.
import { Link } from 'react-router-dom'

export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <p className="footer-copy">© 2026 Make rentals convenient All rights reserved.</p>
        <nav className="footer-links" aria-label="고객 안내">
          <Link to="/guide">Customer Care</Link>
          <Link to="/privacy">Privacy Policy</Link>
          <Link to="/terms">Terms of Use</Link>
        </nav>
        <p className="footer-host">Hosted on JCloud</p>
      </div>
      <div className="footer-info">
        <p className="footer-name">Item Rental</p>
        <p>동아리·학과 장비를 간편하게 신청하고 반납하는 대여 서비스입니다.</p>
        <p className="footer-policy"><Link to="/terms">이용약관</Link><Link to="/privacy"><strong>개인정보처리방침</strong></Link></p>
        <p>문의: <a href="mailto:qkrwnsdl930309@jbnu.ac.kr">qkrwnsdl930309@jbnu.ac.kr</a></p>
        <p className="footer-year">© 2026 Make rentals convenient. All rights reserved.</p>
      </div>
    </footer>
  )
}
