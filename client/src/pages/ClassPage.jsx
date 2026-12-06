import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  BookOpen, CalendarClock, CalendarPlus, ClipboardList, Copy, Download, Eye, FileBarChart, FileSpreadsheet, FileText, Loader2, MessagesSquare, QrCode,
  Search, Sparkles, Trash2, Upload, UserMinus, UserPlus, Users, Video, X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, downloadFile, errMsg, fmtDate, uploadFile } from '@/lib/api'
import { buildReport } from '@/lib/pdf'
import { byClass, csvRows, hhmm, matches, pct, perStudent, STATUS_LABEL, summarize, trend, useRecords, ymd } from '@/lib/attendance'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Textarea } from '@/components/ui/textarea'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { downloadCsv, Empty, ErrorBox, Loading, Meter, NoResults, StatusBadge, UserAvatar } from '@/components/common'
import { AttendanceBars, AttendanceTrend } from '@/components/charts'
import { applyFilters, FilterField, SearchBox, selCls } from '@/components/RecordFilters'
import ReportDialog from '@/components/ReportDialog'
import PdfViewer from '@/components/PdfViewer'
import { Field } from './Classes'

const nextHour = () => { const d = new Date(Date.now() + 3600000); d.setMinutes(0, 0, 0); return new Date(d - d.getTimezoneOffset() * 60000).toISOString().slice(0, 16) }

