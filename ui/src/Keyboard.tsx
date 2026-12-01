import { useState } from 'react'
import { t } from './i18n'

const ROWS = ['1234567890', 'qwertyuiop', "asdfghjkl'", 'zxcvbnm', 'àèéìòù']

/** On-screen keyboard: types at the end of `value`. Shift capitalises the next letter only. */
export default function Keyboard({ value, onChange }: { value: string; onChange: (v: string) => void }) {
  const [shift, setShift] = useState(false)
  const key = (c: string) => (
    <button
      key={c}
      type="button"
      onClick={() => {
        onChange(value + (shift ? c.toUpperCase() : c))
        setShift(false)
      }}
    >
      {shift ? c.toUpperCase() : c}
    </button>
  )

  return (
    <div className="keyboard">
      {ROWS.slice(0, 3).map((row) => (
        <div key={row} className="row">{[...row].map(key)}</div>
      ))}
      <div className="row">
        <button type="button" className="wide" aria-label={t('shift')} aria-pressed={shift} onClick={() => setShift(!shift)}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M12 4l8 8h-4.5v7h-7v-7H4z" />
          </svg>
        </button>
        {[...ROWS[3]].map(key)}
        <button type="button" className="wide" aria-label={t('backspace')} onClick={() => onChange(value.slice(0, -1))}>
          <svg viewBox="0 0 24 24" aria-hidden="true">
            <path d="M9 5h11v14H9l-6-7zM12 9l6 6M18 9l-6 6" />
          </svg>
        </button>
      </div>
      <div className="row">
        {[...ROWS[4]].map(key)}
        <button type="button" className="space" aria-label={t('space')} onClick={() => onChange(value + ' ')} />
      </div>
    </div>
  )
}
