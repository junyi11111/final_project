import { SORT_STRATEGIES } from '../sort/rentalSort'

// 정렬 전략 선택 (Strategy의 Context에 전략을 넘기는 쪽)
export default function SortSelect({ value, onChange }) {
  return (
    <label className="sort-select">정렬
      <select value={value} onChange={(e) => onChange(e.target.value)}>
        {SORT_STRATEGIES.map((s) => <option key={s.key} value={s.key}>{s.label}</option>)}
      </select>
    </label>
  )
}
