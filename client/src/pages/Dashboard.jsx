import { useEffect, useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import {
  AlertTriangle, ArrowRight, BookOpen, CalendarClock, CalendarDays, Clock, FileBarChart, FileText, GraduationCap,
  Heart, History, QrCode, RefreshCw, Search, ShieldAlert, Upload, UserCheck, Users, Video,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, errMsg } from '@/lib/api'
import { partOfDay, timeUntil, useApi, useCampus } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Skeleton } from '@/components/ui/skeleton'
import { Empty, ErrorBox, Meter, StatCard, StatusBadge } from '@/components/common'
import { JoinClassDialog } from './Classes'
import { AttendanceBars, AttendanceTrend } from '@/components/charts'
import { byClass, csvRows, summarize, trend, useRecords } from '@/lib/attendance'
import { buildReport } from '@/lib/pdf'
import { downloadCsv } from '@/components/common'

const fmtTime = (d) => new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' })

function Welcome({ sub, children }) {
  const { user } = useAuth()
  const { tx, t } = usePrefs()
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <p className="text-sm font-medium text-muted-foreground">{new Date().toLocaleDateString(undefined, { weekday: 'long', day: 'numeric', month: 'long' })}</p>
        <h1 className="text-[28px] font-bold tracking-tight md:text-[34px]">{tx('dash.welcome', { part: partOfDay(), name: user.name?.replace(/^(Dr|Mr|Ms|Mrs)\.?\s+/, '').split(' ')[0] || t('role.' + user.role) })}</h1>
        <p className="mt-1 max-w-[65ch] text-[15px] text-muted-foreground">{sub}</p>
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

function SectionCard({ title, icon: Icon, action, children, className }) {
  return (
    <Card className={cn('h-full gap-0 py-0', className)}>
      <CardHeader className="flex flex-row items-center justify-between gap-2 border-b px-5 py-4">
        <CardTitle className="flex items-center gap-2 text-[17px]">{Icon && <Icon className="size-4 text-primary" />}{title}</CardTitle>
        {action}
      </CardHeader>
      <CardContent className="p-5">{children}</CardContent>
    </Card>
  )
}
const ViewAll = ({ to, label }) => {
  const { t } = usePrefs()
  return <Link to={to} className="inline-flex h-9 items-center gap-1 rounded-md px-2 text-sm font-semibold text-primary hover:bg-primary-soft">{label || t('dash.viewAll')} <ArrowRight className="size-4" /></Link>
}

/* ---------- today's timetable: today only, max 4 rows, next item highlighted ---------- */
function Timetable({ sessions, loading, role }) {
  const { t } = usePrefs()
  const nextId = sessions.find((s) => s.status === 'live')?._id || sessions.find((s) => s.status === 'upcoming' && new Date(s.startsAt) > Date.now() - 15 * 60000)?._id
  if (loading) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-16 w-full" />)}</div>
  if (!sessions.length) return <p className="py-6 text-center text-sm text-muted-foreground">No classes today. Enjoy the free time, or check next week in your classes.</p>
  return (
    <ol className="space-y-2">
      {sessions.slice(0, 4).map((s) => {
        const next = s._id === nextId
        return (
          <li key={s._id} className={cn('flex flex-wrap items-center gap-3 rounded-lg border p-3 transition-colors', next ? 'border-primary/50 bg-primary-soft' : 'bg-card')}>
            <div className="w-16 shrink-0 text-center"><p className="text-[15px] font-bold tabular-nums">{fmtTime(s.startsAt)}</p>{next && <p className="text-[11px] font-semibold uppercase text-primary">Next</p>}</div>
            <div className="min-w-0 flex-1">
              <p className="truncate font-semibold">{s.class?.title}</p>
              <p className="truncate text-sm text-muted-foreground">{s.title}{s.status === 'upcoming' && ` · ${timeUntil(s.startsAt)}`}</p>
            </div>
            <StatusBadge status={s.status} />
            <Button asChild size="sm" variant={s.status === 'live' ? 'default' : 'outline'}>
              <Link to={`/session/${s._id}`}>{s.status === 'live' ? <><Video /> {t('btn.joinClass')}</> : s.status === 'ended' ? 'View log' : role === 'faculty' ? 'Open & start' : t('btn.open')}</Link>
            </Button>
          </li>
        )
      })}
    </ol>
  )
}

/* ---------- attendance charts: 3 bars per class (Present / Late / Absent) + trend with the 75% line ---------- */
function DashCharts({ title }) {
  const rec = useRecords({})
  const rows = rec.rows
  const exportPdf = () => {
    const s = summarize(rows)
    buildReport({
      title: title || 'Attendance summary', prefix: 'SUM', filename: 'attendance-summary',
      subtitle: 'All sessions with QR attendance',
      summary: [['Present', s.present], ['Late', `${s.late} (${s.latePercentage}%)`], ['Absent', s.absent], ['Attendance', s.percentage + '%']],
      charts: { bars: byClass(rows), trend: trend(rows), threshold: 75 },
      columns: ['Class', 'Present', 'Late', 'Absent', 'Attendance %', 'Late %'],
      rows: byClass(rows).map((b) => [b.title, b.present, b.late, b.absent, b.percentage + '%', b.latePct + '%']),
    }).save()
  }
  return (
    <SectionCard title={title} icon={FileBarChart} action={<div className="flex items-center gap-1">
      <Button variant="ghost" size="sm" disabled={!rows.length} onClick={exportPdf}><FileText /> PDF</Button>
      <Button variant="ghost" size="sm" disabled={!rows.length} onClick={() => downloadCsv('attendance-summary.csv', csvRows(rows))}><FileBarChart /> CSV</Button>
      <ViewAll to="/reports" />
    </div>}>
      <ErrorBox error={rec.error} onRetry={rec.reload} />
      {rec.loading ? <div className="grid gap-6 lg:grid-cols-2"><Skeleton className="h-56 w-full" /><Skeleton className="h-56 w-full" /></div> : (
        <div className="grid gap-6 lg:grid-cols-2"><AttendanceBars rows={rows} /><AttendanceTrend rows={rows} threshold={75} /></div>
      )}
    </SectionCard>
  )
}

/* ---------- attendance chart (legacy stacked bar, kept for the student view) ---------- */
function AttendanceChart({ data, loading, single }) {
  const { t } = usePrefs()
  if (loading) return <div className="space-y-4">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
  const rows = (data?.classes || []).filter((c) => c.sessions > 0)
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">Attendance appears here after the first QR session.</p>
  return (
    <div>
      <div className="mb-4 flex flex-wrap gap-4 text-xs font-medium">
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-success" />{t('status.present')}</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-warning" />{t('status.late')}</span>
        <span className="flex items-center gap-1.5"><span className="size-3 rounded-sm bg-danger" />{t('status.absent')}</span>
      </div>
      <ul className="space-y-4">
        {rows.map((c) => {
          const total = c.onTime + c.late + c.absent || 1
          const pct = (n) => (n / total) * 100
          return (
            <li key={c.class._id}>
              <div className="mb-1.5 flex items-baseline justify-between gap-2 text-sm">
                <Link to={`/classes/${c.class._id}?tab=attendance`} className="truncate font-semibold hover:underline">{c.class.title}</Link>
                <span className="shrink-0 text-muted-foreground"><b className="text-foreground">{c.percentage}%</b> attended · {c.sessions} sessions{!single && ` · ${c.students} students`}</span>
              </div>
              <div className="flex h-3 overflow-hidden rounded-full bg-muted" role="img" aria-label={`${c.class.title}: ${c.onTime} present, ${c.late} late, ${c.absent} absent`}>
                <div className="bg-success transition-[width] duration-700" style={{ width: pct(c.onTime) + '%' }} title={`${c.onTime} present`} />
                <div className="bg-warning transition-[width] duration-700" style={{ width: pct(c.late) + '%' }} title={`${c.late} late`} />
                <div className="bg-danger transition-[width] duration-700" style={{ width: pct(c.absent) + '%' }} title={`${c.absent} absent`} />
              </div>
              <p className="mt-1 text-xs text-muted-foreground">{c.onTime} present · {c.late} late · {c.absent} absent</p>
            </li>
          )
        })}
      </ul>
    </div>
  )
}

function LowAttendance({ data, loading, limit = 4 }) {
  if (loading) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-10 w-full" />)}</div>
  const rows = (data?.classes || []).flatMap((c) => c.low.map((l) => ({ ...l, cls: c.class }))).sort((a, b) => a.percentage - b.percentage)
  if (!rows.length) return <p className="py-6 text-center text-sm text-muted-foreground">Every student is above {data?.threshold || 75}%. Nice work.</p>
  return (
    <div>
      <p className="mb-3 flex items-center gap-2 rounded-md bg-danger-soft px-3 py-2 text-sm font-medium text-danger-ink"><AlertTriangle className="size-4" /> {rows.length} {rows.length === 1 ? 'student is' : 'students are'} below {data.threshold}%</p>
      <ul className="space-y-3">
        {rows.slice(0, limit).map((r) => (
          <li key={r.student._id + r.cls._id}>
            <div className="flex justify-between gap-2 text-sm"><span className="truncate font-semibold">{r.student.name}</span><span className="shrink-0 text-xs text-muted-foreground">{r.cls.title}</span></div>
            <Meter value={r.percentage} />
          </li>
        ))}
      </ul>
    </div>
  )
}

function Updated({ onRefresh }) {
  const [at] = useState(() => Date.now())
  const [, tick] = useState(0)
  useEffect(() => { const i = setInterval(() => tick((x) => x + 1), 30000); return () => clearInterval(i) }, [])
  const m = Math.floor((Date.now() - at) / 60000)
  return (
    <button onClick={onRefresh} className="inline-flex h-9 items-center gap-1.5 rounded-md px-2 text-xs text-muted-foreground hover:bg-muted hover:text-foreground">
      <RefreshCw className="size-3.5" /> {m < 1 ? 'Updated just now' : `Last updated ${m} min ago`}
    </button>
  )
}

/* ---------- admin ---------- */
function AdminDashboard() {
  const { t } = usePrefs()
  const navigate = useNavigate()
  const overview = useApi('/admin/overview')
  const analytics = useApi('/analytics/attendance')
  const pending = useApi('/admin/users?status=pending')
  const [q, setQ] = useState('')
  const o = overview.data
  async function approve(id) {
    try { await api.patch(`/admin/users/${id}`, { status: 'active' }); toast.success('Faculty approved and notified on next sign-in'); pending.reload(); overview.reload() } catch (e) { toast.error(errMsg(e)) }
  }
  const refresh = () => { overview.reload(); analytics.reload(); pending.reload() }
  return (
    <div>
      <Welcome sub={t('dash.adminSub')}><Updated onRefresh={refresh} /><Button asChild><Link to="/reports"><FileBarChart /> {t('btn.exportReport')}</Link></Button></Welcome>
      <ErrorBox error={overview.error} onRetry={refresh} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard loading={overview.loading} icon={GraduationCap} label={t('kpi.students')} value={o?.students} hint={o && `${o.enrollments} enrollments`} to="/admin/users" />
        <StatCard loading={overview.loading} icon={Users} label={t('kpi.faculty')} value={o?.faculty} hint={o?.pendingFaculty ? `${o.pendingFaculty} waiting for approval` : 'All approved'} tone={o?.pendingFaculty ? 'warning' : 'primary'} to="/admin/users?status=pending" />
        <StatCard loading={overview.loading} icon={BookOpen} label={t('kpi.classes')} value={o?.classes} hint={o && `${o.sessions} sessions scheduled`} to="/classes" />
        <StatCard loading={overview.loading} icon={UserCheck} label={t('kpi.avgAtt')} value={o?.attendancePercent} suffix="%" hint={o && `${o.attendanceWindows} QR sessions`} tone={o?.attendancePercent < 75 ? 'danger' : 'success'} to="/reports" />
      </div>
      <div className="mt-6"><DashCharts title={t('dash.chart')} /></div>
      <div className="mt-4 grid gap-4">
        <SectionCard title={t('dash.lowAttendance')} icon={AlertTriangle} action={<ViewAll to="/reports?type=low" />}>
          <LowAttendance data={analytics.data} loading={analytics.loading} />
        </SectionCard>
      </div>
      <div className="mt-4">
        <SectionCard title="Needs your attention" icon={ShieldAlert}>
          <div className="grid gap-5 md:grid-cols-3">
            <form onSubmit={(e) => { e.preventDefault(); navigate('/admin/users' + (q ? `?q=${encodeURIComponent(q)}` : '')) }} className="space-y-2">
              <label htmlFor="dash-user-search" className="text-sm font-medium">Find a user</label>
              <div className="flex gap-2"><Input id="dash-user-search" value={q} onChange={(e) => setQ(e.target.value)} placeholder="e.g. Sara Ahmed" /><Button type="submit" size="icon" variant="outline" aria-label="Search users"><Search /></Button></div>
            </form>
            <div className="space-y-2">
              <p className="text-sm font-medium">Faculty waiting for approval</p>
              {pending.loading ? <Skeleton className="h-11 w-full" /> : !pending.data?.length ? <p className="text-sm text-muted-foreground">Nobody is waiting.</p> : pending.data.slice(0, 2).map((u) => (
                <div key={u._id} className="flex items-center justify-between gap-2 rounded-lg border p-2 pl-3">
                  <div className="min-w-0"><p className="truncate text-sm font-semibold">{u.name}</p><p className="truncate text-xs text-muted-foreground">{u.department || u.email}</p></div>
                  <Button size="sm" onClick={() => approve(u._id)}>Approve</Button>
                </div>
              ))}
            </div>
            <div className="space-y-2">
              <p className="text-sm font-medium">Open moderation reports</p>
              <p className="text-[28px] font-bold leading-none" style={{ fontFamily: 'var(--font-heading)' }}>{o?.openReports ?? '-'}</p>
              <ViewAll to="/admin/reports" label="Review reports" />
            </div>
          </div>
        </SectionCard>
      </div>
    </div>
  )
}

/* ---------- faculty ---------- */
function FacultyDashboard() {
  const { t } = usePrefs()
  const navigate = useNavigate()
  const campus = useCampus()
  const analytics = useApi('/analytics/attendance')
  const a = analytics.data?.classes || []
  const withSessions = a.filter((c) => c.percentage != null)
  const avg = withSessions.length ? Math.round(withSessions.reduce((s, c) => s + c.percentage, 0) / withSessions.length) : null
  const lowCount = new Set(a.flatMap((c) => c.low.map((l) => l.student._id))).size
  const target = campus.today.find((s) => s.status === 'live') || campus.today.find((s) => s.status === 'upcoming') || campus.sessions.find((s) => s.status !== 'ended')
  return (
    <div>
      <Welcome sub={t('dash.facultySub')}><Updated onRefresh={() => { campus.reload(); analytics.reload() }} /></Welcome>
      <ErrorBox error={campus.error} onRetry={campus.reload} />
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard loading={campus.loading} icon={BookOpen} label={t('kpi.myClasses')} value={campus.classes.length} to="/classes" />
        <StatCard loading={campus.loading} icon={CalendarClock} label={t('kpi.todaySessions')} value={campus.today.length} hint={campus.today.some((s) => s.status === 'live') ? 'One is live now' : campus.today.find((s) => s.status === 'upcoming') ? timeUntil(campus.today.find((s) => s.status === 'upcoming').startsAt) : 'Nothing left today'} />
        <StatCard loading={analytics.loading} icon={UserCheck} label={t('kpi.avgAtt')} value={avg} suffix="%" tone={avg != null && avg < 75 ? 'danger' : 'success'} to="/reports" />
        <StatCard loading={analytics.loading} icon={AlertTriangle} label={t('kpi.lowStudents')} value={lowCount} tone={lowCount ? 'danger' : 'success'} hint={lowCount ? 'Below 75%, see list' : 'Everyone above 75%'} to="/reports?type=low" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <SectionCard className="lg:col-span-2" title={t('dash.today')} icon={CalendarDays} action={<ViewAll to="/classes" />}>
          <Timetable sessions={campus.today} loading={campus.loading} role="faculty" />
        </SectionCard>
        <div className="clay p-5">
          <p className="mb-1 text-[17px] font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>{t('dash.quick')}</p>
          <p className="mb-4 text-sm text-muted-foreground">{target ? `Next: ${target.class.title}, ${fmtTime(target.startsAt)}` : 'Schedule a session to start attendance.'}</p>
          <div className="space-y-2">
            <Button className="w-full justify-start" disabled={!target} onClick={() => navigate(`/session/${target._id}?panel=attendance`)}><QrCode /> {t('btn.startAttendance')}</Button>
            <Button variant="outline" className="w-full justify-start bg-card" disabled={!campus.classes.length} onClick={() => navigate(`/classes/${campus.classes[0]._id}?tab=resources`)}><Upload /> {t('btn.uploadPdf')}</Button>
            <Button variant="outline" className="w-full justify-start bg-card" onClick={() => navigate('/reports')}><FileBarChart /> {t('btn.exportReport')}</Button>
          </div>
        </div>
      </div>
      <div className="mt-4">
        <DashCharts title={t('dash.chart')} />
      </div>
    </div>
  )
}

/* ---------- student ---------- */
function RecentResources({ classes }) {
  const [items, setItems] = useState(null)
  useEffect(() => {
    let alive = true
    Promise.all(classes.map((c) => api.get(`/classes/${c._id}/resources`).then((r) => r.data.map((x) => ({ ...x, cls: c }))).catch(() => [])))
      .then((l) => { if (alive) setItems(l.flat().sort((a, b) => new Date(b.createdAt) - new Date(a.createdAt)).slice(0, 4)) })
    return () => { alive = false }
  }, [classes])
  if (!items) return <div className="space-y-3">{[0, 1, 2].map((i) => <Skeleton key={i} className="h-12 w-full" />)}</div>
  if (!items.length) return <p className="py-4 text-center text-sm text-muted-foreground">Notes from your teachers will appear here.</p>
  return (
    <ul className="space-y-2">
      {items.map((r) => (
        <li key={r._id}>
          <Link to={`/classes/${r.cls._id}?tab=resources&view=${r._id}`} className="flex items-center gap-3 rounded-lg border p-3 transition-colors hover:border-primary/50 hover:bg-primary-soft">
            <span className="flex size-9 shrink-0 items-center justify-center rounded-md bg-danger-soft text-danger-ink"><FileText className="size-4" /></span>
            <span className="min-w-0 flex-1"><span className="block truncate text-sm font-semibold">{r.title}</span><span className="block truncate text-xs text-muted-foreground">{r.cls.title} · {r.topic || 'General'}</span></span>
          </Link>
        </li>
      ))}
    </ul>
  )
}

function FavouritesTile({ classes }) {
  const { t, favourites, recent } = usePrefs()
  const fav = classes.filter((c) => favourites.includes(c._id))
  return (
    <div className="grid gap-4 sm:grid-cols-2">
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Heart className="size-4 text-danger" /> {t('dash.favourites')}</p>
        {fav.length ? fav.slice(0, 3).map((c) => <Link key={c._id} to={`/classes/${c._id}`} className="block truncate rounded-md px-2 py-1.5 text-sm hover:bg-muted">{c.title}</Link>)
          : <p className="text-sm text-muted-foreground">Tap the heart on a class to pin it here.</p>}
      </div>
      <div>
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><History className="size-4 text-primary" /> {t('dash.recent')}</p>
        {recent.length ? recent.slice(0, 3).map((r) => <Link key={r.id} to={r.to} className="block truncate rounded-md px-2 py-1.5 text-sm hover:bg-muted">{r.title}</Link>)
          : <p className="text-sm text-muted-foreground">Classes you open will show here.</p>}
      </div>
    </div>
  )
}

function StudentDashboard() {
  const { t } = usePrefs()
  const campus = useCampus()
  const analytics = useApi('/analytics/attendance')
  const a = (analytics.data?.classes || []).filter((c) => c.sessions > 0)
  const totals = a.reduce((s, c) => ({ att: s.att + c.onTime + c.late, all: s.all + c.onTime + c.late + c.absent, late: s.late + c.late }), { att: 0, all: 0, late: 0 })
  const myPct = totals.all ? Math.round((totals.att / totals.all) * 100) : null
  const chartData = useMemo(() => analytics.data, [analytics.data])
  return (
    <div>
      <Welcome sub={t('dash.studentSub')}>
        <JoinClassDialog onJoined={campus.reload} />
        <Button asChild variant="outline"><Link to="/attend"><QrCode /> {t('btn.markAttendance')}</Link></Button>
      </Welcome>
      <ErrorBox error={campus.error} onRetry={campus.reload} />
      {myPct != null && myPct < 75 && (
        <div role="alert" className="mb-4 flex items-center gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4 text-sm text-danger-ink">
          <AlertTriangle className="size-5 shrink-0" /><p><b>Your attendance is {myPct}%, below the 75% requirement.</b> Join your next classes on time to bring it up.</p>
        </div>
      )}
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
        <StatCard loading={campus.loading} icon={BookOpen} label={t('kpi.enrolled')} value={campus.classes.length} to="/classes" />
        <StatCard loading={campus.loading} icon={CalendarClock} label={t('kpi.todayClasses')} value={campus.today.length} hint={campus.today.find((s) => s.status === 'live') ? 'A class is live now' : campus.today.find((s) => s.status === 'upcoming') ? timeUntil(campus.today.find((s) => s.status === 'upcoming').startsAt) : 'No more classes today'} />
        <StatCard loading={analytics.loading} icon={UserCheck} label={t('kpi.myAtt')} value={myPct} suffix="%" tone={myPct != null && myPct < 75 ? 'danger' : 'success'} hint={`${totals.att} of ${totals.all} sessions`} />
        <StatCard loading={analytics.loading} icon={Clock} label={t('kpi.late')} value={totals.late} tone={totals.late > 2 ? 'warning' : 'primary'} hint="Joined after 10 minutes" />
      </div>
      <div className="mt-6 grid gap-4 lg:grid-cols-3">
        <SectionCard className="lg:col-span-2" title={t('dash.today')} icon={CalendarDays} action={<ViewAll to="/classes" />}>
          <Timetable sessions={campus.today} loading={campus.loading} role="student" />
        </SectionCard>
        <SectionCard title={t('dash.recentRes')} icon={FileText}>
          {campus.loading ? <Skeleton className="h-40 w-full" /> : <RecentResources classes={campus.classes} />}
        </SectionCard>
      </div>
      <div className="mt-4 grid gap-4 lg:grid-cols-3">
        <SectionCard className="lg:col-span-2" title="My attendance by class" icon={UserCheck}>
          <AttendanceChart data={chartData} loading={analytics.loading} single />
        </SectionCard>
        <SectionCard title={`${t('dash.favourites')} & ${t('dash.recent').toLowerCase()}`} icon={Heart}>
          {campus.loading ? <Skeleton className="h-24 w-full" /> : campus.classes.length ? <FavouritesTile classes={campus.classes} /> : (
            <Empty icon={BookOpen} title="Join your first class" text="Ask your teacher for the class code."><JoinClassDialog onJoined={campus.reload} /></Empty>
          )}
        </SectionCard>
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  if (user.role === 'admin') return <AdminDashboard />
  if (user.role === 'faculty') return <FacultyDashboard />
  return <StudentDashboard />
}
