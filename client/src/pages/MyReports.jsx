import { Flag } from 'lucide-react'
import { fmtDate } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Card, CardContent } from '@/components/ui/card'
import { Empty, ErrorBox, Loading, PageHeader, StatusBadge } from '@/components/common'

export default function MyReports() {
  const { data, loading, error, reload } = useApi('/reports/mine')
  return (
    <div>
      <PageHeader title="My reports" subtitle="Reports you submitted and their review status. Reports are allegations for review, not findings." />
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.length ? <Empty icon={Flag} title="No reports" text="You can report a student or a message from the class page or the live class chat." /> : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Type</TableHead><TableHead>Reason</TableHead><TableHead>Submitted</TableHead><TableHead>Status</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.map((r) => (
                <TableRow key={r._id}>
                  <TableCell>{r.reported?.name || r.reported?.email}</TableCell>
                  <TableCell className="capitalize">{r.type}</TableCell>
                  <TableCell>{r.reason}</TableCell>
                  <TableCell>{fmtDate(r.createdAt)}</TableCell>
                  <TableCell><StatusBadge status={r.status} /></TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
    </div>
  )
}