/* ---------- sessions ---------- */
function Sessions({ cls, isOwner }) {
  const { t } = usePrefs()
  const { data, loading, error, reload } = useApi(`/classes/${cls._id}/sessions`)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState(nextHour)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  async function create(e) {
    e.preventDefault()
    const errs = { title: title.trim().length < 2 ? 'Give the session a title, like "Lecture 6: Joins".' : '', when: !when ? 'Choose a date and time.' : '' }
    setErrors(errs); if (errs.title || errs.when) return
    setBusy(true)
    try {
      await api.post(`/classes/${cls._id}/sessions`, { title, startsAt: new Date(when).toISOString() })
      toast.success('Session scheduled. Students were notified.')
      setOpen(false); setTitle(''); setWhen(nextHour()); reload()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  // live first, then upcoming (soonest first), then ended (newest first)
  const sorted = useMemo(() => (data || []).slice().sort((a, b) => {
    const rank = { live: 0, upcoming: 1, ended: 2 }
    return rank[a.status] - rank[b.status] || (a.status === 'upcoming' ? new Date(a.startsAt) - new Date(b.startsAt) : new Date(b.startsAt) - new Date(a.startsAt))
  }), [data])
  return (
    <div className="space-y-4">
      {isOwner && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><CalendarPlus /> Schedule session</Button></DialogTrigger>
          <DialogContent className="glass">
            <DialogHeader><DialogTitle>Schedule a live session</DialogTitle><DialogDescription>Enrolled students get a notification right away.</DialogDescription></DialogHeader>
            <form onSubmit={create} className="space-y-4" noValidate>
              <Field id="st" label="Session title" required error={errors.title}><Input id="st" value={title} onChange={(e) => setTitle(e.target.value)} onBlur={() => title && setErrors({ ...errors, title: '' })} placeholder="Lecture 6: Joins" aria-invalid={!!errors.title} /></Field>
              <Field id="sw" label="Date and time" required error={errors.when} hint="Pre-filled with the next full hour."><Input id="sw" type="datetime-local" value={when} onChange={(e) => setWhen(e.target.value)} aria-invalid={!!errors.when} /></Field>
              <DialogFooter><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <CalendarPlus />} Schedule session</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !sorted.length ? <Empty icon={Video} title="No sessions yet" text={isOwner ? 'Schedule your first live session. Students are notified automatically.' : 'Your teacher has not scheduled a session yet.'} /> : (
        <div className="space-y-2">
          {sorted.map((s) => (
            <Card key={s._id} className={cn('py-0', s.status === 'live' && 'border-danger/40')}>
              <CardContent className="flex flex-wrap items-center gap-3 p-4">
                <div className="w-14 shrink-0 rounded-lg bg-muted py-1.5 text-center leading-tight"><p className="text-[11px] font-semibold uppercase text-muted-foreground">{new Date(s.startsAt).toLocaleDateString(undefined, { month: 'short' })}</p><p className="text-lg font-bold">{new Date(s.startsAt).getDate()}</p></div>
                <div className="min-w-0 flex-1"><p className="truncate font-semibold">{s.title}</p><p className="text-sm text-muted-foreground">{fmtDate(s.startsAt)}</p></div>
                <StatusBadge status={s.status} />
                <Button asChild size="sm" variant={s.status === 'live' ? 'default' : 'outline'}>
                  <Link to={`/session/${s._id}`}>{s.status === 'live' ? <><Video /> {t('btn.joinClass')}</> : s.status === 'ended' ? 'View attendance and log' : isOwner ? 'Open and start' : t('btn.open')}</Link>
                </Button>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- resources with in-portal viewer ---------- */
function Resources({ cls, isOwner }) {
  const [params, setParams] = useSearchParams()
  const { data, loading, error, reload } = useApi(`/classes/${cls._id}/resources`)
  const [title, setTitle] = useState('')
  const [topic, setTopic] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const [q, setQ] = useState('')
  const [fileErr, setFileErr] = useState('')
  const viewing = (data || []).find((r) => r._id === params.get('view'))
  const view = (id) => { const p = new URLSearchParams(params); if (id) p.set('view', id); else p.delete('view'); setParams(p, { replace: true }) }

  async function upload(e) {
    e.preventDefault()
    if (!file) return setFileErr('Choose a PDF, slide or image to publish.')
    setBusy(true)
    try {
      const url = await uploadFile(file)
      await api.post(`/classes/${cls._id}/resources`, { title: title.trim() || file.name.replace(/\.[^.]+$/, ''), topic: topic.trim() || undefined, url, kind: file.type.includes('pdf') ? 'pdf' : 'file' })
      toast.success('Resource published. Students were notified.')
      setTitle(''); setTopic(''); setFile(null); e.target.reset(); reload()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  async function remove(r) {
    try {
      await api.delete(`/classes/${cls._id}/resources/${r._id}`); reload()
      toast.success(`"${r.title}" deleted`)
    } catch (err) { toast.error(errMsg(err)) }
  }
  const save = (r) => downloadFile(r.url, /\.\w{2,4}$/.test(r.title) ? r.title : r.title + (r.kind === 'pdf' ? '.pdf' : ''))
  const rows = (data || []).filter((r) => !q || `${r.title} ${r.topic || ''}`.toLowerCase().includes(q.toLowerCase()))
  const groups = rows.reduce((m, r) => ((m[r.topic || 'General'] ||= []).push(r), m), {})
  return (
    <div className="space-y-4">
      {isOwner && (
        <Card className="gap-0 py-0">
          <CardHeader className="px-5 pt-5"><CardTitle className="text-base">Publish a resource</CardTitle><CardDescription>PDF, slides or images up to 10 MB. Students can read it inside the portal.</CardDescription></CardHeader>
          <CardContent className="p-5">
            <form onSubmit={upload} className="grid gap-3 md:grid-cols-[1fr_1fr_1fr_auto] md:items-end" noValidate>
              <Field id="rt" label="Title" optional><Input id="rt" placeholder="Week 3 notes: Stacks" value={title} onChange={(e) => setTitle(e.target.value)} /></Field>
              <Field id="rtp" label="Topic or week" optional><Input id="rtp" placeholder="Week 3" value={topic} onChange={(e) => setTopic(e.target.value)} /></Field>
              <Field id="rf" label="File" required error={fileErr}><Input id="rf" type="file" accept=".pdf,image/*,.ppt,.pptx,.doc,.docx" onChange={(e) => { setFile(e.target.files[0]); setFileErr('') }} aria-invalid={!!fileErr} /></Field>
              <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Upload />} Publish</Button>
            </form>
          </CardContent>
        </Card>
      )}
      <ErrorBox error={error} onRetry={reload} />
      {!loading && data?.length > 0 && (
        <div className="relative max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search notes by title or week" className="pl-9" aria-label="Search resources" />
        </div>
      )}
      {loading ? <Loading variant="cards" /> : !data?.length ? <Empty icon={FileText} title="No resources yet" text={isOwner ? 'Publish slides and notes for your students.' : 'Notes shared by your teacher will appear here.'} /> : !rows.length ? <NoResults query={q} onClear={() => setQ('')} /> : (
        Object.entries(groups).map(([topicName, list]) => (
          <section key={topicName}>
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{topicName} · {list.length} file{list.length > 1 ? 's' : ''}</h3>
            <div className="grid gap-3 md:grid-cols-2">
              {list.map((r) => (
                <Card key={r._id} className="lift group gap-0 py-0">
                  <CardContent className="flex items-center gap-3 p-3">
                    <button onClick={() => (r.kind === 'pdf' || /\.pdf/i.test(r.url) ? view(r._id) : window.open(r.url, '_blank', 'noopener'))} className="flex min-w-0 flex-1 items-center gap-3 rounded-md text-left focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
                      <span className="flex size-11 shrink-0 items-center justify-center rounded-lg bg-danger-soft text-danger-ink transition-transform group-hover:scale-105"><FileText className="size-5" /></span>
                      <span className="min-w-0"><span className="block truncate font-semibold">{r.title}</span><span className="block text-xs text-muted-foreground">{(r.kind || 'file').toUpperCase()} · added {new Date(r.createdAt).toLocaleDateString()}</span></span>
                    </button>
                    <Button variant="ghost" size="icon" aria-label={`Read ${r.title}`} onClick={() => view(r._id)} className="hidden sm:inline-flex"><Eye /></Button>
                    <Button variant="ghost" size="icon" aria-label={`Download ${r.title}`} onClick={() => save(r)}><Download /></Button>
                    {isOwner && <DeleteButton label={`Delete "${r.title}"?`} text="Students will no longer see this file." onConfirm={() => remove(r)} />}
                  </CardContent>
                </Card>
              ))}
            </div>
          </section>
        ))
      )}
      <PdfViewer open={!!viewing} onOpenChange={(o) => !o && view(null)} url={viewing?.url} title={viewing?.title} filename={viewing?.title} onDownload={() => viewing && save(viewing)} />
    </div>
  )
}

function DeleteButton({ label, text, onConfirm, children }) {
  const [open, setOpen] = useState(false)
  const [busy, setBusy] = useState(false)
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{children || <Button variant="ghost" size="icon" aria-label="Delete" className="text-danger-ink hover:bg-danger-soft"><Trash2 /></Button>}</DialogTrigger>
      <DialogContent className="glass">
        <DialogHeader><DialogTitle>{label}</DialogTitle><DialogDescription>{text}</DialogDescription></DialogHeader>
        <DialogFooter><Button variant="outline" onClick={() => setOpen(false)}>Keep it</Button><Button variant="destructive" disabled={busy} onClick={async () => { setBusy(true); await onConfirm(); setBusy(false); setOpen(false) }}>{busy ? <Loader2 className="animate-spin" /> : <Trash2 />} Delete</Button></DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- attendance ---------- */
const TONE_TXT = { success: 'text-success-ink', warning: 'text-warning-ink', danger: 'text-danger-ink', primary: 'text-primary' }
function SumTiles({ sum, threshold }) {
  const tiles = [
    ['Present', sum.present, `${pct(sum.present, sum.total)}% of records`, 'success'],
    ['Late', sum.late, `Late ${sum.latePercentage}%`, 'warning'],
    ['Absent', sum.absent, `${pct(sum.absent, sum.total)}% of records`, 'danger'],
    ['Attendance', `${sum.percentage}%`, `(Present + Late) of ${sum.total}`, sum.total && sum.percentage < threshold ? 'danger' : 'primary'],
  ]
  return (
    <div className="grid grid-cols-2 gap-3 lg:grid-cols-4">
      {tiles.map(([k, v, h, tone]) => <div key={k} className="rounded-xl border bg-card p-4"><p className="text-xs font-medium text-muted-foreground">{k}</p><p className={cn('mt-1 text-2xl font-bold tabular-nums', TONE_TXT[tone])}>{v}</p><p className="text-xs text-muted-foreground">{h}</p></div>)}
    </div>
  )
}

function AttendanceStaff({ cls }) {
  const { t } = usePrefs()
  const [threshold, setThreshold] = useState(75)
  const [range, setRange] = useState({ from: '', to: '' })
  const [f, setF] = useState({ q: '', status: '', below: false })
  const [view, setView] = useState('students')
  const rec = useRecords({ class: cls._id, from: range.from, to: range.to, threshold })
  const [insight, setInsight] = useState(null)
  const [thinking, setThinking] = useState(false)
  async function ai() {
    setThinking(true)
    try { const { data: d } = await api.post(`/classes/${cls._id}/ai-insight`); setInsight(d) } catch (e) { toast.error(errMsg(e)) } finally { setThinking(false) }
  }
  const rows = useMemo(() => applyFilters(rec.rows, f, matches), [rec.rows, f])
  const sum = summarize(rows)
  const students = useMemo(() => perStudent(rows).sort((a, b) => a.percentage - b.percentage), [rows])
  const period = range.from || range.to ? `${range.from || 'start'} to ${range.to || 'today'}` : 'All sessions'
  const pdf = () => buildReport({
    title: 'Class attendance report', prefix: 'ATT', filename: `attendance-${cls.course || cls.title}`,
    subtitle: `${cls.title}${cls.course ? ' (' + cls.course + ')' : ''}${cls.section ? ', section ' + cls.section : ''}`,
    meta: [['Teacher', cls.faculty?.name], ['Period', period], ['Department', cls.department || '-'], ['Campus', cls.campus || '-'], ...(f.status ? [['Status', STATUS_LABEL[f.status]]] : []), ...(f.q ? [['Search', f.q]] : [])],
    summary: [['Present', sum.present], ['Late', `${sum.late} (${sum.latePercentage}%)`], ['Absent', sum.absent], ['Attendance', sum.percentage + '%']],
    charts: { bars: byClass(rows), trend: trend(rows), threshold },
    columns: ['Student Name', 'Student ID', 'Present', 'Late', 'Absent', 'Attendance %', 'Late %', `Below ${threshold}%`],
    rows: students.map((s) => [s.student.name || s.student.email, s.student.studentId || '-', s.present, s.late, s.absent, s.percentage + '%', s.latePercentage + '%', s.percentage < threshold ? 'YES' : '']),
    note: '0-10 min after start = Present, later = Late, no scan = Absent. Attendance % = (Present + Late) / total.',
  }).save()
  const csv = () => downloadCsv(`attendance-${cls.course || cls.title}.csv`, csvRows(rows))
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-card p-3 text-sm text-muted-foreground"><b className="text-foreground">Rule:</b> 0–10 minutes after start = <b className="text-success-ink">Present</b>, later while the code is open = <b className="text-warning-ink">Late</b>, no scan = <b className="text-danger-ink">Absent</b>. Correct a status from the session page; every change is recorded.</p>
      <div className="rounded-xl border bg-card p-3 sm:p-4">
        <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-6">
          <FilterField id="ca-q" label="Search" className="sm:col-span-2"><SearchBox id="ca-q" value={f.q} onChange={(q) => setF({ ...f, q })} placeholder="Student name or student ID" /></FilterField>
          <FilterField id="ca-from" label="From"><Input id="ca-from" type="date" className="h-10" value={range.from} max={range.to || undefined} onChange={(e) => setRange({ ...range, from: e.target.value })} /></FilterField>
          <FilterField id="ca-to" label="To"><Input id="ca-to" type="date" className="h-10" value={range.to} min={range.from || undefined} onChange={(e) => setRange({ ...range, to: e.target.value })} /></FilterField>
          <FilterField id="ca-status" label="Status"><select id="ca-status" className={selCls} value={f.status} onChange={(e) => setF({ ...f, status: e.target.value })}><option value="">Any status</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option></select></FilterField>
          <FilterField id="ca-th" label="Threshold (%)"><Input id="ca-th" type="number" className="h-10" min={1} max={100} value={threshold} onChange={(e) => setThreshold(Math.min(100, Math.max(1, Number(e.target.value) || 75)))} /></FilterField>
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-2">
          <label className="mr-auto flex cursor-pointer items-center gap-2 text-sm"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={f.below} onChange={(e) => setF({ ...f, below: e.target.checked })} />Only students below {threshold}%</label>
          <Button variant="outline" size="sm" disabled={!rows.length} onClick={pdf}><Download /> {t('btn.downloadPdf')}</Button>
          <Button variant="outline" size="sm" disabled={!rows.length} onClick={csv}><FileSpreadsheet /> {t('btn.downloadCsv')}</Button>
          <Button variant="outline" size="sm" onClick={ai} disabled={thinking}>{thinking ? <Loader2 className="animate-spin" /> : <Sparkles />} AI insight</Button>
        </div>
      </div>
      {insight && (
        <Card className="border-primary/40 bg-primary-soft py-0"><CardContent className="p-4 text-sm">
          <p className="mb-1 flex items-center gap-1 font-semibold"><Sparkles className="size-4" /> Attendance insight</p>
          <p>{insight.text}</p>
          <p className="mt-2 text-xs text-muted-foreground">Generated from recorded data ({insight.source}). Assistance only, not an academic decision.</p>
        </CardContent></Card>
      )}
      <ErrorBox error={rec.error} onRetry={rec.reload} />
      {rec.loading ? <Loading /> : !rec.rows.length ? <Empty icon={Users} title="No attendance yet" text="Attendance appears here after the first QR session in this class." /> : (
        <>
          <SumTiles sum={sum} threshold={threshold} />
          <div className="grid gap-6 rounded-xl border bg-card p-4 lg:grid-cols-2"><AttendanceBars rows={rows} /><AttendanceTrend rows={rows} threshold={threshold} /></div>
          {!rows.length ? <NoResults query={f.q} onClear={() => setF({ q: '', status: '', below: false })} /> : (
            <Card className="py-0"><CardContent className="p-0">
              <div className="flex flex-wrap items-center justify-between gap-2 border-b px-4 py-2.5">
                <p className="text-sm text-muted-foreground" aria-live="polite">{view === 'students' ? `${students.length} students` : `${rows.length} records`} · {period}</p>
                <div className="flex rounded-md border bg-muted p-0.5 text-sm" role="tablist" aria-label="Table view">
                  {[['students', 'By student'], ['records', 'Attendance list']].map(([k, l]) => <button key={k} role="tab" aria-selected={view === k} onClick={() => setView(k)} className={cn('h-8 rounded px-3 font-medium', view === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground')}>{l}</button>)}
                </div>
              </div>
              {view === 'students' ? (
                <Table>
                  <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Present</TableHead><TableHead>Late</TableHead><TableHead>Absent</TableHead><TableHead>Late %</TableHead><TableHead className="w-56">Attendance</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {students.map((s) => (
                      <TableRow key={s.key} className={s.percentage < threshold ? 'bg-danger-soft/50' : ''}>
                        <TableCell><div className="flex items-center gap-2.5"><UserAvatar user={s.student} className="size-8" /><div className="min-w-0"><p className="font-semibold">{s.student.name}</p><p className="text-xs text-muted-foreground">{s.student.studentId || s.student.email}</p></div></div></TableCell>
                        <TableCell className="tabular-nums font-medium text-success-ink">{s.present}</TableCell>
                        <TableCell className="tabular-nums font-medium text-warning-ink">{s.late}</TableCell>
                        <TableCell className="tabular-nums font-medium text-danger-ink">{s.absent}</TableCell>
                        <TableCell className="tabular-nums">{s.latePercentage}%</TableCell>
                        <TableCell><Meter value={s.percentage} />{s.percentage < threshold && <p className="mt-0.5 text-xs font-medium text-danger-ink">Below {threshold}%</p>}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              ) : (
                <Table>
                  <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Session</TableHead><TableHead>Status</TableHead><TableHead>Marked</TableHead><TableHead>Join / leave</TableHead><TableHead>Minutes</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {[...rows].sort((a, b) => new Date(b.session.startsAt) - new Date(a.session.startsAt)).slice(0, 300).map((r) => (
                      <TableRow key={`${r.session._id}:${r.student._id}`}>
                        <TableCell><p className="font-semibold">{r.student.name}</p><p className="text-xs text-muted-foreground">{r.student.studentId || r.student.email}</p></TableCell>
                        <TableCell><Link to={`/session/${r.session._id}?panel=attendance`} className="hover:underline">{r.session.title}</Link><p className="text-xs text-muted-foreground">{ymd(r.session.startsAt)}</p></TableCell>
                        <TableCell><StatusBadge status={r.status} />{r.corrected && <p className="mt-0.5 text-[11px] text-muted-foreground">Corrected</p>}</TableCell>
                        <TableCell className="tabular-nums">{hhmm(r.at) || '-'}</TableCell>
                        <TableCell className="tabular-nums">{r.join ? `${hhmm(r.join)} – ${hhmm(r.leave) || 'now'}` : '-'}</TableCell>
                        <TableCell className="tabular-nums">{r.minutes || 0}</TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              )}
            </CardContent></Card>
          )}
        </>
      )}
    </div>
  )
}

function MyTrend({ cls }) {
  const rec = useRecords({ class: cls._id })
  if (rec.loading || !rec.rows.length) return null
  return (
    <div className="space-y-3 border-t pt-5">
      <AttendanceTrend rows={rec.rows} threshold={75} />
      <div className="flex justify-end"><Button variant="outline" size="sm" onClick={() => downloadCsv(`my-attendance-${cls.course || cls.title}.csv`, csvRows(rec.rows))}><FileSpreadsheet /> Download CSV</Button></div>
    </div>
  )
}

function AttendanceStudent({ cls }) {
  const { t } = usePrefs()
  const { data, loading } = useApi(`/classes/${cls._id}/my-attendance`)
  if (loading) return <Loading rows={1} />
  const tiles = [['Sessions', data?.sessions ?? 0, ''], [t('status.present'), data?.onTime ?? data?.present ?? 0, 'text-success-ink'], [t('status.late'), data?.late ?? 0, 'text-warning-ink'], [t('status.absent'), data?.absent ?? 0, 'text-danger-ink']]
  return (
    <Card className="py-0"><CardContent className="space-y-5 p-6">
      <div className="grid grid-cols-2 gap-4 sm:grid-cols-4">{tiles.map(([k, v, c]) => <div key={k}><p className="text-sm text-muted-foreground">{k}</p><p className={cn('text-3xl font-bold', c)}>{v}</p></div>)}</div>
      <div><p className="mb-1 text-sm font-medium">Attendance {data?.percentage ?? 0}% <span className="font-normal text-muted-foreground">· Late {data?.sessions ? pct(data.late || 0, data.sessions) : 0}%</span></p><Meter value={data?.percentage ?? 0} /></div>
      <p className="text-sm text-muted-foreground">{t('rule.late')}</p>
      <MyTrend cls={cls} />
    </CardContent></Card>
  )
}

/* ---------- roster ---------- */
function Roster({ cls, isOwner, isAdmin }) {
  const { data, loading, error, reload } = useApi(`/classes/${cls._id}/roster`)
  const [email, setEmail] = useState('')
  const [emailErr, setEmailErr] = useState('')
  const [q, setQ] = useState('')
  const [removing, setRemoving] = useState(null)
  const [reason, setReason] = useState('')
  async function add(e) {
    e.preventDefault()
    if (!/^\S+@\S+\.\S+$/.test(email.trim())) return setEmailErr('Enter the student\'s email, like ali.raza@student.example.edu.')
    try { await api.post(`/classes/${cls._id}/students`, { email: email.trim() }); toast.success('Student added'); setEmail(''); setEmailErr(''); reload() } catch (err) { setEmailErr(errMsg(err)) }
  }
  async function confirmRemove() {
    try { await api.delete(`/classes/${cls._id}/students/${removing.id}`, { data: { reason: reason || undefined } }); toast.success(`${removing.name} removed. Their history is kept.`); setRemoving(null); setReason(''); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  async function reinstate(sid) {
    try { await api.post(`/classes/${cls._id}/students/${sid}/reinstate`); toast.success('Student reinstated'); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  const [status, setStatus] = useState('')
  const rows = (data || []).filter((e) => (!q || `${e.student.name} ${e.student.email} ${e.student.studentId || ''}`.toLowerCase().includes(q.toLowerCase())) && (!status || e.status === status))
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        {isOwner && (
          <form onSubmit={add} className="flex flex-1 items-end gap-2" noValidate>
            <div className="flex-1 md:max-w-sm"><Field id="add-st" label="Add a registered student by email" error={emailErr}><Input id="add-st" type="email" placeholder="ali.raza@student.example.edu" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!emailErr} /></Field></div>
            <Button type="submit" className={emailErr ? 'mb-6' : ''}><UserPlus /> Add student</Button>
          </form>
        )}
        <SearchBox id="roster-q" className="md:w-64" value={q} onChange={setQ} placeholder="Name, email or student ID" />
        <select className={cn(selCls, 'md:w-40')} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by enrollment status"><option value="">All students</option><option value="enrolled">Enrolled</option><option value="removed">Removed</option></select>
      </div>
      {data?.length > 0 && <p className="text-sm text-muted-foreground" aria-live="polite">{rows.filter((e) => e.status === 'enrolled').length} enrolled shown · {rows.length} of {data.length}</p>}
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.length ? <Empty icon={Users} title="No students yet" text={`Share the class code ${cls.code || ''} or add students by email.`} /> : !rows.length ? <NoResults query={q} onClear={() => { setQ(''); setStatus('') }} /> : (
        <Card className="py-0"><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Joined via</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((e) => (
                <TableRow key={e._id}>
                  <TableCell><div className="flex items-center gap-2.5"><UserAvatar user={e.student} className="size-10" /><div className="min-w-0"><p className="font-semibold">{e.student.name}</p><p className="text-xs text-muted-foreground">{e.student.studentId ? `${e.student.studentId} · ` : ''}{e.student.email}</p></div></div></TableCell>
                  <TableCell className="capitalize">{e.method === 'faculty' ? 'Added by teacher' : 'Class code'}</TableCell>
                  <TableCell><StatusBadge status={e.status} />{e.status === 'removed' && <p className="mt-1 text-xs text-muted-foreground">by {e.removedBy?.name} · {e.removeReason || 'no reason given'}</p>}</TableCell>
                  <TableCell className="text-right">
                    {isOwner && e.status === 'enrolled' && (
                      <div className="flex justify-end gap-1">
                        <ReportDialog classId={cls._id} student={{ id: e.student._id, name: e.student.name }} />
                        <Button variant="ghost" size="sm" className="text-danger-ink hover:bg-danger-soft" onClick={() => setRemoving({ id: e.student._id, name: e.student.name })}><UserMinus /> Remove</Button>
                      </div>
                    )}
                    {isAdmin && e.status === 'removed' && <Button size="sm" variant="outline" onClick={() => reinstate(e.student._id)}>Reinstate</Button>}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
      <Dialog open={!!removing} onOpenChange={(o) => !o && setRemoving(null)}>
        <DialogContent className="glass">
          <DialogHeader><DialogTitle>Remove {removing?.name} from {cls.title}?</DialogTitle><DialogDescription>They lose access to this class. Their attendance and join history are kept, and only an admin can reinstate them.</DialogDescription></DialogHeader>
          <Field id="rm-reason" label="Reason" optional><Textarea id="rm-reason" value={reason} onChange={(e) => setReason(e.target.value)} placeholder="Moved to another section" /></Field>
          <DialogFooter><Button variant="outline" onClick={() => setRemoving(null)}>Keep student</Button><Button variant="destructive" onClick={confirmRemove}><UserMinus /> Remove student</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ---------- class groups ---------- */
function ClassGroups({ cls, isOwner }) {
  const { user } = useAuth()
  const { data, loading } = useApi(`/groups?class=${cls._id}`)
  const discover = useApi(user.role === 'student' ? '/groups/discover' : null, { skip: user.role !== 'student' })
  const open = (discover.data || []).filter((g) => g.class?._id === cls._id)
  return (
    <div className="space-y-3">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Private discussion groups for this class. Members can send messages and files.</p>
        <Button asChild variant={isOwner ? 'default' : 'outline'}><Link to="/groups">{isOwner ? 'Create or manage groups' : 'Open groups'}</Link></Button>
      </div>
      {loading ? <Loading /> : !data?.length && !open.length ? <Empty icon={Users} title="No groups for this class yet" text={isOwner ? 'Create a group from the Groups page.' : 'Your teacher has not added you to a group yet.'} /> : (
        <div className="grid gap-3 md:grid-cols-2">
          {(data || []).map((g) => (
            <Card key={g._id} className="lift py-0"><CardContent className="flex items-center justify-between gap-2 p-4">
              <div className="min-w-0"><p className="truncate font-semibold">{g.name}</p><p className="text-xs text-muted-foreground">{g.members.length} members{g.joinable ? ' · open to join' : ''}</p></div>
              <Button asChild size="sm"><Link to={`/groups?g=${g._id}`}>Open</Link></Button>
            </CardContent></Card>
          ))}
          {open.map((g) => (
            <Card key={g._id} className="lift py-0"><CardContent className="flex items-center justify-between gap-2 p-4">
              <div className="min-w-0"><p className="truncate font-semibold">{g.name}</p><p className="text-xs text-muted-foreground">Open to join · {g.memberCount} members</p></div>
              <Button asChild size="sm" variant="outline"><Link to="/groups">Join</Link></Button>
            </CardContent></Card>
          ))}
        </div>
      )}
    </div>
  )
}

/* ---------- Classroom-style stream sidebar: code, upcoming, quick actions ---------- */
function StreamAside({ cls, staff }) {
  const { data } = useApi(`/classes/${cls._id}/sessions`)
  const next = (data || []).filter((s) => s.status !== 'ended').sort((a, b) => (a.status === 'live' ? -1 : b.status === 'live' ? 1 : new Date(a.startsAt) - new Date(b.startsAt)))[0]
  return (
    <aside className="space-y-3">
      {cls.code && (
        <Card className="gap-0 py-0"><CardContent className="p-4">
          <p className="text-xs font-medium text-muted-foreground">Class code</p>
          <div className="mt-1 flex items-center justify-between gap-2">
            <span className="font-mono text-xl font-bold tracking-wider text-primary">{cls.code}</span>
            <Button variant="ghost" size="icon-sm" aria-label={`Copy class code ${cls.code}`} onClick={() => { navigator.clipboard.writeText(cls.code); toast.success('Class code copied') }}><Copy /></Button>
          </div>
        </CardContent></Card>
      )}
      <Card className="gap-0 py-0"><CardContent className="p-4">
        <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><CalendarClock className="size-4 text-muted-foreground" /> Upcoming</p>
        {!next ? <p className="text-sm text-muted-foreground">Nothing scheduled.</p> : (
          <Link to={`/session/${next._id}`} className="block rounded-md p-1 -m-1 hover:bg-muted">
            <p className="truncate text-sm font-semibold">{next.title}</p>
            <p className="text-xs text-muted-foreground">{next.status === 'live' ? 'Live now' : fmtDate(next.startsAt)}</p>
          </Link>
        )}
      </CardContent></Card>
      {staff && (
        <Card className="gap-0 py-0"><CardContent className="space-y-1 p-2">
          <Button asChild variant="ghost" className="w-full justify-start" disabled={!next}><Link to={next ? `/session/${next._id}?panel=attendance` : '#'} aria-disabled={!next} onClick={(e) => !next && e.preventDefault()}><QrCode /> Take attendance (QR)</Link></Button>
          <Button asChild variant="ghost" className="w-full justify-start"><Link to={`/reports?type=daily`}><FileBarChart /> Reports hub</Link></Button>
        </CardContent></Card>
      )}
    </aside>
  )
}

/* ---------- People: teacher, then students ---------- */
function People({ cls, staff, isOwner, isAdmin }) {
  return (
    <div className="space-y-6">
      <section>
        <h2 className="mb-2 border-b border-primary/30 pb-2 text-xl font-semibold text-primary">Teacher</h2>
        <div className="flex items-center gap-3 px-1 py-2"><UserAvatar user={cls.faculty} className="size-10" /><div><p className="font-semibold">{cls.faculty?.name}</p><p className="text-xs text-muted-foreground">{cls.faculty?.email}</p></div></div>
      </section>
      <section>
        <h2 className="mb-3 border-b border-primary/30 pb-2 text-xl font-semibold text-primary">Students</h2>
        {staff ? <Roster cls={cls} isOwner={isOwner} isAdmin={isAdmin} /> : <p className="text-sm text-muted-foreground">The class list is visible to your teacher. Use Groups to talk with classmates.</p>}
      </section>
    </div>
  )
}

const LEGACY_TAB = { sessions: 'stream', resources: 'classwork', roster: 'people' }
const TABS = [
  ['stream', 'Stream', Video], ['classwork', 'Classwork', BookOpen], ['people', 'People', Users],
  ['attendance', 'Attendance', ClipboardList], ['groups', 'Groups', MessagesSquare],
]

export default function ClassPage() {
  const { id } = useParams()
  const { user } = useAuth()
  const { t, addRecent } = usePrefs()
  const [params, setParams] = useSearchParams()
  const { data: cls, loading, error, reload } = useApi(`/classes/${id}`)
  useEffect(() => { if (cls) addRecent({ id: cls._id, title: cls.title, to: `/classes/${cls._id}` }) }, [cls]) // eslint-disable-line react-hooks/exhaustive-deps
  if (loading) return <Loading rows={4} />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  const isOwner = cls.isOwner
  const staff = isOwner || user.role === 'admin'
  const raw = params.get('tab') || 'stream'
  const tab = LEGACY_TAB[raw] || raw
  return (
    <div>
      <nav aria-label="Breadcrumb" className="mb-3 flex items-center gap-1.5 text-sm text-muted-foreground">
        <Link to="/" className="hover:text-foreground hover:underline">{t('nav.dashboard')}</Link><span aria-hidden="true">/</span>
        <Link to="/classes" className="hover:text-foreground hover:underline">{t('nav.classes')}</Link><span aria-hidden="true">/</span>
        <span className="truncate text-foreground">{cls.title}</span>
      </nav>

      {/* class banner */}
      <header className="relative mb-4 overflow-hidden rounded-xl bg-[#0F2D4D] p-5 text-white sm:p-7 dark:bg-[#16324D]">
        <span className="absolute inset-y-0 left-0 w-1.5 bg-highlight" aria-hidden="true" />
        <div className="flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
          <div className="min-w-0">
            {cls.course && <p className="text-sm font-semibold tracking-wide text-white/75">{cls.course}{cls.section ? ` · Section ${cls.section}` : ''}</p>}
            <h1 className="mt-1 text-[26px] font-bold leading-tight tracking-tight sm:text-[32px]">{cls.title}</h1>
            <p className="mt-2 text-sm text-white/80">{[`Teacher: ${cls.faculty?.name}`, cls.schedule, cls.department, cls.campus].filter(Boolean).join(' · ')}</p>
          </div>
          {cls.code && (
            <button type="button" onClick={() => { navigator.clipboard.writeText(cls.code); toast.success('Class code copied') }} aria-label={`Copy class code ${cls.code}`}
              className="flex h-11 shrink-0 items-center gap-2 self-start rounded-lg bg-white/10 px-4 text-sm ring-1 ring-white/20 hover:bg-white/15 sm:self-auto">
              Class code <span className="font-mono font-bold tracking-wider">{cls.code}</span> <Copy className="size-4" />
            </button>
          )}
        </div>
      </header>

      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList variant="line" className="scrollbar-none mb-5 h-auto w-full justify-start gap-1 overflow-x-auto rounded-none border-b bg-transparent p-0">
          {TABS.map(([v, label, Icon]) => (
            <TabsTrigger key={v} value={v} className="h-11 flex-none rounded-none border-0 border-b-2 border-transparent px-4 data-active:border-primary data-active:text-primary">
              <Icon className="size-4" /> {label}
            </TabsTrigger>
          ))}
        </TabsList>
        <TabsContent value="stream">
          <div className="grid gap-4 md:grid-cols-[240px_1fr]"><StreamAside cls={cls} staff={staff} /><Sessions cls={cls} isOwner={isOwner} /></div>
        </TabsContent>
        <TabsContent value="classwork"><Resources cls={cls} isOwner={isOwner} /></TabsContent>
        <TabsContent value="people"><People cls={cls} staff={staff} isOwner={isOwner} isAdmin={user.role === 'admin'} /></TabsContent>
        <TabsContent value="attendance">{staff ? <AttendanceStaff cls={cls} /> : <AttendanceStudent cls={cls} />}</TabsContent>
        <TabsContent value="groups"><ClassGroups cls={cls} isOwner={isOwner} /></TabsContent>
      </Tabs>
    </div>
  )
}
