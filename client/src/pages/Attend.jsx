import { useEffect, useRef, useState } from 'react'
import { useNavigate, useParams } from 'react-router-dom'
import { CheckCircle2, Loader2, QrCode, XCircle } from 'lucide-react'
import { api, errMsg } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

// Student lands here by scanning the QR code with the phone camera (/attend/<token>),
// or types the code shown under the QR.
export default function Attend() {
  const { token } = useParams()
  const nav = useNavigate()
  const [code, setCode] = useState('')
  const [state, setState] = useState({ status: token ? 'working' : 'idle', text: '' })
  const sent = useRef(false)

  async function mark(t) {
    setState({ status: 'working', text: '' })
    try {
      const { data } = await api.post('/attendance/mark', { token: t.trim() })
      setState({ status: 'ok', text: `Attendance recorded for ${data.className}.` })
    } catch (e) {
      setState({ status: 'error', text: errMsg(e) })
    }
  }
  useEffect(() => {
    if (token && !sent.current) { sent.current = true; mark(token) }
  }, [token])

  return (
    <div className="mx-auto max-w-md pt-6">
      <Card>
        <CardHeader>
          <QrCode className="mb-2 size-10 text-primary" />
          <CardTitle>Mark attendance</CardTitle>
          <CardDescription>Scan the QR code shown by your teacher with your phone camera, or type the code below it.</CardDescription>
        </CardHeader>
        <CardContent className="space-y-4">
          {state.status === 'working' && <p className="flex items-center gap-2 text-muted-foreground"><Loader2 className="size-4 animate-spin" /> Recording…</p>}
          {state.status === 'ok' && <p className="flex items-center gap-2 font-medium text-emerald-600"><CheckCircle2 /> {state.text}</p>}
          {state.status === 'error' && <p role="alert" className="flex items-center gap-2 text-destructive"><XCircle /> {state.text}</p>}
          {(state.status !== 'ok') && (
            <form onSubmit={(e) => { e.preventDefault(); mark(code) }} className="space-y-3">
              <div className="space-y-2">
                <Label htmlFor="code">Attendance code</Label>
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="Code under the QR" className="font-mono" required />
              </div>
              <Button type="submit" className="w-full" disabled={state.status === 'working'}>Submit</Button>
            </form>
          )}
          {state.status === 'ok' && <Button variant="outline" className="w-full" onClick={() => nav('/')}>Back to dashboard</Button>}
          <p className="text-xs text-muted-foreground">QR attendance records that you submitted during the class window. It is not identity or presence verification.</p>
        </CardContent>
      </Card>
    </div>
  )
}
