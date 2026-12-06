import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { AlertTriangle, CalendarDays, CalendarRange, Download, Eye, FileSpreadsheet, Loader2, UserRound, CalendarCheck } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, errMsg } from '@/lib/api'
import { useCampus } from '@/lib/hooks'
import { usePrefs } from '@/lib/prefs'
import { buildReport } from '@/lib/pdf'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { downloadCsv, ErrorBox, Loading, PageHeader } from '@/components/common'
import PdfViewer from '@/components/PdfViewer'
import { Field } from './Classes'

const ymd = (d) => { const x = new Date(d); return `${x.getFullYear()}-${String(x.getMonth() + 1).padStart(2, '0')}-${String(x.getDate()).padStart(2, '0')}` }
const sel = 'h-11 w-full rounded-md border border-input bg-card px-3 text-[15px]'
const cap = (s) => s.charAt(0).toUpperCase() + s.slice(1)
const pct = (a, b) => (b ? Math.round((a / b) * 100) : 0)

export default function ReportsHub() {
  const { t } = usePrefs()
  const [params] = useSearchParams()
  const campus = useCampus()
  const cache = useRef(new Map())
  const [preview, setPreview] = useState(null)
  const ended = useMemo(() => campus.sessions.filter((s) => s.status !== 'upcoming'), [campus.sessions])

  // attendance list for a session (cached)
  const attendanceOf = useCallback(async (s) => {
    if (!cache.current.has(s._id)) cache.current.set(s._id, api.get(`/sessions/${s._id}/attendance`).then((r) => r.data))
    return cache.current.get(s._id)
  }, [])
  const records = useCallback(async (sessions) => (await Promise.all(sessions.map(async (s) => (await attendanceOf(s)).map((r) => ({ ...r, session: s }))))).flat(), [attendanceOf])

  async function run(kind, build) {
    try {
      const spec = await build()
      if (!spec) return
      if (!spec.rows.length) return toast.info('Nothing to report for these filters', { description: 'Try another date, class or period.' })
      const report = buildReport(spec)
      if (kind === 'preview') return setPreview({ title: spec.title, data: report.data(), save: report.save })
      if (kind === 'pdf') report.save()
      else downloadCsv(report.filename.replace(/\.pdf$/, '.csv'), [spec.columns, ...spec.rows])
      const details = `${spec.title} · ${spec.subtitle || ''} · ref ${report.ref}`
      toast.success(`${kind === 'pdf' ? 'PDF' : 'CSV'} downloaded`, { description: `Reference ${report.ref}`, action: { label: t('btn.copyDetails'), onClick: () => { navigator.clipboard.writeText(details); toast('Details copied') } } })
    } catch (e) { toast.error(errMsg(e)) }
  }

  return (
    <div>
      <PageHeader title={t('page.reports')} subtitle={t('page.reportsSub')} crumbs={[{ label: t('nav.dashboard'), to: '/' }, { label: t('nav.reportsHub') }]} />
      <p className="mb-5 rounded-lg border bg-card p-3 text-sm text-muted-foreground"><b className="text-foreground">How attendance is counted:</b> {t('rule.late')} Every report gets a reference number.</p>
      <ErrorBox error={campus.error} onRetry={campus.reload} />
      {campus.loading ? <Loading variant="cards" rows={4} /> : (
        <div className="grid gap-4 lg:grid-cols-2">
          <DailyReport campus={campus} ended={ended} records={records} run={run} />
          <StudentReport campus={campus} ended={ended} records={records} run={run} />
          <LowReport campus={campus} run={run} highlight={params.get('type') === 'low'} />
          <PeriodReport campus={campus} ended={ended} records={records} run={run} />
          <AnnualReport campus={campus} ended={ended} records={records} run={run} />
        </div>
      )}
      <PdfViewer open={!!preview} onOpenChange={(o) => !o && setPreview(null)} data={preview?.data} title={preview?.title} onDownload={() => preview?.save()} />
    </div>
  )
}

