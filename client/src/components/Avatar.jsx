import { useState } from 'react'

export const DEFAULT_AVATAR = '/images/default-avatar.webp'

// 동그란 프로필 사진. 사진이 없거나 불러오지 못하면 기본 사진
export default function Avatar({ src, size = 32, className = '', alt = '' }) {
  const [failedSrc, setFailedSrc] = useState(null)
  const url = src && src !== failedSrc ? src : DEFAULT_AVATAR
  return (
    <img className={`avatar-img ${className}`} src={url} alt={alt} width={size} height={size}
      style={{ width: size, height: size }} onError={() => src && setFailedSrc(src)} />
  )
}
