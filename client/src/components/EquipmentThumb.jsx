import { useState } from 'react'

// 장비 사진: 물품 문서의 imageUrl(관리자가 올린 사진 포함) → 없으면 기본 경로 → 그래도 없으면 이름 첫 글자
export default function EquipmentThumb({ equipmentId, src, name, className = '' }) {
  const url = src || `/images/equipment/${equipmentId}.webp`
  const [failedUrl, setFailedUrl] = useState(null)
  return (
    <div className={`thumb ${className}`}>
      {failedUrl === url
        ? <span aria-hidden="true">{(name || '?').slice(0, 1)}</span>
        : <img src={url} alt="" loading="lazy" onError={() => setFailedUrl(url)} />}
    </div>
  )
}
