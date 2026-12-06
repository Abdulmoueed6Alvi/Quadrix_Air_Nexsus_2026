import { useState } from 'react'
import { Flag, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Textarea } from '@/components/ui/textarea'

const reasons = ['Disruptive conduct', 'Misuse of classroom interaction', 'Repeated policy violations', 'Offensive language']

// Teacher reports a student, or one message (message text is preserved as evidence on the server).
export default function ReportDialog({ classId, sessionId, student, message, trigger }) {
  const [open, setOpen] = useState(false)
  const [reason, setReason] = useState(reasons[0])
  const [description, setDescription] = useState('')
  const [busy, setBusy] = useState(false)
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    try {
      await api.post('/reports', {
        type: message ? 'message' : 'student', classId, sessionId,
        studentId: student.id, messageId: message?._id, reason, description,
      })
      toast.success('Report submitted for admin review')
      setOpen(false)
      setDescription('')
    } catch (err) { toast.error(errMsg(err)) } finally { setBusy(false) }
  }
  return (
    <Dialog open={open} onOpenChange={setOpen}>
      <DialogTrigger asChild>{trigger || <Button variant="ghost" size="sm"><Flag /> Report</Button>}</DialogTrigger>
      <DialogContent>
        <DialogHeader>
          <DialogTitle>{message ? 'Report this message' : `Report ${student.name}`}</DialogTitle>
          <DialogDescription>Reports go to an authorized administrator. A report is an allegation for review, not a finding.</DialogDescription>
        </DialogHeader>
        {message && <blockquote className="rounded-md border-l-4 bg-muted p-3 text-sm">“{message.text}” <span className="block text-xs text-muted-foreground">by {student.name}</span></blockquote>}
        <form onSubmit={submit} className="space-y-3">
          <div className="space-y-2">
            <Label htmlFor="reason">Reason</Label>
            <Input id="reason" list="reason-list" required minLength={3} value={reason} onChange={(e) => setReason(e.target.value)} />
            <datalist id="reason-list">{reasons.map((r) => <option key={r} value={r} />)}</datalist>
          </div>
          <div className="space-y-2">
            <Label htmlFor="desc">Factual description</Label>
            <Textarea id="desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="What happened, when, and any context." />
          </div>
          <DialogFooter><Button type="submit" variant="destructive" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Submit report</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
