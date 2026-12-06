import { useState } from 'react'
import { useSearchParams } from 'react-router-dom'
import { Search, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg, fmtDate } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ErrorBox, Loading, NoResults, PageHeader, StatusBadge, UserAvatar } from '@/components/common'

const sel = 'h-11 rounded-md border bg-card px-3 text-sm focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-ring'

function InviteDialog({ onDone }) {
  const [open, setOpen] = useState(false)
  const [f, setF] = useState({ email: '', name: '', role: 'faculty', department: '', campus: '' })
  async function submit(e) {
    e.preventDefault()
    try {
      await api.post('/admin/users', Object.fromEntries(Object.entries(f).filter(([, v]) => v)))
      toast.success('User added. They get this role when they sign up with this email.')
      setOpen(false); setF({ email: '', name: '', role: 'faculty', department: '', campus: '' }); onDone()
    } catch (err) { toast.error(errMsg(err)) }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild><Button><UserPlus /> Add / invite user</Button></DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>Add a user</DialogTitle>
          <DialogDescription>Invited users skip the domain check and are active after they verify their email.</DialogDescription>
        </DialogHeader>
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-2"><Label htmlFor="ie">Email</Label><Input id="ie" type="email" required value={f.email} onChange={(e) => setF({ ...f, email: e.target.value })} /></div>
          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-2"><Label htmlFor="in">Name</Label><Input id="in" value={f.name} onChange={(e) => setF({ ...f, name: e.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="ir">Role</Label>
              <select id="ir" className={sel + ' w-full'} value={f.role} onChange={(e) => setF({ ...f, role: e.target.value })}>
                <option value="faculty">Teacher</option><option value="student">Student</option><option value="admin">Admin</option>
              </select>
            </div>
            <div className="space-y-2"><Label htmlFor="idp">Department</Label><Input id="idp" value={f.department} onChange={(e) => setF({ ...f, department: e.target.value })} /></div>
            <div className="space-y-2"><Label htmlFor="ic">Campus</Label><Input id="ic" value={f.campus} onChange={(e) => setF({ ...f, campus: e.target.value })} /></div>
          </div>
          <DialogFooter><Button type="submit">Add user</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

export default function AdminUsers() {
  const { user: me } = useAuth()
  const [role, setRole] = useState('')
  const [params] = useSearchParams()
  const [status, setStatus] = useState(params.get('status') || '')
  const [q, setQ] = useState(params.get('q') || '')
  const [dep, setDep] = useState('')
  const [cmp, setCmp] = useState('')
  const qs = new URLSearchParams(Object.entries({ role, status, department: dep, campus: cmp }).filter(([, v]) => v)).toString()
  const { data, loading, error, reload } = useApi('/admin/users' + (qs ? '?' + qs : ''))
  async function update(id, body) {
    try { await api.patch(`/admin/users/${id}`, body); toast.success('User updated'); reload() } catch (e) { toast.error(errMsg(e)) }
  }
  const rows = (data || []).filter((u) => !q || `${u.name} ${u.email} ${u.department || ''} ${u.campus || ''} ${u.studentId || ''}`.toLowerCase().includes(q.toLowerCase()))
  const all = useApi('/admin/users')
  const facets = { deps: [...new Set((all.data || []).map((u) => u.department).filter(Boolean))].sort(), cmps: [...new Set((all.data || []).map((u) => u.campus).filter(Boolean))].sort() }
  return (
    <div>
      <PageHeader title="Users" subtitle="Add users, assign roles and manage account status."><InviteDialog onDone={reload} /></PageHeader>
      <div className="mb-4 flex flex-wrap gap-2">
        <div className="relative w-full sm:w-72"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input placeholder="Name, email, student ID, department" value={q} onChange={(e) => setQ(e.target.value)} className="pl-9" aria-label="Search users" /></div>
        <select className={sel} value={role} onChange={(e) => setRole(e.target.value)} aria-label="Filter by role"><option value="">All roles</option><option value="admin">Admin</option><option value="faculty">Teacher</option><option value="student">Student</option></select>
        <span className="ml-auto self-center text-sm text-muted-foreground" aria-live="polite">{rows.length} {rows.length === 1 ? 'user' : 'users'}</span>
        <select className={sel} value={dep} onChange={(e) => setDep(e.target.value)} aria-label="Filter by department"><option value="">All departments</option>{facets.deps.map((d) => <option key={d}>{d}</option>)}</select>
        <select className={sel} value={cmp} onChange={(e) => setCmp(e.target.value)} aria-label="Filter by campus"><option value="">All campuses</option>{facets.cmps.map((d) => <option key={d}>{d}</option>)}</select>
        <select className={sel} value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status"><option value="">All statuses</option><option value="active">Active</option><option value="pending">Pending</option><option value="invited">Invited</option><option value="suspended">Suspended</option></select>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>User</TableHead><TableHead>Role</TableHead><TableHead>Department / campus</TableHead><TableHead>Status</TableHead><TableHead>Created</TableHead><TableHead className="text-right">Actions</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((u) => (
                <TableRow key={u._id}>
                  <TableCell><div className="flex items-center gap-3"><UserAvatar user={u} className="size-10" /><div className="min-w-0"><p className="font-medium">{u.name || '-'}</p><p className="truncate text-xs text-muted-foreground">{u.studentId ? `${u.studentId} · ` : ''}{u.email}</p></div></div></TableCell>
                  <TableCell>
                    <select className={sel} value={u.role} disabled={u._id === me._id} onChange={(e) => update(u._id, { role: e.target.value })} aria-label={`Role of ${u.email}`}>
                      <option value="admin">Admin</option><option value="faculty">Teacher</option><option value="student">Student</option>
                    </select>
                  </TableCell>
                  <TableCell className="text-sm">{[u.department, u.campus].filter(Boolean).join(' · ') || '-'}</TableCell>
                  <TableCell><StatusBadge status={u.status} /></TableCell>
                  <TableCell className="text-xs">{fmtDate(u.createdAt)}</TableCell>
                  <TableCell className="text-right">
                    {u._id !== me._id && (
                      u.status === 'active'
                        ? <Button size="sm" variant="outline" onClick={() => update(u._id, { status: 'suspended' })}>Suspend</Button>
                        : u.status !== 'invited' && <Button size="sm" onClick={() => update(u._id, { status: 'active' })}>{u.status === 'pending' ? 'Approve' : 'Activate'}</Button>
                    )}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
          {!rows.length && <div className="p-4"><NoResults query={q || status || role} onClear={() => { setQ(''); setStatus(''); setRole('') }} /></div>}
        </CardContent></Card>
      )}
    </div>
  )
}
