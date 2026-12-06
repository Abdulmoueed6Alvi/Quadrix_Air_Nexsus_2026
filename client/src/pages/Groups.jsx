import { useEffect, useRef, useState } from 'react'
import { Loader2, MessagesSquare, Paperclip, Plus, Send, UserMinus } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg, fmtDate, uploadFile } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { socket } from '@/lib/socket'
import { connectSocket } from '@/lib/webrtc'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'
import { Empty, ErrorBox, Loading, PageHeader } from '@/components/common'

function NewGroup({ faculty, onCreated }) {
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
      <DialogTrigger asChild><Button><Plus /> New group</Button></DialogTrigger>
      <DialogContent className="max-h-[90vh] overflow-y-auto">
        <DialogHeader><DialogTitle>Create a faculty group</DialogTitle></DialogHeader>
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

function GroupView({ group, isAdmin, faculty, onChanged }) {
  const { user } = useAuth()
  const { data: messages, setData, loading } = useApi(`/groups/${group._id}/messages`)
  const [text, setText] = useState('')
  const [file, setFile] = useState(null)
  const [busy, setBusy] = useState(false)
  const end = useRef(null)
  const canPost = isAdmin || group.managers.some((m) => m._id === user._id)

  useEffect(() => { end.current?.scrollIntoView() }, [messages])
  useEffect(() => {
    let alive = true
    const onMsg = (m) => { if (m.group === group._id) setData((l) => [...(l || []), m]) }
    connectSocket().then(() => { if (alive) { socket.emit('group:join', { groupId: group._id }); socket.on('group:message', onMsg) } }).catch(() => {})
    return () => { alive = false; socket.off('group:message', onMsg) }
  }, [group._id, setData])

  async function post(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const body = { text: text || undefined }
      if (file) { body.attachmentUrl = await uploadFile(file); body.attachmentName = file.name }
      await api.post(`/groups/${group._id}/messages`, body)
      setText(''); setFile(null); e.target.reset()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  async function addMember(userId) {
    try { await api.post(`/groups/${group._id}/members`, { userId }); onChanged() } catch (err) { toast.error(errMsg(err)) }
  }
  async function removeMember(userId) {
    try { await api.delete(`/groups/${group._id}/members/${userId}`); onChanged() } catch (err) { toast.error(errMsg(err)) }
  }
  async function makeManager(userId) {
    try { await api.post(`/groups/${group._id}/managers`, { userId }); toast.success('Manager added'); onChanged() } catch (err) { toast.error(errMsg(err)) }
  }
  const notMembers = faculty.filter((f) => !group.members.some((m) => m._id === f._id))

  return (
    <div className="grid gap-4 lg:grid-cols-[1fr_280px]">
      <Card className="flex h-[70vh] flex-col">
        <CardHeader><CardTitle>{group.name}</CardTitle><CardDescription>{group.description || 'Faculty announcements'}</CardDescription></CardHeader>
        <CardContent className="flex min-h-0 flex-1 flex-col">
          <div className="flex-1 space-y-3 overflow-y-auto pr-1">
            {loading ? <Loading /> : !messages?.length ? <p className="text-sm text-muted-foreground">No announcements yet.</p> : messages.map((m) => (
              <div key={m._id} className="rounded-lg border p-3">
                <div className="flex justify-between text-xs text-muted-foreground"><span className="font-medium text-foreground">{m.senderName}</span><span>{fmtDate(m.createdAt)}</span></div>
                {m.text && <p className="mt-1 whitespace-pre-wrap text-sm">{m.text}</p>}
                {m.attachmentUrl && <a className="mt-2 inline-flex items-center gap-1 text-sm text-primary underline" href={m.attachmentUrl} target="_blank" rel="noreferrer"><Paperclip className="size-3.5" /> {m.attachmentName || 'Attachment'}</a>}
              </div>
            ))}
            <div ref={end} />
          </div>
          {canPost ? (
            <form onSubmit={post} className="mt-3 space-y-2 border-t pt-3">
              <Textarea value={text} onChange={(e) => setText(e.target.value)} placeholder="Write an announcement, notice or instruction" aria-label="Announcement" />
              <div className="flex gap-2">
                <Input type="file" onChange={(e) => setFile(e.target.files[0])} aria-label="Attach document" />
                <Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Send />} Post</Button>
              </div>
            </form>
          ) : <p className="mt-3 border-t pt-3 text-xs text-muted-foreground">Only administrators and group managers can post here.</p>}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Members ({group.members.length})</CardTitle></CardHeader>
        <CardContent className="space-y-2 text-sm">
          {group.members.map((m) => (
            <div key={m._id} className="flex items-center justify-between gap-2">
              <span className="truncate">{m.name}{group.managers.some((x) => x._id === m._id) && <span className="text-xs text-primary"> · manager</span>}</span>
              {isAdmin && (
                <span className="flex">
                  {!group.managers.some((x) => x._id === m._id) && <Button variant="ghost" size="sm" onClick={() => makeManager(m._id)}>Manager</Button>}
                  <Button variant="ghost" size="icon" aria-label={`Remove ${m.name}`} onClick={() => removeMember(m._id)}><UserMinus /></Button>
                </span>
              )}
            </div>
          ))}
          {isAdmin && notMembers.length > 0 && (
            <select className="mt-2 w-full rounded-md border bg-background px-2 py-1.5" value="" onChange={(e) => e.target.value && addMember(e.target.value)} aria-label="Add member">
              <option value="">+ Add faculty member</option>
              {notMembers.map((f) => <option key={f._id} value={f._id}>{f.name} ({f.email})</option>)}
            </select>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

export default function Groups() {
  const { user } = useAuth()
  const isAdmin = user.role === 'admin'
  const { data, loading, error, reload } = useApi('/groups')
  const faculty = useApi(isAdmin ? '/admin/users?role=faculty&status=active' : null, { skip: !isAdmin })
  const [selected, setSelected] = useState(null)
  const current = data?.find((g) => g._id === selected) || data?.[0]
  return (
    <div>
      <PageHeader title="Faculty groups" subtitle="Private institutional announcements, separate from class discussions.">
        {isAdmin && <NewGroup faculty={faculty.data || []} onCreated={reload} />}
      </PageHeader>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.length ? <Empty icon={MessagesSquare} title="No groups yet" text={isAdmin ? 'Create a department or campus group and add faculty.' : 'You are not a member of any faculty group yet.'} /> : (
        <div className="space-y-4">
          <div className="flex flex-wrap gap-2">
            {data.map((g) => <Button key={g._id} variant={current?._id === g._id ? 'default' : 'outline'} size="sm" onClick={() => setSelected(g._id)}>{g.name}</Button>)}
          </div>
          {current && <GroupView key={current._id} group={current} isAdmin={isAdmin} faculty={faculty.data || []} onChanged={reload} />}
        </div>
      )}
    </div>
  )
}
