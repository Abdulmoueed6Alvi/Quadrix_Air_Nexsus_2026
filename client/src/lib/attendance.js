// Attendance records (one row per student per session) and the maths every chart, report and CSV shares.
import { useCallback, useEffect, useState } from 'react'
import { api, errMsg } from '@/lib/api'

export const STATUSES = ['present', 'late', 'absent']
export const STATUS_LABEL = { present: 'Present', late: 'Late', absent: 'Absent' }
export const ymd = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
export const hhmm = (d) => (d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '')
export const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

// GET /analytics/records with filters; refetches when a filter changes
export function useRecords(filters = {}, { skip = false } = {}) {
  const query = new URLSearchParams(Object.entries(filters).filter(([, v]) => v !== '' && v != null)).toString()
  const [state, setState] = useState({ data: null, loading: !skip, error: null })
  const load = useCallback(async () => {
    setState((s) => ({ ...s, loading: true }))
    try { const { data } = await api.get('/analytics/records' + (query ? '?' + query : '')); setState({ data, loading: false, error: null }) }
    catch (e) { setState({ data: null, loading: false, error: errMsg(e) }) }
  }, [query])
  useEffect(() => { if (!skip) load() }, [load, skip])
  return { ...state, rows: state.data?.rows || [], facets: state.data?.facets || { departments: [], campuses: [] }, reload: load }
}

// client-side search used by lists (name, student ID, email, class title, course code)
export const matches = (row, q) => !q || [row.student?.name, row.student?.studentId, row.student?.email, row.class?.title, row.class?.course]
  .some((v) => String(v || '').toLowerCase().includes(q.toLowerCase()))

export function summarize(rows) {
  const n = (s) => rows.filter((r) => r.status === s).length
  const present = n('present'), late = n('late'), absent = n('absent'), total = rows.length
  return { present, late, absent, total, percentage: pct(present + late, total), latePercentage: pct(late, total) }
}

// per class, for the 3-bar chart (values are % of student-sessions so classes of different size compare fairly)
export function byClass(rows) {
  const m = new Map()
  for (const r of rows) {
    const k = String(r.class._id)
    const e = m.get(k) || { key: k, label: r.class.course || r.class.title, title: r.class.title, present: 0, late: 0, absent: 0, total: 0 }
    e[r.status] += 1; e.total += 1
    m.set(k, e)
  }
  return [...m.values()].map((e) => ({ ...e, presentPct: pct(e.present, e.total), latePct: pct(e.late, e.total), absentPct: pct(e.absent, e.total), percentage: pct(e.present + e.late, e.total) }))
    .sort((a, b) => a.label.localeCompare(b.label))
}

const weekStart = (d) => { const x = new Date(d); x.setHours(0, 0, 0, 0); x.setDate(x.getDate() - ((x.getDay() + 6) % 7)); return x }
// attendance % over time; groups by week when there are many dates
export function trend(rows, by = 'auto') {
  const dates = new Set(rows.map((r) => ymd(r.session.startsAt)))
  const mode = by === 'auto' ? (dates.size > 12 ? 'week' : 'date') : by
  const m = new Map()
  for (const r of rows) {
    const d = mode === 'week' ? weekStart(r.session.startsAt) : new Date(ymd(r.session.startsAt) + 'T00:00')
    const k = ymd(d)
    const e = m.get(k) || { key: k, date: d, attended: 0, late: 0, total: 0 }
    if (r.status !== 'absent') e.attended += 1
    if (r.status === 'late') e.late += 1
    e.total += 1
    m.set(k, e)
  }
  return [...m.values()].sort((a, b) => a.date - b.date).map((e) => ({
    ...e, mode,
    label: mode === 'week' ? 'Wk of ' + e.date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }) : e.date.toLocaleDateString(undefined, { day: 'numeric', month: 'short' }),
    percentage: pct(e.attended, e.total), latePercentage: pct(e.late, e.total),
  }))
}

// one line per student per class
export function perStudent(rows) {
  const m = new Map()
  for (const r of rows) {
    const k = `${r.student._id}:${r.class._id}`
    const e = m.get(k) || { key: k, student: r.student, class: r.class, present: 0, late: 0, absent: 0, total: 0, percentage: r.percentage, latePercentage: r.latePercentage }
    e[r.status] += 1; e.total += 1
    m.set(k, e)
  }
  return [...m.values()]
}

// the CSV every attendance export uses (only the rows passed in, i.e. after search and filters)
export const CSV_COLUMNS = ['Student Name', 'Student ID', 'Class', 'Date', 'Status', 'Join Time', 'Leave Time', 'Total Minutes', 'Attendance %']
export const csvRows = (rows) => [CSV_COLUMNS, ...rows.map((r) => [
  r.student.name || r.student.email, r.student.studentId || '', r.class.course ? `${r.class.title} (${r.class.course})` : r.class.title,
  ymd(r.session.startsAt), STATUS_LABEL[r.status], hhmm(r.join), hhmm(r.leave), r.minutes ?? 0, r.percentage != null ? `${r.percentage}%` : '',
])]