/* ---------- shared card ---------- */
function ReportCard({ icon: Icon, title, text, tag, children, onRun, highlight, ready = true }) {
  const { t } = usePrefs()
  const [busy, setBusy] = useState('')
  const go = async (kind) => { setBusy(kind); await onRun(kind); setBusy('') }
  const ref = useRef(null)
  useEffect(() => { if (highlight) ref.current?.scrollIntoView({ behavior: 'smooth', block: 'center' }) }, [highlight])
  return (
    <Card ref={ref} className={cn('lift gap-0 py-0', highlight && 'ring-2 ring-primary')}>
      <CardContent className="flex h-full flex-col gap-4 p-5">
        <div className="flex items-start gap-3">
          <span className="flex size-11 shrink-0 items-center justify-center rounded-xl bg-primary-soft text-primary"><Icon className="size-5" /></span>
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-2"><h2 className="text-lg font-semibold">{title}</h2>{tag && <span className="rounded-full bg-muted px-2 py-0.5 text-[11px] font-semibold text-muted-foreground">{tag}</span>}</div>
            <p className="text-sm text-muted-foreground">{text}</p>
          </div>
        </div>
        <div className="grid gap-3 sm:grid-cols-2">{children}</div>
        <div className="mt-auto flex flex-wrap gap-2 border-t pt-4">
          <Button onClick={() => go('pdf')} disabled={!!busy || !ready}>{busy === 'pdf' ? <Loader2 className="animate-spin" /> : <Download />} {t('btn.downloadPdf')}</Button>
          <Button variant="outline" onClick={() => go('preview')} disabled={!!busy || !ready}>{busy === 'preview' ? <Loader2 className="animate-spin" /> : <Eye />} {t('btn.preview')}</Button>
          <Button variant="ghost" onClick={() => go('csv')} disabled={!!busy || !ready}>{busy === 'csv' ? <Loader2 className="animate-spin" /> : <FileSpreadsheet />} {t('btn.downloadCsv')}</Button>
        </div>
      </CardContent>
    </Card>
  )
}
const ClassSelect = ({ id, campus, value, onChange, all = true }) => (
  <Field id={id} label="Class">
    <select id={id} className={sel} value={value} onChange={(e) => onChange(e.target.value)}>
      {all && <option value="">All classes</option>}
      {campus.classes.map((c) => <option key={c._id} value={c._id}>{c.title}{c.section ? ` (${c.section})` : ''}</option>)}
    </select>
  </Field>
)

