// User preferences kept in localStorage: theme, language, accessibility, university branding,
// favourite and recently viewed classes.
import { createContext, useCallback, useContext, useEffect, useMemo, useState } from 'react'
import { dict } from './i18n'

const Ctx = createContext(null)
const read = (k, fallback) => {
  try { const v = localStorage.getItem(k); return v == null ? fallback : JSON.parse(v) } catch { return fallback }
}
const useStored = (key, initial) => {
  const [v, setV] = useState(() => read(key, typeof initial === 'function' ? initial() : initial))
  useEffect(() => { localStorage.setItem(key, JSON.stringify(v)) }, [key, v])
  return [v, setV]
}

export function PrefsProvider({ children }) {
  const [theme, setThemeRaw] = useStored('uvc-theme', () => (window.matchMedia('(prefers-color-scheme: dark)').matches ? 'dark' : 'light'))
  const [lang, setLang] = useStored('uvc-lang', 'en')
  const [fontScale, setFontScale] = useStored('uvc-font-scale', 100)
  const [highContrast, setHighContrast] = useStored('uvc-hc', false)
  const [reduceMotion, setReduceMotion] = useStored('uvc-reduce-motion', false)
  const [university, setUniversity] = useStored('uvc-university', { name: 'Your University', logo: '' })
  const [favourites, setFavourites] = useStored('uvc-favourites', [])
  const [recent, setRecent] = useStored('uvc-recent', [])

  useEffect(() => {
    const el = document.documentElement
    el.classList.toggle('dark', theme === 'dark')
    el.classList.toggle('hc', highContrast)
    el.classList.toggle('reduce-motion', reduceMotion)
    el.style.setProperty('--font-scale', fontScale + '%')
    el.style.colorScheme = theme
  }, [theme, highContrast, reduceMotion, fontScale])

  const setTheme = useCallback((t) => {
    const el = document.documentElement
    el.classList.add('theme-transition')
    setThemeRaw(t)
    setTimeout(() => el.classList.remove('theme-transition'), 350)
  }, [setThemeRaw])

  const t = useCallback((key, vars) => {
    let s = (lang === 'ur' && dict.ur[key]) || dict.en[key] || key
    if (vars) for (const [k, v] of Object.entries(vars)) s = s.replace(`{${k}}`, v)
    return s
  }, [lang])
  // visible translated text: Urdu gets the Nastaliq font and right-to-left direction
  const tx = useCallback((key, vars) => (lang === 'ur' && dict.ur[key]
    ? <span lang="ur" dir="rtl">{t(key, vars)}</span>
    : t(key, vars)), [lang, t])

  const toggleFavourite = useCallback((id) => setFavourites((f) => (f.includes(id) ? f.filter((x) => x !== id) : [id, ...f])), [setFavourites])
  const addRecent = useCallback((item) => setRecent((r) => [item, ...r.filter((x) => x.id !== item.id)].slice(0, 6)), [setRecent])

  const value = useMemo(() => ({
    theme, setTheme, lang, setLang, t, tx, fontScale, setFontScale, highContrast, setHighContrast, reduceMotion, setReduceMotion,
    university, setUniversity, favourites, toggleFavourite, recent, addRecent,
  }), [theme, setTheme, lang, setLang, t, tx, fontScale, setFontScale, highContrast, setHighContrast, reduceMotion, setReduceMotion, university, setUniversity, favourites, toggleFavourite, recent, addRecent])
  return <Ctx.Provider value={value}>{children}</Ctx.Provider>
}

export const usePrefs = () => useContext(Ctx)
