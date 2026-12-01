import { useEffect, useState } from 'react'
import type { Place } from './bindings/Place'
import { t } from './i18n'
import Keyboard from './Keyboard'
import Panel from './Panel'

/** The daemon's last answer; `places: null` means TomTom could not be reached. */
export type Results = { q: string; places: Place[] | null }

type Props = {
  open: boolean
  results: Results | null
  onSearch: (q: string) => void
  onPick: (p: Place) => void
  onClose: () => void
}

/** "Where to?": the typed text and its results on the left, the keyboard on the right. */
export default function Search({ open, results, onSearch, onPick, onClose }: Props) {
  const [query, setQuery] = useState('')
  const q = query.trim()

  // typeahead: ask once the typing pauses
  useEffect(() => {
    if (q.length < 3) return
    const id = setTimeout(() => onSearch(q), 400)
    return () => clearTimeout(id)
  }, [q]) // not onSearch: it is a new function on every render

  const shown = q.length >= 3 && results?.q === q ? results : null // drop answers to older text

  return (
    <Panel open={open} className="search-panel" title={t('whereTo')} onClose={onClose}>
      <div className="search-body">
        <div className="search-side">
          <input
            className="search-input"
            inputMode="none" // the on-screen keyboard types here; a physical one still works
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            placeholder={t('searchPlaceholder')}
            aria-label={t('searchPlaceholder')}
            autoComplete="off"
            spellCheck={false}
          />
          {shown?.places === null && <p className="field-note">{t('searchFailed')}</p>}
          {shown?.places?.length === 0 && <p className="field-note">{t('noResults')}</p>}
          <ul className="results">
            {shown?.places?.map((p) => (
              <li key={`${p.lat},${p.lon},${p.name}`}>
                <button
                  onClick={() => {
                    onPick(p)
                    setQuery('')
                  }}
                >
                  <span>{p.name}</span>
                  {p.address && <small>{p.address}</small>}
                </button>
              </li>
            ))}
          </ul>
        </div>
        <Keyboard value={query} onChange={setQuery} />
      </div>
    </Panel>
  )
}
