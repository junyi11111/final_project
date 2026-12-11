import { NavLink, Link } from 'react-router-dom'

// 상단 바: 왼쪽 메뉴 / 가운데 로고 / 오른쪽 사용자 상자 (아이웹 템플릿 배치 참고)
export default function Header({ displayName, isAdmin, onLogout }) {
  return (
    <header className="site-header">
      <nav className="site-nav">
        <NavLink to="/equipment">장비 목록</NavLink>
        <NavLink to="/my">내 신청</NavLink>
        <NavLink to="/profile">내 정보</NavLink>
        {isAdmin && <NavLink to="/admin">관리자</NavLink>}
      </nav>
      <Link to="/" className="site-logo">Make rentals convenient</Link>
      <div className="site-user">
        <Link to="/profile" className="box-btn">{displayName}{isAdmin && ' · 관리자'}</Link>
        <button className="box-btn" onClick={onLogout}>로그아웃</button>
      </div>
    </header>
  )
}
