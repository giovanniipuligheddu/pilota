import type { Choice } from './bindings/Choice'
import type { Guidance as Info } from './bindings/Guidance'
import type { Place } from './bindings/Place'
import type { Units } from './bindings/Units'
import { lang, t } from './i18n'

// the browser writes units in the UI language ("2,4 km", "12 min"), so no translation strings are needed
const fmt = (n: number, unit: string, digits = 0) =>
  new Intl.NumberFormat(lang, { style: 'unit', unit, maximumFractionDigits: digits }).format(n)

function distance(m: number, units: Units) {
  if (units === 'Imperial') {
    const mi = m / 1609.344
    return mi < 0.1 ? fmt(Math.round((m * 3.28084) / 50) * 50, 'foot') : fmt(mi, 'mile', mi < 10 ? 1 : 0)
  }
  return m < 1000 ? fmt(Math.round(m / 10) * 10, 'meter') : fmt(m / 1000, 'kilometer', m < 10_000 ? 1 : 0)
}

function duration(s: number) {
  const min = Math.max(1, Math.round(s / 60))
  return min < 60 ? fmt(min, 'minute') : `${fmt(Math.floor(min / 60), 'hour')} ${fmt(min % 60, 'minute')}`
}

type Props = {
  guidance: Info
  units: Units
  now: Date | null
  h24: boolean
  /** where the card moves to make room for another pop-up; `null` = centred */
  side: 'left' | 'right' | null
  onCancel: () => void
}

/** While navigating, in Tesla's layout: the next maneuver at top-left, the trip card centred above the dock. */
export default function Guidance({ guidance: g, units, now, h24, side, onCancel }: Props) {
  const arrive = new Date((now ?? new Date()).getTime() + g.left_s * 1000)
  const eta = new Intl.DateTimeFormat(lang, { hour: h24 ? '2-digit' : 'numeric', minute: '2-digit', hour12: !h24 }).format(arrive)
  const arriving = g.maneuver.startsWith('ARRIVE')

  return (
    <>
      <div className="turn">
        {/* one arrow turned by the maneuver's angle (negative = left); a pin for the destination */}
        <svg viewBox="0 0 24 24" aria-hidden="true" style={arriving ? undefined : { rotate: `${g.turn_deg}deg` }}>
          <path
            fillRule="evenodd"
            d={arriving ? 'M12 22s7-6.2 7-12a7 7 0 0 0-14 0c0 5.8 7 12 7 12zm0-9.5a2.5 2.5 0 1 1 0-5 2.5 2.5 0 0 1 0 5z' : 'M12 2l7 8h-4.5v12h-5V10H5z'}
          />
        </svg>
        <strong>{distance(g.to_maneuver_m, units)}</strong>
      </div>
      <section className={`trip ${side ?? ''}`}>
        <div className="trip-head">
          <strong className="eta">{eta}</strong>
          <span>
            {duration(g.left_s)} · {distance(g.left_m, units)}
          </span>
        </div>
        <p className="dest">{g.dest.name}</p>
        {g.dest.address && <p className="dest-address">{g.dest.address}</p>}
        <div className="progress">
          <span style={{ transform: `scaleX(${g.progress})` }} />
        </div>
        <button className="end" onClick={onCancel}>
          {t('endNav')}
        </button>
      </section>
    </>
  )
}

type PreviewProps = {
  dest: Place
  routes: Choice[]
  units: Units
  onPick: (i: number) => void
  onCancel: () => void
}

/** Before a trip: the routes on offer, fastest first. Its bar fills while the daemon waits to start it on its own. */
export function Preview({ dest, routes, units, onPick, onCancel }: PreviewProps) {
  return (
    <section className="preview">
      <p className="dest">{dest.name}</p>
      {dest.address && <p className="dest-address">{dest.address}</p>}
      {routes.map((r, i) => {
        const info = `${duration(r.time_s)} · ${distance(r.length_m, units)}`
        const extra = r.time_s - routes[0].time_s
        return (
          <button key={i} className="choice" aria-label={`${t('startRoute')}: ${info}`} onClick={() => onPick(i)}>
            <strong>{duration(r.time_s)}</strong>
            <span>{distance(r.length_m, units)}</span>
            {i ? (
              extra >= 30 && <small>+{duration(extra)}</small> // as fast as the first: nothing to add
            ) : (
              <div className="progress countdown">
                <span />
              </div>
            )}
          </button>
        )
      })}
      <button className="end" onClick={onCancel}>
        {t('cancel')}
      </button>
    </section>
  )
}