/* ---------- 1. daily ---------- */
function DailyReport({ campus, ended, records, run }) {
  const latest = ended.length ? ymd(ended[ended.length - 1].startsAt) : ymd(new Date())
  const [date, setDate] = useState(latest)
  const [cls, setCls] = useState('')
  const days = useMemo(() => [...new Set(ended.map((s) => ymd(s.startsAt)))].reverse(), [ended])
  return (
    <ReportCard icon={CalendarDays} title="Daily attendance" tag="Per session" text="Every student's status for the sessions held on one day." onRun={(kind) => run(kind, async () => {
      const sessions = ended.filter((s) => ymd(s.startsAt) === date && (!cls || s.class._id === cls))
      const rows = await records(sessions)
      const n = (st) => rows.filter((r) => r.status === st).length
      return {
        title: 'Daily attendance report', prefix: 'DAY', filename: `daily-attendance-${date}`,
        subtitle: new Date(date + 'T00:00').toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long', year: 'numeric' }),
        meta: [['Date', date], ['Class', cls ? campus.classes.find((c) => c._id === cls)?.title : 'All classes'], ['Sessions', sessions.length]],
        summary: [['Present', n('present')], ['Late', n('late')], ['Absent', n('absent')], ['Attendance', pct(n('present') + n('late'), rows.length) + '%']],
        columns: ['Class', 'Session', 'Student', 'Email', 'Status', 'Marked at', 'Method'],
        rows: rows.map((r) => [r.session.class.title, r.session.title, r.student.name, r.student.email, cap(r.status), r.at ? new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-', r.method || '-']),
      }
    })}>
      <Field id="d-date" label="Date" hint={days.length ? `Sessions held on ${days.slice(0, 3).join(', ')}${days.length > 3 ? '…' : ''}` : 'No sessions held yet.'}>
        <Input id="d-date" type="date" value={date} onChange={(e) => setDate(e.target.value)} max={ymd(new Date())} />
      </Field>
      <ClassSelect id="d-class" campus={campus} value={cls} onChange={setCls} />
    </ReportCard>
  )
}

/* ---------- 2. student individual ---------- */
function StudentReport({ campus, ended, records, run }) {
  const [cls, setCls] = useState(campus.classes[0]?._id || '')
  const [roster, setRoster] = useState([])
  const [student, setStudent] = useState('')
  // classes arrive after the first render: pick the first one once they load
  useEffect(() => { if (!cls && campus.classes[0]) setCls(campus.classes[0]._id) }, [campus.classes, cls])
  useEffect(() => {
    if (!cls) return
    api.get(`/classes/${cls}/roster`).then((r) => {
      const list = r.data.filter((e) => e.status === 'enrolled' && e.student).map((e) => e.student)
      setRoster(list); setStudent(list[0]?._id || '')
    }).catch(() => setRoster([]))
  }, [cls])
  return (
    <ReportCard icon={UserRound} title="Student individual" tag="One student" text="Session-by-session record for one student in one class." ready={!!student} onRun={(kind) => run(kind, async () => {
      const c = campus.classes.find((x) => x._id === cls)
      const st = roster.find((x) => x._id === student)
      const rows = (await records(ended.filter((s) => s.class._id === cls))).filter((r) => r.student._id === student)
      const n = (s) => rows.filter((r) => r.status === s).length
      return {
        title: 'Student attendance record', prefix: 'STU', filename: `attendance-${st?.name}-${c?.course || c?.title}`,
        subtitle: `${st?.name} · ${c?.title}`,
        meta: [['Student', st?.name], ['Email', st?.email], ['Class', c?.title]],
        summary: [['Attendance', pct(n('present') + n('late'), rows.length) + '%'], ['Present', n('present')], ['Late', n('late')], ['Absent', n('absent')]],
        columns: ['Date', 'Session', 'Status', 'Marked at', 'Method'],
        rows: rows.map((r) => [new Date(r.session.startsAt).toLocaleDateString(), r.session.title, cap(r.status), r.at ? new Date(r.at).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-', r.method || '-']),
      }
    })}>
      <ClassSelect id="s-class" campus={campus} value={cls} onChange={setCls} all={false} />
      <Field id="s-student" label="Student">
        <select id="s-student" className={sel} value={student} onChange={(e) => setStudent(e.target.value)} disabled={!roster.length}>
          {!roster.length && <option>No students in this class</option>}
          {roster.map((s) => <option key={s._id} value={s._id}>{s.name}</option>)}
        </select>
      </Field>
    </ReportCard>
  )
}

/* ---------- 3. low attendance ---------- */
function LowReport({ campus, run, highlight }) {
  const [cls, setCls] = useState('')
  const [threshold, setThreshold] = useState(75)
  return (
    <ReportCard icon={AlertTriangle} title="Low attendance" tag={`Below ${threshold}%`} highlight={highlight} text="Students under the attendance requirement, lowest first, so you can follow up early." onRun={(kind) => run(kind, async () => {
      const { data } = await api.get(`/analytics/attendance?threshold=${threshold}`)
      const rows = data.classes.filter((c) => !cls || c.class._id === cls).flatMap((c) => c.low.map((l) => ({ ...l, cls: c.class }))).sort((a, b) => a.percentage - b.percentage)
      return {
        title: 'Low attendance report', prefix: 'LOW', filename: `low-attendance-below-${threshold}`,
        subtitle: `Students below ${threshold}% attendance`,
        meta: [['Threshold', threshold + '%'], ['Class', cls ? campus.classes.find((c) => c._id === cls)?.title : 'All classes'], ['Students listed', rows.length]],
        summary: [['Students', rows.length], ['Lowest', rows[0] ? rows[0].percentage + '%' : '-']],
        columns: ['Student', 'Email', 'Class', 'Attendance', 'Late', 'Absent'],
        rows: rows.map((r) => [r.student.name, r.student.email, r.cls.title, r.percentage + '%', r.late, r.absent]),
      }
    })}>
      <ClassSelect id="l-class" campus={campus} value={cls} onChange={setCls} />
      <Field id="l-th" label="Threshold (%)"><Input id="l-th" type="number" min={1} max={100} value={threshold} onChange={(e) => setThreshold(Math.min(100, Math.max(1, Number(e.target.value) || 75)))} /></Field>
    </ReportCard>
  )
}

/* ---------- 4. monthly / semester ---------- */
function PeriodReport({ campus, ended, records, run }) {
  const now = new Date()
  const [mode, setMode] = useState('month')
  const [month, setMonth] = useState(`${now.getFullYear()}-${String(now.getMonth() + 1).padStart(2, '0')}`)
  const [from, setFrom] = useState(ymd(new Date(now.getFullYear(), now.getMonth() - 3, 1)))
  const [to, setTo] = useState(ymd(now))
  const [cls, setCls] = useState('')
  return (
    <ReportCard icon={CalendarRange} title="Monthly or semester" tag="Per student" text="Attendance per student across a month or a whole semester." onRun={(kind) => run(kind, async () => {
      const [a, b] = mode === 'month' ? [new Date(month + '-01T00:00'), new Date(new Date(month + '-01T00:00').setMonth(new Date(month + '-01T00:00').getMonth() + 1))] : [new Date(from + 'T00:00'), new Date(to + 'T23:59:59')]
      if (b <= a) { toast.error('The end date must be after the start date.'); return null }
      const sessions = ended.filter((s) => new Date(s.startsAt) >= a && new Date(s.startsAt) < b && (!cls || s.class._id === cls))
      const recs = await records(sessions)
      const by = new Map()
      for (const r of recs) {
        const k = r.student._id + r.session.class._id
        const e = by.get(k) || { name: r.student.name, email: r.student.email, cls: r.session.class.title, present: 0, late: 0, absent: 0 }
        e[r.status]++; by.set(k, e)
      }
      const rows = [...by.values()].sort((x, y) => x.cls.localeCompare(y.cls) || x.name.localeCompare(y.name))
      const label = mode === 'month' ? a.toLocaleDateString(undefined, { month: 'long', year: 'numeric' }) : `${from} to ${to}`
      const tot = rows.reduce((s, r) => ({ p: s.p + r.present + r.late, all: s.all + r.present + r.late + r.absent }), { p: 0, all: 0 })
      return {
        title: mode === 'month' ? 'Monthly attendance report' : 'Semester attendance report', prefix: mode === 'month' ? 'MON' : 'SEM', filename: `attendance-${label}`,
        subtitle: label,
        meta: [['Period', label], ['Class', cls ? campus.classes.find((c) => c._id === cls)?.title : 'All classes'], ['Sessions', sessions.length]],
        summary: [['Sessions', sessions.length], ['Students', new Set(rows.map((r) => r.email)).size], ['Average', pct(tot.p, tot.all) + '%']],
        columns: ['Class', 'Student', 'Email', 'Present', 'Late', 'Absent', 'Attendance'],
        rows: rows.map((r) => [r.cls, r.name, r.email, r.present, r.late, r.absent, pct(r.present + r.late, r.present + r.late + r.absent) + '%']),
      }
    })}>
      <Field id="p-mode" label="Period">
        <div className="grid h-11 grid-cols-2 gap-1 rounded-md border bg-muted p-1" role="radiogroup" aria-label="Period type">
          {[['month', 'Month'], ['semester', 'Semester']].map(([k, l]) => <button key={k} type="button" role="radio" aria-checked={mode === k} onClick={() => setMode(k)} className={cn('rounded text-sm font-semibold', mode === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground')}>{l}</button>)}
        </div>
      </Field>
      <ClassSelect id="p-class" campus={campus} value={cls} onChange={setCls} />
      {mode === 'month'
        ? <Field id="p-month" label="Month"><Input id="p-month" type="month" value={month} onChange={(e) => setMonth(e.target.value)} /></Field>
        : <><Field id="p-from" label="From"><Input id="p-from" type="date" value={from} onChange={(e) => setFrom(e.target.value)} /></Field><Field id="p-to" label="To"><Input id="p-to" type="date" value={to} onChange={(e) => setTo(e.target.value)} /></Field></>}
    </ReportCard>
  )
}

/* ---------- 5. annual ---------- */
function AnnualReport({ campus, ended, records, run }) {
  const years = [...new Set([new Date().getFullYear(), ...ended.map((s) => new Date(s.startsAt).getFullYear())])].sort((a, b) => b - a)
  const [year, setYear] = useState(years[0])
  return (
    <ReportCard icon={CalendarCheck} title="Annual summary" tag="Per class" text="One line per class for the whole year: sessions held, students and attendance split." onRun={(kind) => run(kind, async () => {
      const sessions = ended.filter((s) => new Date(s.startsAt).getFullYear() === Number(year))
      const recs = await records(sessions)
      const rows = campus.classes.map((c) => {
        const mine = recs.filter((r) => r.session.class._id === c._id)
        const n = (st) => mine.filter((r) => r.status === st).length
        return [c.title, c.course || '-', sessions.filter((s) => s.class._id === c._id).length, new Set(mine.map((r) => r.student._id)).size, n('present'), n('late'), n('absent'), pct(n('present') + n('late'), mine.length) + '%']
      }).filter((r) => r[2] > 0)
      const n = (st) => recs.filter((r) => r.status === st).length
      return {
        title: `Annual attendance summary ${year}`, prefix: 'ANN', filename: `annual-attendance-${year}`, subtitle: `January to December ${year}`,
        meta: [['Year', year], ['Classes', rows.length], ['Sessions', sessions.length]],
        summary: [['Present', n('present')], ['Late', n('late')], ['Absent', n('absent')], ['Attendance', pct(n('present') + n('late'), recs.length) + '%']],
        columns: ['Class', 'Course', 'Sessions', 'Students', 'Present', 'Late', 'Absent', 'Attendance'],
        rows,
      }
    })}>
      <Field id="a-year" label="Year"><select id="a-year" className={sel} value={year} onChange={(e) => setYear(e.target.value)}>{years.map((y) => <option key={y}>{y}</option>)}</select></Field>
    </ReportCard>
  )
}
