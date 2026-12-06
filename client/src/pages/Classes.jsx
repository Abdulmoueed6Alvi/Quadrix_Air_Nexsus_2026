import { useState } from 'react'
import { Link } from 'react-router-dom'
import { BookOpen, Plus, LogIn, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Badge } from '@/components/ui/badge'
import { Empty, ErrorBox, Loading, PageHeader } from '@/components/common'

export function ClassGrid({ classes }) {
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {classes.map((c) => (
        <Link key={c._id} to={`/classes/${c._id}`} className="group">
          <Card className="h-full transition-shadow group-hover:shadow-md">
            <CardHeader>
              <div className="flex items-start justify-between gap-2">
                <CardTitle className="text-lg">{c.title}</CardTitle>
                {c.code && <Badge variant="outline" className="font-mono">{c.code}</Badge>}
              </div>
              <CardDescription>{[c.course, c.section && `Section ${c.section}`].filter(Boolean).join(' · ') || 'Class'}</CardDescription>
            </CardHeader>
            <CardContent className="text-sm text-muted-foreground">
              <p>{c.schedule || 'No schedule set'}</p>
              <p className="mt-1">Faculty: {c.faculty?.name || c.faculty?.email}</p>
            </CardContent>
          </Card>
        </Link>
      ))}
    </div>
  )
}

export function JoinClassDialog({ onJoined }) {
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [busy, setBusy] = useState(false)
  async function join(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const { data } = await api.post('/classes/join', { code })
      toast.success(`Joined ${data.title}`)
      setOpen(false)
      setCode('')
      onJoined?.()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><LogIn /> Join a class</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Join a class</DialogTitle></DialogHeader>
        <form onSubmit={join} className="space-y-4">
          <div className="space-y-2">
            <Label htmlFor="code">Class code from your teacher</Label>
            <Input id="code" required value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} placeholder="e.g. 4F9A2C" className="font-mono uppercase" />
          </div>
          <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Join</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

function NewClassDialog({ onCreated }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ title: '', course: '', section: '', schedule: '' })
  const [busy, setBusy] = useState(false)
  const field = (k, label, ph) => (
    <div className="space-y-2">
      <Label htmlFor={k}>{label}</Label>
      <Input id={k} value={f[k]} placeholder={ph} required={k === 'title'} onChange={(e) => setF({ ...f, [k]: e.target.value })} />
    </div>
  )
  async function create(e) {
    e.preventDefault()
    setBusy(true)
    try {
      const { data } = await api.post('/classes', f)
      toast.success(`Class created. Join code: ${data.code}`)
      setOpen(false)
      setF({ title: '', course: '', section: '', schedule: '' })
      onCreated?.()
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><Plus /> New class</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader><DialogTitle>Create a class</DialogTitle></DialogHeader>
        <form onSubmit={create} className="space-y-3">
          {field('title', 'Class title', 'Network Security')}
          <div className="grid grid-cols-2 gap-3">{field('course', 'Course code', 'CY-301')}{field('section', 'Section', 'A')}</div>
          {field('schedule', 'Schedule', 'Mon & Wed, 10:00-11:30')}
          <DialogFooter><Button type="submit" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Create</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function Classes() {
  const { user } = useAuth()
  const { data, loading, error, reload } = useApi('/classes')
  return (
    <div>
      <PageHeader title={user.role === 'admin' ? 'All classes' : 'My classes'} subtitle={user.role === 'faculty' ? 'Classes you teach. Share the code with students.' : user.role === 'student' ? 'Classes you are enrolled in.' : 'Every class on the platform.'}>
        {user.role === 'faculty' && <NewClassDialog onCreated={reload} />}
        {user.role === 'student' && <JoinClassDialog onJoined={reload} />}
      </PageHeader>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : data?.length ? <ClassGrid classes={data} /> : (
        <Empty icon={BookOpen} title="No classes yet" text={user.role === 'faculty' ? 'Create your first class to get a join code.' : user.role === 'student' ? 'Ask your teacher for the class code and join.' : 'Faculty have not created classes yet.'} />
      )}
    </div>
  )
}
