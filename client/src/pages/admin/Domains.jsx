import { useState } from 'react'
import { Globe, Plus, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { ErrorBox, Loading, PageHeader } from '@/components/common'

function DomainList({ type, list, reload }) {
  const [domain, setDomain] = useState('')
  async function add(e) {
    e.preventDefault()
    try { await api.post('/admin/domains', { type, domain }); setDomain(''); toast.success('Domain added'); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  async function toggle(d) {
    try { await api.patch(`/admin/domains/${d._id}`, { enabled: !d.enabled }); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  async function remove(d) {
    if (!window.confirm(`Remove @${d.domain}?`)) return
    try { await api.delete(`/admin/domains/${d._id}`); reload() } catch (err) { toast.error(errMsg(err)) }
  }
  return (
    <Card>
      <CardHeader>
        <CardTitle className="capitalize">{type} domains</CardTitle>
        <CardDescription>{type === 'student' ? 'Students who register with these domains become students.' : 'Faculty who register with these domains wait for your approval.'}</CardDescription>
      </CardHeader>
      <CardContent className="space-y-3">
        <form onSubmit={add} className="flex gap-2">
          <Input required placeholder={type === 'student' ? 'student.example.edu' : 'example.edu'} value={domain} onChange={(e) => setDomain(e.target.value)} aria-label={`New ${type} domain`} />
          <Button type="submit"><Plus /> Add</Button>
        </form>
        {list.length === 0 ? <p className="text-sm text-muted-foreground">No {type} domains yet.</p> : list.map((d) => (
          <div key={d._id} className="flex items-center justify-between rounded-lg border p-3">
            <span className={`font-mono text-sm ${d.enabled ? '' : 'text-muted-foreground line-through'}`}>@{d.domain}</span>
            <div className="flex items-center gap-2">
              <Switch checked={d.enabled} onCheckedChange={() => toggle(d)} aria-label={`Enable @${d.domain}`} />
              <Button variant="ghost" size="icon" aria-label={`Delete @${d.domain}`} onClick={() => remove(d)}><Trash2 /></Button>
            </div>
          </div>
        ))}
      </CardContent>
    </Card>
  )
}

export default function AdminDomains() {
  const { data, loading, error, reload } = useApi('/admin/domains')
  return (
    <div>
      <PageHeader title="Approved email domains" subtitle="Set separately for students and faculty. Checked on the server at registration." />
      <div className="mb-4 flex items-start gap-2 rounded-lg border bg-muted/40 p-3 text-sm text-muted-foreground">
        <Globe className="mt-0.5 size-4 shrink-0" />
        A matching domain only shows the email belongs to an allowed domain. It does not prove current enrollment or employment, so faculty also need approval, or you can invite users directly.
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : (
        <div className="grid gap-4 md:grid-cols-2">
          <DomainList type="student" list={data.filter((d) => d.type === 'student')} reload={reload} />
          <DomainList type="faculty" list={data.filter((d) => d.type === 'faculty')} reload={reload} />
        </div>
      )}
    </div>
  )
}
