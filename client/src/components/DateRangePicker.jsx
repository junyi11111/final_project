// 대여 기간 선택 달력: 지난 날짜·예약된 날짜·내 신청 기간은 회색으로 막는다
import { useState } from 'react'
import { monthGrid, dayStatus, nextSelection, todayKST } from '../calendar/dates'

const WEEK = ['일', '월', '화', '수', '목', '금', '토']

export default function DateRangePicker({ value, onChange, booked = [], mine = [], onReason }) {
  const today = todayKST()
  const [view, setView] = useState(() => {
    const base = value.startDate || today
    return { y: +base.slice(0, 4), m: +base.slice(5, 7) - 1 }
  })
  const ctx = { today, booked, mine }
  const move = (delta) => setView(({ y, m }) => {
    const d = new Date(Date.UTC(y, m + delta, 1))
    return { y: d.getUTCFullYear(), m: d.getUTCMonth() }
  })
  const isCurrentMonth = view.y === +today.slice(0, 4) && view.m === +today.slice(5, 7) - 1

  function pick(date) {
    const next = nextSelection(value, date, ctx)
    onReason?.(next.reason || '')
    onChange({ startDate: next.startDate, endDate: next.endDate })
  }

  const selected = (d) => value.startDate && d >= value.startDate && d <= (value.endDate || value.startDate)

  return (
    <div className="drp">
      <div className="drp-head">
        <button type="button" onClick={() => move(-1)} disabled={isCurrentMonth} aria-label="이전 달">‹</button>
        <strong>{view.y}. {String(view.m + 1).padStart(2, '0')}</strong>
        <button type="button" onClick={() => move(1)} aria-label="다음 달">›</button>
      </div>
      <table className="drp-grid">
        <thead><tr>{WEEK.map((w) => <th key={w}>{w}</th>)}</tr></thead>
        <tbody>
          {monthGrid(view.y, view.m).map((week, i) => (
            <tr key={i}>
              {week.map((d, j) => {
                if (!d) return <td key={j} />
                const st = dayStatus(d, ctx)
                const cls = [`d-${st}`, selected(d) ? 'sel' : '', d === value.startDate ? 'start' : '', d === value.endDate ? 'end' : ''].join(' ')
                return (
                  <td key={j}>
                    <button type="button" className={cls} disabled={st !== 'free'} onClick={() => pick(d)}
                      aria-label={`${d}${st === 'booked' ? ' 마감' : st === 'mine' ? ' 내 신청' : ''}`}
                      aria-pressed={Boolean(selected(d))}>
                      {+d.slice(8)}
                    </button>
                  </td>
                )
              })}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="drp-legend">
        <span><i className="lg lg-booked" />마감(남은 수량 없음)</span>
        <span><i className="lg lg-mine" />내 신청</span>
        <span><i className="lg lg-sel" />선택</span>
      </p>
    </div>
  )
}
