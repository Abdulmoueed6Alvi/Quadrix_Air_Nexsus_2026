import { useCallback, useEffect, useRef, useState } from 'react'
import { api, errMsg } from './api'

const MIN_SKELETON_MS = 600 // skeletons stay up long enough to read as intentional, not as a flash
const wait = (ms) => new Promise((r) => setTimeout(r, ms))

// small data-loading hook: const { data, loading, error, reload } = useApi('/classes')
export function useApi(path, { skip = false } = {}) {
  const [data, setData] = useState(null)
  const [loading, setLoading] = useState(!skip)
  const [error, setError] = useState(null)
  const first = useRef(true)
  const reload = useCallback(async () => {
    if (!path) return
    setLoading(true)
    const started = Date.now()
    try {
      const r = await api.get(path)
      if (first.current) await wait(MIN_SKELETON_MS - (Date.now() - started))
      setData(r.data)
      setError(null)
    } catch (e) {
      setError(errMsg(e))
    } finally {
      first.current = false
      setLoading(false)
    }
  }, [path])
  useEffect(() => { if (!skip) reload() }, [reload, skip])
  return { data, setData, loading, error, reload }
}

const sameDay = (a, b) => a.getFullYear() === b.getFullYear() && a.getMonth() === b.getMonth() && a.getDate() === b.getDate()
export const isToday = (d) => sameDay(new Date(d), new Date())

// classes + every session of those classes (for timetables, dashboards and reports)
export function useCampus() {
  const [state, setState] = useState({ loading: true, error: null, classes: [], sessions: [] })
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }))
    const started = Date.now()
    try {
      const { data: classes } = await api.get('/classes')
      const lists = await Promise.all(classes.map((c) => api.get(`/classes/${c._id}/sessions`).then((r) => r.data.map((s) => ({ ...s, class: c }))).catch(() => [])))
      await wait(MIN_SKELETON_MS - (Date.now() - started))
      setState({ loading: false, error: null, classes, sessions: lists.flat().sort((a, b) => new Date(a.startsAt) - new Date(b.startsAt)) })
    } catch (e) {
      setState({ loading: false, error: errMsg(e), classes: [], sessions: [] })
    }
  }, [])
  useEffect(() => { load() }, [load])
  const today = state.sessions.filter((s) => isToday(s.startsAt) || s.status === 'live')
  return { ...state, today, reload: load }
}

export const partOfDay = () => { const h = new Date().getHours(); return h < 12 ? 'morning' : h < 17 ? 'afternoon' : 'evening' }

export function timeUntil(date) {
  const ms = new Date(date) - Date.now()
  const m = Math.round(Math.abs(ms) / 60000)
  const txt = m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60 ? (m % 60) + ' min' : ''}`.trim()
  return ms >= 0 ? `starts in ${txt}` : `started ${txt} ago`
}
