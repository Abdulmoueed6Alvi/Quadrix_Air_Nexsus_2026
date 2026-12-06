import { useEffect, useRef, useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Download, FileText, Loader2, Lock, LogOut, MessagesSquare, Paperclip, Plus, Send, Trash2, UserMinus, UserPlus, Users } from 'lucide-react'
import { toast } from 'sonner'
import { api, downloadFile, errMsg, fmtDate, uploadFile } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { socket } from '@/lib/socket'
import { connectSocket } from '@/lib/webrtc'
import { Button } from '@/components/ui/button'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Switch } from '@/components/ui/switch'
import { Textarea } from '@/components/ui/textarea'
import { Empty, ErrorBox, Loading, PageHeader, UserAvatar } from '@/components/common'

const sel = 'h-11 w-full rounded-md border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

/* ---------- admin: faculty group ---------- */
function NewFacultyGroup({ faculty, onCreated }) {
  const [open, setOpen] = useState(false)
  const [name, setName] = useState('')
  const [description, setDescription] = useState('')
  const [members, setMembers] = useState([])
  async function create(e) {
    e.preventDefault()
    try {
      await api.post('/groups', { name, description, members })
      toast.success('Group created')
      setOpen(false); setName(''); setDescription(''); setMembers([]); onCreated()
    } catch (err) { toast.error(errMsg(err)) }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus /> New faculty group</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Create a faculty group</DialogTitle><DialogDescription>Only you and group managers can post. Members read announcements.</DialogDescription></DialogHeader>
        <form onSubmit={create} className="space-y-3">
          <div className="space-y-2"><Label htmlFor="gn">Name</Label><Input id="gn" required value={name} onChange={(e) => setName(e.target.value)} placeholder="Computer Science department" /></div>
          <div className="space-y-2"><Label htmlFor="gd">Description</Label><Textarea id="gd" value={description} onChange={(e) => setDescription(e.target.value)} /></div>
          <fieldset className="space-y-1">
            <legend className="mb-1 text-sm font-medium">Members (active faculty)</legend>
            {faculty.length === 0 && <p className="text-sm text-muted-foreground">No active faculty yet.</p>}
            {faculty.map((f) => (
              <label key={f._id} className="flex items-center gap-2 text-sm">
                <input type="checkbox" checked={members.includes(f._id)} onChange={(e) => setMembers(e.target.checked ? [...members, f._id] : members.filter((m) => m !== f._id))} />
                {f.name} <span className="text-muted-foreground">({f.email})</span>
              </label>
            ))}
          </fieldset>
          <DialogFooter><Button type="submit">Create</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- faculty: class group ---------- */
function NewClassGroup({ onCreated, defaultClass }) {
  const { data: classes } = useApi('/classes')
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ classId: defaultClass || '', name: '', description: '', allStudents: true, joinable: true })
  const [picked, setPicked] = useState([])
  const roster = useApi(f.classId ? `/classes/${f.classId}/roster` : null, { skip: !f.classId })
  const enrolled = (roster.data || []).filter((e) => e.status === 'enrolled')

  async function create(e) {
    e.preventDefault()
    try {
      await api.post('/groups', { ...f, members: f.allStudents ? [] : picked })
      toast.success('Class group created. Students were notified.')
      setOpen(false); setF({ classId: '', name: '', description: '', allStudents: true, joinable: true }); setPicked([]); onCreated()
    } catch (err) { toast.error(errMsg(err)) }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus /> New class group</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Create a class group</DialogTitle><DialogDescription>A private group for one of your classes. Members can send messages and files.</DialogDescription></DialogHeader>
        <form onSubmit={create} className="space-y-3">
          <div className="space-y-2"><Label htmlFor="cg-class">Class</Label>
            <select id="cg-class" required className={sel} value={f.classId} onChange={(e) => { setF({ ...f, classId: e.target.value }); setPicked([]) }}>
              <option value="">Choose a class</option>
              {(classes || []).map((c) => <option key={c._id} value={c._id}>{c.title}{c.section ? ` (${c.section})` : ''}</option>)}
            </select>
          </div>
          <div className="space-y-2"><Label htmlFor="cg-name">Group name</Label><Input id="cg-name" required value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} placeholder="Project group 1, Lab section B..." /></div>
          <div className="space-y-2"><Label htmlFor="cg-desc">Description</Label><Textarea id="cg-desc" value={f.description} onChange={(e) => setF({ ...f, description: e.target.value })} /></div>
          <label className="flex items-center justify-between gap-2 text-sm">Add every enrolled student <Switch checked={f.allStudents} onCheckedChange={(v) => setF({ ...f, allStudents: v })} /></label>
          {!f.allStudents && f.classId && (
            <fieldset className="max-h-48 space-y-1 overflow-y-auto rounded-md border p-2">
              <legend className="px-1 text-sm font-medium">Choose students</legend>
              {roster.loading ? <Loading /> : enrolled.length === 0 ? <p className="text-sm text-muted-foreground">No students enrolled yet.</p> : enrolled.map((e) => (
                <label key={e.student._id} className="flex items-center gap-2 text-sm">
                  <input type="checkbox" checked={picked.includes(e.student._id)} onChange={(ev) => setPicked(ev.target.checked ? [...picked, e.student._id] : picked.filter((x) => x !== e.student._id))} />
                  {e.student.name} <span className="truncate text-muted-foreground">({e.student.email})</span>
                </label>
              ))}
            </fieldset>
          )}
          <label className="flex items-center justify-between gap-2 text-sm">Students of this class can join by themselves <Switch checked={f.joinable} onCheckedChange={(v) => setF({ ...f, joinable: v })} /></label>
          <DialogFooter><Button type="submit">Create group</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ---------- student: join groups of my classes ---------- */
function Discover({ onJoined }) {
  const { data, reload } = useApi('/groups/discover')
  if (!data?.length) return null
  async function join(id) {
    try { await api.post(`/groups/${id}/join`); toast.success('Joined the group'); reload(); onJoined(id) } catch (e) { toast.error(errMsg(e)) }
  }
  return (
    <Card className="mb-4">
      <CardHeader className="pb-2"><CardTitle className="text-base">Groups you can join</CardTitle><CardDescription>Open groups created by your teachers.</CardDescription></CardHeader>
      <CardContent className="grid gap-2 md:grid-cols-2">
        {data.map((g) => (
          <div key={g._id} className="flex items-center justify-between gap-2 rounded-lg border p-3">
            <div className="min-w-0"><p className="truncate font-medium">{g.name}</p><p className="truncate text-xs text-muted-foreground">{g.class?.title} · {g.memberCount} members</p></div>
            <Button size="sm" onClick={() => join(g._id)}><UserPlus /> Join</Button>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

/* ---------- one group ---------- */
function Attachment({ m }) {
  const [busy, setBusy] = useState(false)
  async function save() { setBusy(true); await downloadFile(m.attachmentUrl, m.attachmentName); setBusy(false) }
  return (
    <div className="mt-2 flex max-w-sm items-center gap-2 rounded-md border bg-background p-2 text-sm">
      <FileText className="size-5 shrink-0 text-primary" />
      <a className="min-w-0 flex-1 truncate hover:underline" href={m.attachmentUrl} target="_blank" rel="noreferrer">{m.attachmentName || 'Attachment'}</a>
      <Button type="button" variant="ghost" size="icon" aria-label={`Download ${m.attachmentName || 'file'}`} onClick={save} disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Download />}</Button>
    </div>
  )
}

function GroupView({ group, faculty, onChanged }) {
  const { user } = useAuth()
  const { data: messages, setData, loading } = useApi(`/groups/${group._id}/messages`)
  const roster = useApi(group.kind === 'class' && (user.role !== 'student') ? `/classes/${group.class?._id}/roster` : null, { skip: group.kind !== 'class' || user.role === 'student' })
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const fileInput = useRef(null)
  const isAdmin = user.role === 'admin'
  const teacher = group.kind === 'class' && group.class?.faculty === user._id
  const manager = isAdmin || teacher || group.managers.some((m) => m._id === user._id)
  const canPost = group.kind === 'class' || manager
  const memberIds = new Set(group.members.map((m) => m._id))
  const avatarOf = new Map([...group.members, ...group.managers].map((m) => [m._id, m.avatar]))

  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [messages])
  useEffect(() => {
    let alive = true
    const onMsg = (m) => { if (m.group === group._id) setData((l) => (l?.some((x) => x._id === m._id) ? l : [...(l || []), m])) }
    const onRemoved = ({ _id }) => setData((l) => l?.map((x) => (x._id === _id ? { ...x, deleted: true, text: undefined, attachmentUrl: undefined } : x)))
    const join = () => socket.emit('group:join', { groupId: group._id })
    connectSocket().then(() => { if (alive) { join(); socket.on('connect', join); socket.on('group:message', onMsg); socket.on('group:message:removed', onRemoved) } }).catch(() => {})
    return () => { alive = false; socket.off('connect', join); socket.off('group:message', onMsg); socket.off('group:message:removed', onRemoved) }
  }, [group._id, setData])

  async function post(e) {
    e.preventDefault()
    if (!text.trim() && !file) return
    setBusy(true)
    try {
      const body = { text: text.trim() || undefined }
      if (file) { body.attachmentUrl = await uploadFile(file); body.attachmentName = file.name }
      const r = await api.post(`/groups/${group._id}/messages`, body)
      setData((l) => (l?.some((x) => x._id === r.data._id) ? l : [...(l || []), r.data]))
      setText(''); setFile(null); if (fileInput.current) fileInput.current.value = ''
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  const call = (fn, ok) => async (...a) => { try { await fn(...a); if (ok) toast.success(ok); onChanged() } catch (err) { toast.error(errMsg(err)) } }
  const addMember = call((userId) => api.post(`/groups/${group._id}/members`, { userId }), 'Member added')
  const removeMember = call((userId) => api.delete(`/groups/${group._id}/members/${userId}`))
  const makeManager = call((userId) => api.post(`/groups/${group._id}/managers`, { userId }), 'Manager added')
  const leave = call(() => api.post(`/groups/${group._id}/leave`), 'You left the group')
  async function removeMessage(id) {
    if (!window.confirm('Remove this message for everyone?')) return
    try { await api.delete(`/groups/${group._id}/messages/${id}`) } catch (err) { toast.error(errMsg(err)) }
  }

  const candidates = group.kind === 'faculty'
    ? faculty.filter((f) => !memberIds.has(f._id)).map((f) => ({ _id: f._id, label: `${f.name} (${f.email})` }))
    : (roster.data || []).filter((e) => e.status === 'enrolled' && !memberIds.has(e.student._id)).map((e) => ({ _id: e.student._id, label: `${e.student.name} (${e.student.email})` }))
  const canManageMembers = group.kind === 'faculty' ? isAdmin : manager

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <Card className="flex h-[72vh] flex-col">
        <CardHeader className="pb-3">
          <div className="flex flex-wrap items-center gap-2">
            <CardTitle>{group.name}</CardTitle>
            <Badge variant="secondary">{group.kind === 'class' ? group.class?.title : 'Faculty'}</Badge>
          </div>
          <CardDescription className="flex items-center gap-1"><Lock className="size-3" /> {group.description || (group.kind === 'class' ? 'Class discussion' : 'Teacher announcements')} · messages are encrypted at rest</CardDescription>
        </CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3 overflow-y-auto pr-1">
            {loading ? <Loading /> : !messages?.length ? <p className="text-sm text-muted-foreground">No messages yet. Say hello.</p> : messages.map((m) => {
              const mine = m.sender === user._id
              return (
                <div key={m._id} className={`group/msg fade-in flex items-end gap-2 ${mine ? 'flex-row-reverse' : ''}`}>
                  <UserAvatar name={mine ? user.name : m.senderName} src={mine ? user.avatar : avatarOf.get(m.sender)} className="size-8" fallbackClassName="text-[11px]" />
                  <div className={`max-w-[80%] rounded-lg border px-3 py-2.5 shadow-xs ${mine ? 'rounded-br-sm border-primary/20 bg-primary-soft' : 'rounded-bl-sm bg-card'}`}>
                    <div className="flex items-center gap-2 text-xs text-muted-foreground">
                      <span className="font-medium text-foreground">{mine ? 'You' : m.senderName}</span>
                      {m.senderRole && m.senderRole !== 'student' && <Badge variant="outline" className="h-4 px-1 text-[10px] capitalize">{m.senderRole === 'faculty' ? 'teacher' : m.senderRole}</Badge>}
                      <span>{fmtDate(m.createdAt)}</span>
                      {!m.deleted && (mine || manager) && <button className="-my-1 ml-auto flex size-7 items-center justify-center rounded-md hover:bg-muted hover:text-danger sm:opacity-0 sm:transition-opacity sm:group-hover/msg:opacity-100 sm:focus:opacity-100" aria-label="Remove message" onClick={() => removeMessage(m._id)}><Trash2 className="size-3.5" /></button>}
                    </div>
                    {m.deleted ? <p className="mt-1 text-sm italic text-muted-foreground">Message removed</p> : (
                      <>
                        {m.text && <p className="mt-1 whitespace-pre-wrap break-words text-sm">{m.text}</p>}
                        {m.attachmentUrl && <Attachment m={m} />}
                      </>
                    )}
                  </div>
                </div>
              )
            })}
            <div ref={end} />
          </div>
          {canPost ? (
            <form onSubmit={post} className="mt-3 space-y-2 border-t pt-3">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} rows={2}
                onKeyDown={(e) => { if (e.key === 'Enter' && !e.shiftKey) { e.preventDefault(); e.currentTarget.form.requestSubmit() } }}
                placeholder={group.kind === 'class' ? 'Write a message (Enter to send, Shift+Enter for a new line)' : 'Write an announcement'} aria-label="Message" />
              <div className="flex items-center gap-2">
                <input ref={fileInput} type="file" className="hidden" id={`f-${group._id}`} onChange={(e) => setFile(e.target.files[0] || null)} />
                <Button type="button" variant="outline" size="sm" onClick={() => fileInput.current?.click()}><Paperclip /> {file ? 'Change file' : 'Attach file'}</Button>
                {file && <span className="min-w-0 flex-1 truncate text-xs text-muted-foreground">{file.name} ({Math.ceil(file.size / 1024)} KB)</span>}
                <Button type="submit" className="ml-auto" disabled={busy || (!text.trim() && !file)}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Send</Button>
              </div>
            </form>
          ) : <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Only administrators and group managers can post here.</p>}
        </CardContent>
      </Card>
      <Card className="h-fit">
        <CardHeader className="pb-2"><CardTitle className="flex items-center gap-2 text-base"><Users className="size-4" /> Members ({group.members.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {group.members.map((m) => {
            const isMgr = group.managers.some((x) => x._id === m._id) || (group.kind === 'class' && group.class?.faculty === m._id)
            return (
              <div key={m._id} className="flex items-center justify-between gap-2">
                <span className="flex min-w-0 items-center gap-2"><UserAvatar user={m} className="size-8" fallbackClassName="text-[11px]" /><span className="truncate">{m.name || m.email}{isMgr && <span className="text-xs text-primary"> · {group.kind === 'class' ? 'teacher' : 'manager'}</span>}</span></span>
                {canManageMembers && m._id !== user._id && !(group.kind === 'class' && isMgr) && (
                  <span className="flex">
                    {group.kind === 'faculty' && !isMgr && <Button variant="ghost" size="sm" onClick={() => makeManager(m._id)}>Manager</Button>}
                    <Button variant="ghost" size="icon" aria-label={`Remove ${m.name}`} onClick={() => removeMember(m._id)}><UserMinus /></Button>
                  </span>
                )}
              </div>
            )
          })}
          {canManageMembers && candidates.length > 0 && (
            <select className={sel + ' mt-2'} value="" onChange={(e) => e.target.value && addMember(e.target.value)} aria-label="Add member">
              <option value="">+ Add {group.kind === 'class' ? 'student' : 'faculty member'}</option>
              {candidates.map((c) => <option key={c._id} value={c._id}>{c.label}</option>)}
            </select>
          )}
          {user.role === 'student' && <Button variant="outline" size="sm" className="mt-3 w-full" onClick={() => window.confirm('Leave this group?') && leave()}><LogOut /> Leave group</Button>}
        </CardContent>
      </Card>
    </div>
  )
}

export default function Groups() {
  const { user } = useAuth()
  const isAdmin = user.role === 'admin'
  const [params, setParams] = useSearchParams()
  const { data, loading, error, reload } = useApi('/groups')
  const faculty = useApi(isAdmin ? '/admin/users?role=faculty&status=active' : null, { skip: !isAdmin })
  const selected = params.get('g')
  const select = (id) => setParams(id ? { g: id } : {}, { replace: true })
  const current = data?.find((g) => g._id === selected) || data?.[0]
  const classGroups = (data || []).filter((g) => g.kind === 'class')
  const facultyGroups = (data || []).filter((g) => g.kind !== 'class')

  const subtitle = user.role === 'student'
    ? 'Private groups for your classes. Chat with classmates and your teacher, share and download files.'
    : user.role === 'faculty'
      ? 'Create groups for your classes and stay in touch with students. Faculty groups carry official announcements.'
      : 'Institutional faculty groups and every class group.'

  const chip = (g) => (
    <Button key={g._id} variant={current?._id === g._id ? 'default' : 'outline'} size="sm" onClick={() => select(g._id)}>{g.name}</Button>
  )
  return (
    <div>
      <PageHeader title={user.role === 'student' ? 'Class groups' : 'Groups'} subtitle={subtitle}>
        <div className="flex flex-wrap gap-2">
          {user.role === 'faculty' && <NewClassGroup onCreated={reload} />}
          {isAdmin && <NewFacultyGroup faculty={faculty.data || []} onCreated={reload} />}
        </div>
      </PageHeader>
      {user.role === 'student' && <Discover onJoined={(id) => { reload(); select(id) }} />}
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.length ? (
        <Empty icon={MessagesSquare} title="No groups yet" text={
          user.role === 'student' ? 'When your teacher adds you to a group, or opens one you can join, it appears here.'
            : user.role === 'faculty' ? 'Create a group for one of your classes to start a discussion.'
              : 'Create a department or campus group and add faculty.'} />
      ) : (
        <div className="space-y-4">
          {facultyGroups.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium uppercase text-muted-foreground">Faculty</span>{facultyGroups.map(chip)}</div>}
          {classGroups.length > 0 && <div className="flex flex-wrap items-center gap-2"><span className="text-xs font-medium uppercase text-muted-foreground">Classes</span>{classGroups.map(chip)}</div>}
          {current && <GroupView key={current._id} group={current} faculty={faculty.data || []} onChanged={reload} />}
        </div>
      )}
    </div>
  )
}
