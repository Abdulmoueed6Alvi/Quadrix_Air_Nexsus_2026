// Reports Hub: five attendance reports sharing one filter bar. Every report is previewed in the PDF viewer,
// then downloaded as PDF (summary + charts + table) or CSV (standard columns, filtered rows only).
import { useEffect, useMemo, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, CalendarCheck, CalendarDays, CalendarRange, Download, Eye, FileSpreadsheet, Loader2, UserRound } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { useCampus } from '@/lib/hooks'
import { usePrefs } from '@/lib/prefs'
import { buildReport } from '@/lib/pdf'
import { byClass, csvRows, hhmm, matches, pct, perStudent, STATUS_LABEL, summarize, trend, useRecords, ymd } from '@/lib/attendance'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { downloadCsv, ErrorBox, PageHeader, StatusBadge } from '@/components/common'
import { AttendanceBars, AttendanceTrend } from '@/components/charts'
import { applyFilters, FilterField, RecordFilterBar, selCls } from '@/components/RecordFilters'
import PdfViewer from '@/components/PdfViewer'

const REPORTS = [
  { key: 'daily', icon: CalendarDays, title: 'Daily', text: 'One day, one class: who was Present, Late or Absent, join time and total minutes.' },
  { key: 'student', icon: UserRound, title: 'Student individual', text: 'One student: attendance % per class, Present / Late / Absent counts and a trend.' },
  { key: 'low', icon: AlertTriangle, title: 'Low attendance', text: 'Students below the threshold, with class and percentage, lowest first.' },
  { key: 'period', icon: CalendarRange, title: 'Monthly / semester', text: 'Summary per class with the average and a week-by-week chart.' },
  { key: 'annual', icon: CalendarCheck, title: 'Annual', text: 'By campus and department: classes, students, average, best and lowest class.' },
]
const EMPTY = { q: '', cls: '', department: '', campus: '', status: '', below: false }
const monthRange = (m) => { const a = new Date(m + '-01T00:00'); const b = new Date(a.getFullYear(), a.getMonth() + 1, 0); return [ymd(a), ymd(b)] }
const avg = (xs) => (xs.length ? Math.round(xs.reduce((t, x) => t + x, 0) / xs.length) : 0)

