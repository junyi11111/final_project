import { useState } from 'react'

// 장비 사진 (없거나 불러오지 못하면 이름 첫 글자)
export default function EquipmentThumb({ equipmentId, name, className = '' }) {
  const [failed, setFailed] = useState(false)
  return (
    <div className={`thumb ${className}`}>
      {failed
        ? <span aria-hidden="true">{(name || '?').slice(0, 1)}</span>
        : <img src={`/images/equipment/${equipmentId}.webp`} alt="" loading="lazy" onError={() => setFailed(true)} />}
    </div>
  )
}
