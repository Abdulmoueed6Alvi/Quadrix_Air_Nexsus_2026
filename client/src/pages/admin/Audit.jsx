import { useState } from 'react'
import { fmtDate } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { Card, CardContent } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { ErrorBox, Loading, PageHeader } from '@/components/common'

export default function AdminAudit() {
  const { data, loading, error, reload } = useApi('/admin/audit')
  const [q, setQ] = useState('')
  const rows = (data || []).filter((a) => !q || `${a.action} ${a.actorEmail} ${JSON.stringify(a.detail)}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div>
      <PageHeader title="Audit trail" subtitle="Who performed a sensitive action, what changed and when (latest 200)." />
      <Input placeholder="Filter by action, user or detail" value={q} onChange={(e) => setQ(e.target.value)} className="mb-4 max-w-sm" aria-label="Filter audit" />
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>When</TableHead><TableHead>Who</TableHead><TableHead>Action</TableHead><TableHead>Detail</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((a) => (
                <TableRow key={a._id}>
                  <TableCell className="whitespace-nowrap text-xs">{fmtDate(a.createdAt)}</TableCell>
                  <TableCell className="text-sm">{a.actorEmail}</TableCell>
                  <TableCell className="font-mono text-xs">{a.action}</TableCell>
                  <TableCell className="max-w-md truncate font-mono text-xs text-muted-foreground" title={JSON.stringify(a.detail)}>{JSON.stringify(a.detail)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
    </div>
  )
}
