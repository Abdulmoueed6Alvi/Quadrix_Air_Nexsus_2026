import { useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { CalendarPlus, Copy, Download, FileText, Loader2, Sparkles, Trash2, Upload, UserMinus, UserPlus, Users, Video } from 'lucide-react'
import { toast } from 'sonner'
import { api, downloadFile, errMsg, fmtDate, uploadFile } from '@/lib/api'
import { attendancePdf } from '@/lib/pdf'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Empty, ErrorBox, Loading, PageHeader, StatusBadge } from '@/components/common'
import ReportDialog from '@/components/ReportDialog'

function Sessions({ cls, isOwner }) {
  const { data, loading, reload } = useApi(`/classes/${cls._id}/sessions`)
  const [open, setOpen] = useState(false)
  const [title, setTitle] = useState('')
  const [when, setWhen] = useState('')
  async function create(e) {
    e.preventDefault()
    try {
      await api.post(`/classes/${cls._id}/sessions`, { title, startsAt: new Date(when).toISOString() })
      toast.success('Session scheduled')
      setOpen(false); setTitle(''); setWhen(''); reload()
    } catch (err) { toast.error(errMsg(err)) }
  }
  return (
    <div className="space-y-4">
      {isOwner && (
        <Dialog open={open} onOpenChange={setOpen}>
          <DialogTrigger asChild><Button><CalendarPlus /> Schedule session</Button></DialogTrigger>
          <DialogContent>
            <DialogHeader><DialogTitle>Schedule a live session</DialogTitle></DialogHeader>
            <form onSubmit={create} className="space-y-3">
              <div className="space-y-2"><Label htmlFor="st">Title</Label><Input id="st" required value={title} onChange={(e) => setTitle(e.target.value)} placeholder="Lecture 5: Firewalls" /></div>
              <div className="space-y-2"><Label htmlFor="sw">Date and time</Label><Input id="sw" type="datetime-local" required value={when} onChange={(e) => setWhen(e.target.value)} /></div>
              <DialogFooter><Button type="submit">Schedule</Button></DialogFooter>
            </form>
          </DialogContent>
        </Dialog>
      )}
      {loading ? <Loading /> : !data?.length ? <Empty icon={Video} title="No sessions yet" text={isOwner ? 'Schedule a session, then start it when the class begins.' : 'Your teacher has not scheduled a session yet.'} /> : (
        <div className="space-y-2">
          {data.map((s) => (
            <Card key={s._id}>
              <CardContent className="flex flex-wrap items-center justify-between gap-3 p-4">
                <div>
                  <p className="font-medium">{s.title}</p>
                  <p className="text-sm text-muted-foreground">{fmtDate(s.startsAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={s.status} />
                  <Button asChild size="sm" variant={s.status === 'live' ? 'default' : 'outline'}>
                    <Link to={`/session/${s._id}`}>{s.status === 'live' ? 'Join class' : s.status === 'ended' ? 'View logs' : isOwner ? 'Open & start' : 'Open'}</Link>
                  </Button>
                </div>
              </CardContent>
            </Card>
          ))}
        </div>
      )}
    </div>
  )
}

function Resources({ cls, isOwner }) {
  const { data, loading, reload } = useApi(`/classes/${cls._id}/resources`)
  const [title, setTitle] = useState('')
  const [topic, setTopic] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  async function upload(e) {
    e.preventDefault()
    if (!file) return toast.error('Choose a file')
    setBusy(true)
    try {
      const url = await uploadFile(file)
      await api.post(`/classes/${cls._id}/resources`, { title: title || file.name, topic, url, kind: file.type.includes('pdf') ? 'pdf' : 'file' })
      toast.success('Resource published')
      setTitle(''); setTopic(''); setFile(null); e.target.reset(); reload()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  async function remove(id) {
    try { await api.delete(`/classes/${cls._id}/resources/${id}`); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  const groups = (data || []).reduce((m, r) => ((m[r.topic || 'General'] ||= []).push(r), m), {})
  return (
    <div className="space-y-4">
      {isOwner && (
        <Card>
          <CardHeader><CardTitle className="text-base">Publish a resource</CardTitle><CardDescription>PDF, slides or images, up to 10 MB.</CardDescription></CardHeader>
          <CardContent>
            <form onSubmit={upload} className="grid gap-3 md:grid-cols-4">
              <Input placeholder="Title" value={title} onChange={(e) => setTitle(e.target.value)} aria-label="Title" />
              <Input placeholder="Topic / week (e.g. Week 2)" value={topic} onChange={(e) => setTopic(e.target.value)} aria-label="Topic" />
              <Input type="file" accept=".pdf,image/*,.ppt,.pptx,.doc,.docx" onChange={(e) => setFile(e.target.files[0])} aria-label="File" />
              <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Upload />} Publish</Button>
            </form>
          </CardContent>
        </Card>
      )}
      {loading ? <Loading /> : !data?.length ? <Empty icon={FileText} title="No resources yet" text={isOwner ? 'Publish slides and notes for your students.' : 'Materials shared by your teacher will appear here.'} /> : (
        Object.entries(groups).map(([t, list]) => (
          <div key={t}>
            <h3 className="mb-2 text-sm font-semibold text-muted-foreground">{t}</h3>
            <div className="grid gap-2 md:grid-cols-2">
              {list.map((r) => (
                <Card key={r._id}><CardContent className="flex items-center justify-between gap-2 p-3">
                  <a href={r.url} target="_blank" rel="noreferrer" className="flex min-w-0 items-center gap-2 hover:underline"><FileText className="size-4 shrink-0" /><span className="truncate">{r.title}</span></a>
                  <span className="flex shrink-0">
                    <Button variant="ghost" size="icon" aria-label={`Download ${r.title}`} title="Download" onClick={() => downloadFile(r.url, r.title.toLowerCase().endsWith('.pdf') || r.kind !== 'pdf' ? r.title : r.title + '.pdf')}><Download /></Button>
                    {isOwner && <Button variant="ghost" size="icon" aria-label="Delete resource" onClick={() => remove(r._id)}><Trash2 /></Button>}
                  </span>
                </CardContent></Card>
              ))}
            </div>
          </div>
        ))
      )}
    </div>
  )
}

function AttendanceStaff({ cls }) {
  const [threshold, setThreshold] = useState(75)
  const { data, loading } = useApi(`/classes/${cls._id}/attendance-summary?threshold=${threshold}`)
  const [insight, setInsight] = useState(null)
  const [thinking, setThinking] = useState(false)
  async function ai() {
    setThinking(true)
    try { const { data: d } = await api.post(`/classes/${cls._id}/ai-insight`); setInsight(d) } catch (e) { toast.error(errMsg(e)) } finally { setThinking(false) }
  }
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-end gap-3">
        <div className="space-y-1"><Label htmlFor="th">Low-attendance threshold (%)</Label><Input id="th" type="number" min={1} max={100} className="w-32" value={threshold} onChange={(e) => setThreshold(Number(e.target.value) || 75)} /></div>
        <Button variant="outline" disabled={!data} onClick={() => attendancePdf(cls, data)}><Download /> Export PDF</Button>
        <Button variant="outline" onClick={ai} disabled={thinking}>{thinking ? <Loader2 className="animate-spin" /> : <Sparkles />} AI insight</Button>
      </div>
      {insight && (
        <Card className="border-primary/40 bg-primary/5"><CardContent className="p-4 text-sm">
          <p className="mb-1 flex items-center gap-1 font-medium"><Sparkles className="size-4" /> Attendance insight</p>
          <p>{insight.text}</p>
          <p className="mt-2 text-xs text-muted-foreground">Generated from recorded data ({insight.source}). Assistance only, not an academic decision.</p>
        </CardContent></Card>
      )}
      {loading ? <Loading /> : !data?.students.length ? <Empty title="No students enrolled" /> : (
        <Card><CardContent className="p-0">
          <p className="px-4 pt-4 text-sm text-muted-foreground">{data.sessions} session(s) with attendance taken.</p>
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Present</TableHead><TableHead>Absent</TableHead><TableHead>Attendance</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.students.map((s) => (
                <TableRow key={s.student._id} className={s.below ? 'bg-destructive/5' : ''}>
                  <TableCell><p className="font-medium">{s.student.name}</p><p className="text-xs text-muted-foreground">{s.student.email}</p></TableCell>
                  <TableCell>{s.present}</TableCell>
                  <TableCell>{s.absent}</TableCell>
                  <TableCell><span className={s.below ? 'font-semibold text-destructive' : ''}>{s.percentage}%</span>{s.below && <span className="ml-2 text-xs text-destructive">below {data.threshold}%</span>}</TableCell>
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
  const { data, loading } = useApi(`/classes/${cls._id}/my-attendance`)
  if (loading) return <Loading rows={1} />
  return (
    <Card><CardContent className="grid gap-4 p-6 sm:grid-cols-3">
      <div><p className="text-sm text-muted-foreground">Sessions</p><p className="text-3xl font-semibold">{data?.sessions ?? 0}</p></div>
      <div><p className="text-sm text-muted-foreground">Present</p><p className="text-3xl font-semibold text-emerald-600">{data?.present ?? 0}</p></div>
      <div><p className="text-sm text-muted-foreground">Attendance</p><p className="text-3xl font-semibold">{data?.percentage ?? 0}%</p></div>
    </CardContent></Card>
  )
}

function Roster({ cls, isOwner, isAdmin }) {
  const { data, loading, reload } = useApi(`/classes/${cls._id}/roster`)
  const [email, setEmail] = useState('')
  async function add(e) {
    e.preventDefault()
    try { await api.post(`/classes/${cls._id}/students`, { email }); toast.success('Student added'); setEmail(''); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  async function remove(sid, name) {
    const reason = window.prompt(`Remove ${name} from this class? Their history is kept. Reason (optional):`)
    if (reason === null) return
    try { await api.delete(`/classes/${cls._id}/students/${sid}`, { data: { reason } }); toast.success('Student removed from this class'); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  async function reinstate(sid) {
    try { await api.post(`/classes/${cls._id}/students/${sid}/reinstate`); toast.success('Student reinstated'); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  return (
    <div className="space-y-4">
      {isOwner && (
        <form onSubmit={add} className="flex flex-wrap gap-2">
          <Input type="email" required placeholder="student@university email" value={email} onChange={(e) => setEmail(e.target.value)} className="max-w-sm" aria-label="Student email" />
          <Button type="submit"><UserPlus /> Add student</Button>
        </form>
      )}
      {loading ? <Loading /> : !data?.length ? <Empty title="No students yet" text={`Share the class code ${cls.code || ''} or add students by email.`} /> : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Joined via</TableHead><TableHead>Status</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.map((e) => (
                <TableRow key={e._id}>
                  <TableCell><p className="font-medium">{e.student.name}</p><p className="text-xs text-muted-foreground">{e.student.email}</p></TableCell>
                  <TableCell className="capitalize">{e.method}</TableCell>
                  <TableCell><StatusBadge status={e.status} />{e.status === 'removed' && <p className="mt-1 text-xs text-muted-foreground">by {e.removedBy?.name} · {e.removeReason || 'no reason'}</p>}</TableCell>
                  <TableCell className="text-right">
                    {isOwner && e.status === 'enrolled' && (
                      <div className="flex justify-end gap-1">
                        <ReportDialog classId={cls._id} student={{ id: e.student._id, name: e.student.name }} />
                        <Button variant="ghost" size="sm" onClick={() => remove(e.student._id, e.student.name)}><UserMinus /> Remove</Button>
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
    </div>
  )
}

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
        <div className="grid gap-2 md:grid-cols-2">
          {(data || []).map((g) => (
            <Card key={g._id}><CardContent className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0"><p className="truncate font-medium">{g.name}</p><p className="text-xs text-muted-foreground">{g.members.length} members</p></div>
              <Button asChild size="sm"><Link to={`/groups?g=${g._id}`}>Open</Link></Button>
            </CardContent></Card>
          ))}
          {open.map((g) => (
            <Card key={g._id}><CardContent className="flex items-center justify-between gap-2 p-3">
              <div className="min-w-0"><p className="truncate font-medium">{g.name}</p><p className="text-xs text-muted-foreground">Open to join · {g.memberCount} members</p></div>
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
  const [params, setParams] = useSearchParams()
  const { data: cls, loading, error, reload } = useApi(`/classes/${id}`)
  if (loading) return <Loading />
  if (error) return <ErrorBox error={error} onRetry={reload} />
  const isOwner = cls.isOwner
  const staff = isOwner || user.role === 'admin'
  return (
    <div>
      <PageHeader title={cls.title} subtitle={[cls.course, cls.section && `Section ${cls.section}`, cls.schedule, `Faculty: ${cls.faculty?.name}`].filter(Boolean).join(' · ')}>
        {cls.code && (
          <Button variant="outline" onClick={() => { navigator.clipboard.writeText(cls.code); toast.success('Class code copied') }}>
            Code: <span className="font-mono font-semibold">{cls.code}</span> <Copy />
          </Button>
        )}
      </PageHeader>
      <Tabs value={params.get('tab') || 'sessions'} onValueChange={(t) => setParams({ tab: t }, { replace: true })}>
        <TabsList className="mb-4 flex-wrap">
          <TabsTrigger value="sessions">Sessions</TabsTrigger>
          <TabsTrigger value="resources">Resources</TabsTrigger>
          <TabsTrigger value="groups">Groups</TabsTrigger>
          <TabsTrigger value="attendance">Attendance</TabsTrigger>
          {staff && <TabsTrigger value="roster">Students</TabsTrigger>}
        </TabsList>
        <TabsContent value="sessions"><Sessions cls={cls} isOwner={isOwner} /></TabsContent>
        <TabsContent value="resources"><Resources cls={cls} isOwner={isOwner} /></TabsContent>
        <TabsContent value="groups"><ClassGroups cls={cls} isOwner={isOwner} /></TabsContent>
        <TabsContent value="attendance">{staff ? <AttendanceStaff cls={cls} /> : <AttendanceStudent cls={cls} />}</TabsContent>
        {staff && <TabsContent value="roster"><Roster cls={cls} isOwner={isOwner} isAdmin={user.role === 'admin'} /></TabsContent>}
      </Tabs>
    </div>
  )
}
