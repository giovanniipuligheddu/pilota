import en from './i18n/en.json'
import it from './i18n/it.json'

export type Key = keyof typeof en
// `satisfies` makes the build fail if it.json is missing a key from en.json
const strings = { en, it: it satisfies Record<Key, string> }

export const lang: keyof typeof strings = navigator.language.startsWith('it') ? 'it' : 'en'

export const t = (key: Key): string => strings[lang][key]
