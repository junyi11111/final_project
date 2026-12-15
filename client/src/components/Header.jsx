import { NavLink, Link } from 'react-router-dom'
import Avatar from './Avatar'

// 상단 바: 왼쪽 메뉴 / 가운데 로고 / 오른쪽 사용자 상자 (아이웹 템플릿 배치 참고)
export default function Header({ displayName, photoURL, isAdmin, onLogout }) {
  return (
    <header className="site-header">
      <nav className="site-nav">
        <NavLink to="/equipment" data-text="장비 목록">장비 목록</NavLink>
        <NavLink to="/my" data-text="내 신청">내 신청</NavLink>
        <NavLink to="/profile" data-text="내 정보">내 정보</NavLink>
        {isAdmin && <NavLink to="/admin" data-text="관리자">관리자</NavLink>}
        <NavLink to="/qna" className="qna-nav" data-text="Q&A">Q&amp;A</NavLink>
      </nav>
      <Link to="/" className="site-logo">Make rentals convenient</Link>
      <div className="site-user">
        <NavLink to="/qna" className="qna-link" data-text="Q & A">Q &amp; A</NavLink>
        <Link to="/profile" className="header-avatar" aria-label="내 정보"><Avatar src={photoURL} size={34} /></Link>
        <Link to="/profile" className="box-btn user-name">{displayName}{isAdmin && ' · 관리자'}</Link>
        <button className="box-btn" onClick={onLogout}>로그아웃</button>
      </div>
    </header>
  )
}
