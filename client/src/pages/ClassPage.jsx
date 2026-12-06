import { useEffect, useMemo, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import {
  CalendarPlus, Copy, Download, Eye, FileSpreadsheet, FileText, Loader2, Search, Sparkles, Trash2, Upload, UserMinus,
  UserPlus, Users, Video, X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, downloadFile, errMsg, fmtDate, uploadFile } from '@/lib/api'
import { attendancePdf } from '@/lib/pdf'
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
import { downloadCsv, Empty, ErrorBox, Loading, Meter, NoResults, PageHeader, StatusBadge } from '@/components/common'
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
function AttendanceStaff({ cls }) {
  const { t } = usePrefs()
  const [threshold, setThreshold] = useState(75)
  const { data, loading, error, reload } = useApi(`/classes/${cls._id}/attendance-summary?threshold=${threshold}`)
  const [insight, setInsight] = useState(null)
  const [thinking, setThinking] = useState(false)
  const [q, setQ] = useState('')
  const [onlyLow, setOnlyLow] = useState(false)
  async function ai() {
    setThinking(true)
    try { const { data: d } = await api.post(`/classes/${cls._id}/ai-insight`); setInsight(d) } catch (e) { toast.error(errMsg(e)) } finally { setThinking(false) }
  }
  const rows = (data?.students || []).filter((s) => (!q || `${s.student.name} ${s.student.email}`.toLowerCase().includes(q.toLowerCase())) && (!onlyLow || s.below))
  const csv = () => downloadCsv(`attendance-${cls.course || cls.title}.csv`, [['Student', 'Email', 'On time', 'Late', 'Absent', 'Attendance %', `Below ${threshold}%`], ...data.students.map((s) => [s.student.name, s.student.email, s.onTime, s.late, s.absent, s.percentage, s.below ? 'yes' : 'no'])])
  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-card p-3 text-sm text-muted-foreground"><b className="text-foreground">Rule:</b> {t('rule.late')}</p>
      <div className="flex flex-wrap items-end gap-3">
        <div className="relative w-full sm:w-64"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student" className="pl-9" aria-label="Search students" /></div>
        <Field id="th" label="Low threshold (%)"><Input id="th" type="number" min={1} max={100} className="w-28" value={threshold} onChange={(e) => setThreshold(Math.min(100, Math.max(1, Number(e.target.value) || 75)))} /></Field>
        <button onClick={() => setOnlyLow(!onlyLow)} aria-pressed={onlyLow} className={cn('h-11 rounded-full border px-4 text-sm font-medium', onlyLow ? 'border-danger bg-danger-soft text-danger-ink' : 'bg-card')}>Only below {threshold}%</button>
        <div className="flex flex-wrap gap-2 sm:ml-auto">
          <Button variant="outline" disabled={!data} onClick={() => attendancePdf(cls, data).save()}><Download /> {t('btn.downloadPdf')}</Button>
          <Button variant="outline" disabled={!data} onClick={csv}><FileSpreadsheet /> {t('btn.downloadCsv')}</Button>
          <Button variant="outline" onClick={ai} disabled={thinking}>{thinking ? <Loader2 className="animate-spin" /> : <Sparkles />} AI insight</Button>
        </div>
      </div>
      {insight && (
        <Card className="border-primary/40 bg-primary-soft py-0"><CardContent className="p-4 text-sm">
          <p className="mb-1 flex items-center gap-1 font-semibold"><Sparkles className="size-4" /> Attendance insight</p>
          <p>{insight.text}</p>
          <p className="mt-2 text-xs text-muted-foreground">Generated from recorded data ({insight.source}). Assistance only, not an academic decision.</p>
        </CardContent></Card>
      )}
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.students.length ? <Empty icon={Users} title="No students enrolled" text={`Share the class code ${cls.code || ''} with your students.`} /> : !rows.length ? <NoResults query={q} onClear={() => { setQ(''); setOnlyLow(false) }} /> : (
        <Card className="py-0"><CardContent className="p-0">
          <p className="border-b px-4 py-3 text-sm text-muted-foreground">{data.sessions} session(s) with attendance · {rows.length} of {data.students.length} students shown</p>
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>{t('status.present')}</TableHead><TableHead>{t('status.late')}</TableHead><TableHead>{t('status.absent')}</TableHead><TableHead className="w-56">Attendance</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((s) => (
                <TableRow key={s.student._id} className={s.below ? 'bg-danger-soft/50' : ''}>
                  <TableCell><p className="font-semibold">{s.student.name}</p><p className="text-xs text-muted-foreground">{s.student.email}</p></TableCell>
                  <TableCell className="tabular-nums">{s.onTime}</TableCell>
                  <TableCell className="tabular-nums">{s.late}</TableCell>
                  <TableCell className="tabular-nums">{s.absent}</TableCell>
                  <TableCell><Meter value={s.percentage} />{s.below && <p className="mt-0.5 text-xs font-medium text-danger-ink">Below {data.threshold}%</p>}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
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
      <div><p className="mb-1 text-sm font-medium">Attendance {data?.percentage ?? 0}%</p><Meter value={data?.percentage ?? 0} /></div>
      <p className="text-sm text-muted-foreground">{t('rule.late')}</p>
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
  const rows = (data || []).filter((e) => !q || `${e.student.name} ${e.student.email}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="space-y-4">
      <div className="flex flex-col gap-3 md:flex-row md:items-end">
        {isOwner && (
          <form onSubmit={add} className="flex flex-1 items-end gap-2" noValidate>
            <div className="flex-1 md:max-w-sm"><Field id="add-st" label="Add a registered student by email" error={emailErr}><Input id="add-st" type="email" placeholder="ali.raza@student.example.edu" value={email} onChange={(e) => setEmail(e.target.value)} aria-invalid={!!emailErr} /></Field></div>
            <Button type="submit" className={emailErr ? 'mb-6' : ''}><UserPlus /> Add student</Button>
          </form>
        )}
        <div className="relative md:w-64"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search students" className="pl-9" aria-label="Search students" /></div>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.length ? <Empty icon={Users} title="No students yet" text={`Share the class code ${cls.code || ''} or add students by email.`} /> : !rows.length ? <NoResults query={q} onClear={() => setQ('')} /> : (
        <Card className="py-0"><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Joined via</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((e) => (
                <TableRow key={e._id}>
                  <TableCell><p className="font-semibold">{e.student.name}</p><p className="text-xs text-muted-foreground">{e.student.email}</p></TableCell>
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
  const tab = params.get('tab') || 'sessions'
  return (
    <div>
      <PageHeader title={cls.title} crumbs={[{ label: t('nav.dashboard'), to: '/' }, { label: t('nav.classes'), to: '/classes' }, { label: cls.title }]}
        subtitle={[cls.course, cls.section && `Section ${cls.section}`, cls.schedule, `Teacher: ${cls.faculty?.name}`].filter(Boolean).join(' · ')}>
        {cls.code && (
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(cls.code); toast.success('Class code copied') }} aria-label={`Copy class code ${cls.code}`}>
            Join code <span className="font-mono font-bold tracking-wider">{cls.code}</span> <Copy />
          </Button>
        )}
      </PageHeader>
      <Tabs value={tab} onValueChange={(v) => setParams({ tab: v }, { replace: true })}>
        <TabsList className="scrollbar-none mb-5 h-auto w-full justify-start overflow-x-auto sm:w-auto">
          <TabsTrigger value="sessions" className="h-10 px-4">Sessions</TabsTrigger>
          <TabsTrigger value="resources" className="h-10 px-4">Resources</TabsTrigger>
          <TabsTrigger value="attendance" className="h-10 px-4">Attendance</TabsTrigger>
          <TabsTrigger value="groups" className="h-10 px-4">Groups</TabsTrigger>
          {staff && <TabsTrigger value="roster" className="h-10 px-4">Students</TabsTrigger>}
        </TabsList>
        <TabsContent value="sessions"><Sessions cls={cls} isOwner={isOwner} /></TabsContent>
        <TabsContent value="resources"><Resources cls={cls} isOwner={isOwner} /></TabsContent>
        <TabsContent value="attendance">{staff ? <AttendanceStaff cls={cls} /> : <AttendanceStudent cls={cls} />}</TabsContent>
        <TabsContent value="groups"><ClassGroups cls={cls} isOwner={isOwner} /></TabsContent>
        {staff && <TabsContent value="roster"><Roster cls={cls} isOwner={isOwner} isAdmin={user.role === 'admin'} /></TabsContent>}
      </Tabs>
    </div>
  )
}
