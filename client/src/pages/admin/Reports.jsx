import { useState } from 'react'
import { Flag, ShieldCheck } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg, fmtDate } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Textarea } from '@/components/ui/textarea'
import { Empty, ErrorBox, Loading, NoResults, PageHeader, StatusBadge } from '@/components/common'
import { SearchBox } from '@/components/RecordFilters'

function ReportDetail({ id, onChanged }) {
  const { data: r, loading, reload } = useApi(`/reports/${id}`)
  const [note, setNote] = useState('')
  async function setStatus(status) {
    try { await api.patch(`/reports/${id}`, { status, note }); setNote(''); toast.success('Report updated'); reload(); onChanged() } catch (e) { toast.error(errMsg(e)) }
  }
  if (loading || !r) return <Loading />
  return (
    <Card>
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-2">
          <CardTitle className="text-lg">{r.type === 'message' ? 'Message report' : 'Student report'}: {r.reported?.name}</CardTitle>
          <StatusBadge status={r.status} />
        </div>
        <p className="text-sm text-muted-foreground">Class {r.class?.title} · reported by {r.reporter?.name} · {fmtDate(r.createdAt)}</p>
      </CardHeader>
      <CardContent className="space-y-4 text-sm">
        <div><p className="font-medium">Reason</p><p>{r.reason}</p></div>
        {r.description && <div><p className="font-medium">Description</p><p className="whitespace-pre-wrap">{r.description}</p></div>}
        {r.evidence?.text && (
          <div className="space-y-2 rounded-lg border bg-muted/40 p-3">
            <p className="flex items-center gap-1 font-medium"><ShieldCheck className="size-4" /> Preserved evidence (exact copy at report time)</p>
            {r.evidence.context?.filter((c) => new Date(c.sentAt) < new Date(r.evidence.sentAt)).map((c, i) => <p key={'b' + i} className="text-muted-foreground"><b>{c.senderName}:</b> {c.text}</p>)}
            <p className="rounded-md border-l-4 border-destructive bg-background p-2"><b>{r.evidence.senderName}:</b> {r.evidence.text} <span className="block text-xs text-muted-foreground">{fmtDate(r.evidence.sentAt)}</span></p>
            {r.evidence.context?.filter((c) => new Date(c.sentAt) > new Date(r.evidence.sentAt)).map((c, i) => <p key={'a' + i} className="text-muted-foreground"><b>{c.senderName}:</b> {c.text}</p>)}
          </div>
        )}
        <div className="space-y-2">
          <Textarea value={note} onChange={(e) => setNote(e.target.value)} placeholder="Review note (recorded in the action history)" aria-label="Review note" />
          <div className="flex flex-wrap gap-2">
            <Button variant="outline" onClick={() => setStatus('under_review')}>Mark under review</Button>
            <Button onClick={() => setStatus('resolved')}>Resolve</Button>
            <Button variant="secondary" onClick={() => setStatus('dismissed')}>Dismiss</Button>
          </div>
        </div>
        <div>
          <p className="font-medium">Action history</p>
          {r.actions.length === 0 ? <p className="text-muted-foreground">No actions yet.</p> : r.actions.map((a, i) => (
            <p key={i} className="text-muted-foreground">{fmtDate(a.at)} · {a.by?.name}: {a.action.replace('status:', 'status → ')}{a.note && ` (“${a.note}”)`}</p>
          ))}
          <p className="mt-2 text-xs text-muted-foreground">Viewed {r.views.length} time(s). Last: {r.views.slice(-3).map((v) => `${v.by?.name} ${fmtDate(v.at)}`).join(', ')}</p>
        </div>
      </CardContent>
    </Card>
  )
}

export default function AdminReports() {
  const [status, setStatus] = useState('')
  const { data, loading, error, reload } = useApi('/reports' + (status ? `?status=${status}` : ''))
  const [selected, setSelected] = useState(null)
  const [q, setQ] = useState('')
  const [cls, setCls] = useState('')
  const classes = [...new Map((data || []).filter((r) => r.class).map((r) => [r.class._id, r.class])).values()]
  const rows = (data || []).filter((r) => (!cls || r.class?._id === cls) && (!q || `${r.reported?.name || ''} ${r.reporter?.name || ''} ${r.reason || ''} ${r.type || ''} ${r.class?.title || ''} ${r.class?.course || ''}`.toLowerCase().includes(q.toLowerCase())))
  return (
    <div>
      <PageHeader title="Reports & moderation" subtitle="Reports are allegations for human review, not automatic findings.">
        <select className="h-10 rounded-md border border-input bg-card px-3 text-sm" value={status} onChange={(e) => setStatus(e.target.value)} aria-label="Filter by status">
          <option value="">All</option><option value="submitted">Submitted</option><option value="under_review">Under review</option><option value="resolved">Resolved</option><option value="dismissed">Dismissed</option>
        </select>
      </PageHeader>
      <div className="mb-4 flex flex-col gap-2 sm:flex-row sm:items-center">
        <SearchBox id="mod-q" className="sm:w-80" value={q} onChange={setQ} placeholder="Student, reason, class or course code" />
        {classes.length > 0 && <select className="h-10 rounded-md border border-input bg-card px-3 text-sm" value={cls} onChange={(e) => setCls(e.target.value)} aria-label="Filter by class"><option value="">All classes</option>{classes.map((c) => <option key={c._id} value={c._id}>{c.title}</option>)}</select>}
        {data?.length > 0 && <span className="text-sm text-muted-foreground sm:ml-auto" aria-live="polite">{rows.length} of {data.length} reports</span>}
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.length ? <Empty icon={Flag} title="No reports" text="Reports from teachers appear here for review." /> : !rows.length ? <NoResults query={q} onClear={() => { setQ(''); setCls('') }} /> : (
        <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
          <div className="space-y-2">
            {rows.map((r) => (
              <button key={r._id} onClick={() => setSelected(r._id)} className={`w-full rounded-lg border p-3 text-left text-sm transition-colors hover:bg-muted ${selected === r._id ? 'border-primary bg-muted' : ''}`}>
                <div className="flex items-center justify-between gap-2"><span className="font-medium">{r.reported?.name}</span><StatusBadge status={r.status} /></div>
                <p className="text-muted-foreground">{r.type} · {r.reason}</p>
                <p className="text-xs text-muted-foreground">{r.class?.title} · {fmtDate(r.createdAt)}</p>
              </button>
            ))}
          </div>
          {selected ? <ReportDetail key={selected} id={selected} onChanged={reload} /> : <Empty title="Select a report" text="Open a report to see details and preserved evidence." />}
        </div>
      )}
    </div>
  )
}
