// 하단 푸터 (아이웹 템플릿 배치 참고). 약관 페이지는 아직 없어 링크 대신 텍스트로 둔다.
export default function Footer() {
  return (
    <footer className="site-footer">
      <div className="footer-top">
        <p className="footer-copy">© Make rentals convenient All rights reserved.</p>
        <nav className="footer-links" aria-label="고객 안내">
          <span>Customer Care</span>
          <span>Privacy Policy</span>
          <span>Terms of Use</span>
        </nav>
        <p className="footer-host">Hosted on JCloud</p>
      </div>
      <div className="footer-info">
        <p className="footer-name">Item Rental</p>
        <p>동아리·학과 장비를 간편하게 신청하고 반납하는 대여 서비스입니다.</p>
        <p>Hosted on JCloud</p>
        <p className="footer-policy"><span>이용약관</span><strong>개인정보처리방침</strong></p>
        <p>호스팅 제공자: JCloud</p>
      </div>
    </footer>
  )
}