export default function ReportsHub() {
  const { t } = usePrefs()
  const [params, setParams] = useSearchParams()
  const campus = useCampus()
  const type = REPORTS.some((r) => r.key === params.get('type')) ? params.get('type') : 'daily'
  const setType = (k) => setParams((p) => { p.set('type', k); return p }, { replace: true })
  const now = new Date()

  const [f, setF] = useState(EMPTY)
  const set = (patch) => setF((x) => ({ ...x, ...patch }))
  const [threshold, setThreshold] = useState(75)
  const [date, setDate] = useState(ymd(now))
  const [range, setRange] = useState({ from: ymd(new Date(now.getFullYear(), now.getMonth() - 3, 1)), to: ymd(now) })
  const [period, setPeriod] = useState({ mode: 'month', month: ymd(now).slice(0, 7) })
  const [year, setYear] = useState(String(now.getFullYear()))
  const [student, setStudent] = useState('')
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')

  // the daily report is for one class: pick the first class if none is chosen
  useEffect(() => { if (type === 'daily' && !f.cls && campus.classes[0]) set({ cls: campus.classes[0]._id }) }, [type, f.cls, campus.classes])

  const [from, to] = type === 'daily' ? [date, date]
    : type === 'period' ? (period.mode === 'month' ? monthRange(period.month) : [range.from, range.to])
    : type === 'annual' ? [`${year}-01-01`, `${year}-12-31`]
    : [range.from, range.to]
  const rec = useRecords({ from, to, class: f.cls, department: f.department, campus: f.campus, threshold })

  // students available for the individual report (from all rows in range)
  const students = useMemo(() => {
    const m = new Map()
    for (const r of rec.rows) m.set(String(r.student._id), r.student)
    return [...m.values()].sort((a, b) => (a.name || '').localeCompare(b.name || ''))
  }, [rec.rows])
  useEffect(() => { if (type === 'student' && students.length && !students.some((s) => String(s._id) === student)) setStudent(String(students[0]._id)) }, [type, students, student])

  const rows = useMemo(() => {
    let x = applyFilters(rec.rows, f, matches)
    if (type === 'student') x = x.filter((r) => String(r.student._id) === student)
    if (type === 'low') x = x.filter((r) => r.below)
    return x
  }, [rec.rows, f, type, student])

  const sum = summarize(rows)
  const bars = useMemo(() => byClass(rows), [rows])
  const points = useMemo(() => trend(rows, type === 'period' || type === 'annual' ? 'week' : 'auto'), [rows, type])
  const spec = useMemo(() => buildSpec({ type, rows, sum, bars, points, threshold, from, to, f, campus, student: students.find((s) => String(s._id) === student), year, period }),
    [type, rows, sum, bars, points, threshold, from, to, f, campus, students, student, year, period])

  async function go(kind) {
    if (!rows.length) return toast.info('Nothing to report for these filters', { description: 'Try another date, class or status.' })
    setBusy(kind)
    try {
      const report = buildReport({ ...spec, charts: { bars, trend: points, threshold } })
      if (kind === 'preview') setPreview({ title: spec.title, data: report.data(), save: report.save, csv: () => downloadCsv(report.filename.replace(/\.pdf$/, '.csv'), csvRows(rows)) })
      else if (kind === 'pdf') { report.save(); toast.success('PDF downloaded', { description: `Reference ${report.ref}` }) }
      else { downloadCsv(report.filename.replace(/\.pdf$/, '.csv'), csvRows(rows)); toast.success('CSV downloaded', { description: `${rows.length} filtered rows` }) }
    } catch (e) { toast.error(e.message || 'Could not build the report') }
    setBusy('')
  }

  const r = REPORTS.find((x) => x.key === type)
  const dateControls = {
    daily: <FilterField id="r-date" label="Date"><Input id="r-date" type="date" className="h-10" value={date} max={ymd(now)} onChange={(e) => e.target.value && setDate(e.target.value)} /></FilterField>,
    student: <>
      <FilterField id="r-student" label="Student">
        <select id="r-student" className={selCls} value={student} onChange={(e) => setStudent(e.target.value)} disabled={!students.length}>
          {!students.length && <option value="">No students in range</option>}
          {students.map((s) => <option key={s._id} value={s._id}>{s.name || s.email}{s.studentId ? ` · ${s.studentId}` : ''}</option>)}
        </select>
      </FilterField>
      <RangeFields range={range} setRange={setRange} />
    </>,
    low: <>
      <RangeFields range={range} setRange={setRange} />
      <FilterField id="r-th" label="Threshold (%)"><Input id="r-th" type="number" className="h-10" min={1} max={100} value={threshold} onChange={(e) => setThreshold(Math.min(100, Math.max(1, Number(e.target.value) || 75)))} /></FilterField>
    </>,
    period: <>
      <FilterField id="r-mode" label="Period">
        <div className="grid h-10 grid-cols-2 gap-1 rounded-md border bg-muted p-1" role="radiogroup" aria-label="Period type">
          {[['month', 'Month'], ['semester', 'Semester']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={period.mode === k} onClick={() => setPeriod({ ...period, mode: k })} className={cn('rounded text-sm font-semibold', period.mode === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground')}>{l}</button>)}
        </div>
      </FilterField>
      {period.mode === 'month'
        ? <FilterField id="r-month" label="Month"><Input id="r-month" type="month" className="h-10" value={period.month} onChange={(e) => e.target.value && setPeriod({ ...period, month: e.target.value })} /></FilterField>
        : <RangeFields range={range} setRange={setRange} />}
    </>,
    annual: <FilterField id="r-year" label="Year"><select id="r-year" className={selCls} value={year} onChange={(e) => setYear(e.target.value)}>{[0, 1, 2].map((i) => String(now.getFullYear() - i)).map((y) => <option key={y}>{y}</option>)}</select></FilterField>,
  }[type]

  return (
    <div>
      <PageHeader title={t('page.reports')} subtitle={t('page.reportsSub')} crumbs={[{ label: t('nav.dashboard'), to: '/' }, { label: t('nav.reportsHub') }]} />
      <p className="mb-4 rounded-lg border bg-card p-3 text-sm text-muted-foreground"><b className="text-foreground">How attendance is counted:</b> 0–10 minutes after the session starts = <b className="text-success-ink">Present</b>, after 10 minutes while the code is open = <b className="text-warning-ink">Late</b>, no scan = <b className="text-danger-ink">Absent</b>. Attendance % = (Present + Late) ÷ total.</p>

      {/* report picker */}
      <div className="mb-4 grid gap-2 sm:grid-cols-3 lg:grid-cols-5" role="tablist" aria-label="Report type">
        {REPORTS.map(({ key, icon: Icon, title }) => (
          <button key={key} type="button" role="tab" aria-selected={type === key} onClick={() => setType(key)}
            className={cn('flex items-center gap-2.5 rounded-xl border bg-card p-3 text-left text-sm font-semibold transition-colors hover:border-primary/40', type === key && 'border-primary bg-primary-soft text-primary ring-1 ring-primary')}>
            <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-lg bg-muted', type === key && 'bg-card')}><Icon className="size-4" /></span>{title}
          </button>
        ))}
      </div>

      <section aria-labelledby="r-title" className="space-y-4">
        <div className="flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
          <div><h2 id="r-title" className="text-lg font-semibold">{r.title} report</h2><p className="text-sm text-muted-foreground">{r.text}</p></div>
          <div className="flex flex-wrap gap-2">
            <Button onClick={() => go('preview')} disabled={!!busy || rec.loading}>{busy === 'preview' ? <Loader2 className="animate-spin" /> : <Eye />} Preview PDF</Button>
            <Button variant="outline" onClick={() => go('pdf')} disabled={!!busy || rec.loading}>{busy === 'pdf' ? <Loader2 className="animate-spin" /> : <Download />} {t('btn.downloadPdf')}</Button>
            <Button variant="outline" onClick={() => go('csv')} disabled={!!busy || rec.loading}><FileSpreadsheet /> {t('btn.downloadCsv')}</Button>
          </div>
        </div>

        <RecordFilterBar f={f} set={set} classes={campus.classes} facets={rec.facets} extra={dateControls} threshold={threshold}
          allClasses={type !== 'daily'} show={{ below: type !== 'low' }} count={rows.length} onReset={() => setF({ ...EMPTY, cls: type === 'daily' ? f.cls : '' })} />

        <ErrorBox error={rec.error || campus.error} onRetry={rec.reload} />

        <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
          <Tile label="Present" value={sum.present} sub={`${pct(sum.present, sum.total)}% of records`} tone="success" />
          <Tile label="Late" value={sum.late} sub={`Late ${sum.latePercentage}%`} tone="warning" />
          <Tile label="Absent" value={sum.absent} sub={`${pct(sum.absent, sum.total)}% of records`} tone="danger" />
          <Tile label="Attendance" value={`${sum.percentage}%`} sub={`${sum.total} records · target ${threshold}%`} tone={sum.total && sum.percentage < threshold ? 'danger' : 'primary'} />
        </div>

        <div className={cn('grid gap-6 rounded-xl border bg-card p-4 lg:grid-cols-2', rec.loading && 'opacity-60')}>
          <AttendanceBars data={bars} />
          <AttendanceTrend points={points} threshold={threshold} />
        </div>

        <div className="overflow-hidden rounded-xl border bg-card">
          <div className="flex items-center justify-between border-b px-4 py-3"><h3 className="text-sm font-semibold">Report table</h3><span className="text-xs text-muted-foreground">{spec.rows.length} row{spec.rows.length === 1 ? '' : 's'}{spec.rows.length > 100 ? ' · first 100 shown, all are in the export' : ''}</span></div>
          {rec.loading ? <p className="flex items-center gap-2 p-6 text-sm text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Loading attendance…</p>
            : !spec.rows.length ? <p className="p-8 text-center text-sm text-muted-foreground">No records match these filters. Change the date, class or status.</p> : (
              <div className="max-h-[480px] overflow-auto">
                <table className="w-full min-w-[640px] text-sm">
                  <thead className="sticky top-0 bg-muted/80 backdrop-blur"><tr>{spec.columns.map((c) => <th key={c} className="px-3 py-2 text-left text-xs font-semibold text-muted-foreground">{c}</th>)}</tr></thead>
                  <tbody>{spec.rows.slice(0, 100).map((row, i) => <tr key={i} className="border-t">{row.map((v, j) => <td key={j} className="px-3 py-2">{['Present', 'Late', 'Absent'].includes(v) ? <StatusBadge status={v.toLowerCase()} /> : v}</td>)}</tr>)}</tbody>
                </table>
              </div>
            )}
        </div>
      </section>

      <PdfViewer open={!!preview} onOpenChange={(o) => !o && setPreview(null)} data={preview?.data} title={preview?.title} onDownload={() => preview?.save()}
        extraActions={preview && <Button variant="outline" size="sm" onClick={preview.csv}><FileSpreadsheet /> CSV</Button>} />
    </div>
  )
}

function RangeFields({ range, setRange }) {
  return <>
    <FilterField id="r-from" label="From"><Input id="r-from" type="date" className="h-10" value={range.from} max={range.to} onChange={(e) => e.target.value && setRange({ ...range, from: e.target.value })} /></FilterField>
    <FilterField id="r-to" label="To"><Input id="r-to" type="date" className="h-10" value={range.to} min={range.from} onChange={(e) => e.target.value && setRange({ ...range, to: e.target.value })} /></FilterField>
  </>
}

const TONES = { success: 'text-success-ink', warning: 'text-warning-ink', danger: 'text-danger-ink', primary: 'text-primary' }
function Tile({ label, value, sub, tone }) {
  return (
    <div className="rounded-xl border bg-card p-4">
      <p className="text-xs font-medium text-muted-foreground">{label}</p>
      <p className={cn('mt-1 text-2xl font-bold tabular-nums', TONES[tone])}>{value}</p>
      <p className="text-xs text-muted-foreground">{sub}</p>
    </div>
  )
}

/* ---------- what goes in each PDF ---------- */
function buildSpec({ type, rows, sum, bars, threshold, from, to, f, campus, student, year, period }) {
  const clsName = f.cls ? campus.classes.find((c) => c._id === f.cls)?.title : 'All classes'
  const filters = [['Class', clsName], ['Department', f.department || 'All'], ['Campus', f.campus || 'All'], ...(f.status ? [['Status', STATUS_LABEL[f.status]]] : []), ...(f.q ? [['Search', f.q]] : [])]
  const tiles = [['Present', sum.present], ['Late', `${sum.late} (${sum.latePercentage}%)`], ['Absent', sum.absent], ['Attendance', sum.percentage + '%']]
  const note = '0-10 min after start = Present, later = Late, no scan = Absent. Attendance % = (Present + Late) / total.'

  if (type === 'daily') return {
    title: 'Daily attendance report', prefix: 'DAY', filename: `daily-attendance-${from}`, note,
    subtitle: `${clsName} · ${new Date(from + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' })}`,
    meta: [['Date', from], ...filters, ['Sessions', new Set(rows.map((r) => String(r.session._id))).size]], summary: tiles,
    columns: ['Student Name', 'Student ID', 'Session', 'Status', 'Join Time', 'Leave Time', 'Total Minutes'],
    rows: [...rows].sort((a, b) => (a.student.name || '').localeCompare(b.student.name || '')).map((r) => [r.student.name || r.student.email, r.student.studentId || '-', r.session.title, STATUS_LABEL[r.status], hhmm(r.join) || '-', hhmm(r.leave) || '-', r.minutes ?? 0]),
  }
  if (type === 'student') {
    const per = perStudent(rows)
    return {
      title: 'Student attendance report', prefix: 'STU', filename: `attendance-${student?.studentId || student?.name || 'student'}-${from}-${to}`, note,
      subtitle: `${student?.name || ''}${student?.studentId ? ' · ' + student.studentId : ''} · ${from} to ${to}`,
      meta: [['Student', student?.name], ['Student ID', student?.studentId || '-'], ['Email', student?.email], ['Period', `${from} to ${to}`], ...filters.slice(1)], summary: tiles,
      columns: ['Class', 'Course', 'Present', 'Late', 'Absent', 'Total', 'Attendance %', 'Late %'],
      rows: per.map((p) => [p.class.title, p.class.course || '-', p.present, p.late, p.absent, p.total, pct(p.present + p.late, p.total) + '%', pct(p.late, p.total) + '%']),
    }
  }
  if (type === 'low') {
    const per = perStudent(rows).sort((a, b) => a.percentage - b.percentage)
    return {
      title: 'Low attendance report', prefix: 'LOW', filename: `low-attendance-below-${threshold}-${from}-${to}`, note,
      subtitle: `Students below ${threshold}% · ${from} to ${to}`,
      meta: [['Threshold', threshold + '%'], ['Period', `${from} to ${to}`], ...filters, ['Students listed', new Set(per.map((p) => String(p.student._id))).size]],
      summary: [['Students', new Set(per.map((p) => String(p.student._id))).size], ['Lowest', per[0] ? per[0].percentage + '%' : '-'], ['Late', sum.late], ['Absent', sum.absent]],
      columns: ['Student Name', 'Student ID', 'Class', 'Present', 'Late', 'Absent', 'Attendance %', 'Late %'],
      rows: per.map((p) => [p.student.name || p.student.email, p.student.studentId || '-', p.class.title, p.present, p.late, p.absent, p.percentage + '%', p.latePercentage + '%']),
    }
  }
  if (type === 'period') {
    const label = period.mode === 'month' ? new Date(from + 'T00:00').toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : `${from} to ${to}`
    return {
      title: period.mode === 'month' ? 'Monthly attendance report' : 'Semester attendance report', prefix: period.mode === 'month' ? 'MON' : 'SEM', filename: `attendance-${period.mode}-${from}-${to}`, note,
      subtitle: label, meta: [['Period', label], ...filters, ['Average per class', avg(bars.map((b) => b.percentage)) + '%']], summary: tiles,
      columns: ['Class', 'Course', 'Sessions', 'Students', 'Present', 'Late', 'Absent', 'Attendance %', 'Late %'],
      rows: bars.map((b) => {
        const mine = rows.filter((r) => String(r.class._id) === b.key)
        return [b.title, b.label, new Set(mine.map((r) => String(r.session._id))).size, new Set(mine.map((r) => String(r.student._id))).size, b.present, b.late, b.absent, b.percentage + '%', b.latePct + '%']
      }),
    }
  }
  // annual: by campus and department
  const groups = new Map()
  for (const r of rows) {
    const k = `${r.class.campus || 'No campus'}|${r.class.department || 'No department'}`
    const g = groups.get(k) || []
    g.push(r); groups.set(k, g)
  }
  const lines = [...groups.entries()].sort().map(([k, rs]) => {
    const [cmp, dep] = k.split('|')
    const cls = byClass(rs).sort((a, b) => b.percentage - a.percentage)
    return [cmp, dep, cls.length, new Set(rs.map((r) => String(r.student._id))).size, new Set(rs.map((r) => String(r.session._id))).size, summarize(rs).percentage + '%',
      cls[0] ? `${cls[0].label} (${cls[0].percentage}%)` : '-', cls.length > 1 ? `${cls.at(-1).label} (${cls.at(-1).percentage}%)` : '-']
  })
  return {
    title: `Annual attendance report ${year}`, prefix: 'ANN', filename: `annual-attendance-${year}`, note, landscape: true,
    subtitle: `January to December ${year}`, meta: [['Year', year], ...filters, ['Classes', bars.length]], summary: tiles,
    columns: ['Campus', 'Department', 'Classes', 'Students', 'Sessions', 'Average', 'Best class', 'Lowest class'], rows: lines,
  }
}
