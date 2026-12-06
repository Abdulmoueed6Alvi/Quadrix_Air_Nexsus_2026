import { useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { Camera, Check, CheckCircle2, ClipboardCopy, Clock, Download, Loader2, QrCode, X } from 'lucide-react'
import { QRCodeSVG } from 'qrcode.react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, errMsg } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { attendanceReceipt, reportRef } from '@/lib/pdf'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { PageHeader } from '@/components/common'
import { Field } from './Classes'

const STEPS = ['Scan or enter code', 'Recording', 'Receipt']
function Stepper({ step }) {
  return (
    <ol className="mb-6 flex items-center gap-2" aria-label={`Step ${step + 1} of 3`}>
      {STEPS.map((s, i) => (
        <li key={s} className="flex flex-1 items-center gap-2">
          <span className={cn('flex size-8 shrink-0 items-center justify-center rounded-full text-sm font-bold', i < step ? 'bg-success text-white' : i === step ? 'bg-primary text-primary-foreground' : 'bg-muted text-muted-foreground')}>{i < step ? <Check className="size-4" /> : i + 1}</span>
          <span className={cn('hidden text-sm font-medium sm:block', i === step ? 'text-foreground' : 'text-muted-foreground')}>{s}</span>
          {i < STEPS.length - 1 && <span className={cn('h-0.5 flex-1 rounded', i < step ? 'bg-success' : 'bg-border')} />}
        </li>
      ))}
    </ol>
  )
}

// Student lands here by scanning the QR code with the phone camera (/attend/<token>), or types the code.
export default function Attend() {
  const { token } = useParams()
  const { user } = useAuth()
  const { t } = usePrefs()
  const [code, setCode] = useState('')
  const [state, setState] = useState({ status: token ? 'working' : 'idle', error: '' })
  const [receipt, setReceipt] = useState(null)
  const sent = useRef(false)

  async function mark(tok) {
    const clean = tok.trim().replace(/\s+/g, '')
    if (clean.length < 6) return setState({ status: 'idle', error: 'Type the full code shown under the QR (at least 6 characters).' })
    setState({ status: 'working', error: '' })
    try {
      const { data } = await api.post('/attendance/mark', { token: clean })
      setReceipt({ ...data, ref: reportRef('ATT') })
      setState({ status: 'ok', error: '' })
    } catch (e) {
      const msg = e?.response?.status === 410 ? 'This code has expired. The code changes every 60 seconds, so scan the one on the screen now.' : errMsg(e)
      setState({ status: 'idle', error: msg })
    }
  }
  useEffect(() => { if (token && !sent.current) { sent.current = true; mark(token) } }, [token]) // eslint-disable-line react-hooks/exhaustive-deps

  const step = state.status === 'ok' ? 2 : state.status === 'working' ? 1 : 0
  const late = receipt?.status === 'late'
  const details = receipt && `Attendance ${receipt.status} · ${receipt.className} · ${receipt.sessionTitle || ''} · ${new Date(receipt.at).toLocaleString()} · ref ${receipt.ref}`

  return (
    <div className="mx-auto max-w-xl">
      <PageHeader title={t('page.attend')} subtitle={t('page.attendSub')} crumbs={[{ label: t('nav.dashboard'), to: '/' }, { label: t('nav.attend') }]} />
      <Stepper step={step} />

      {state.status === 'ok' ? (
        <div className="rise-in">
          <div className="token-paper overflow-hidden">
            <div className="px-6 pt-6 text-center">
              <CheckCircle2 className={cn('mx-auto mb-2 size-12', late ? 'text-warning' : 'text-success')} />
              <h2 className="text-2xl font-bold">{late ? 'Marked late' : 'You are marked present'}</h2>
              <p className="text-muted-foreground">{receipt.className}{receipt.sessionTitle && ` · ${receipt.sessionTitle}`}</p>
              {late && <p className="mx-auto mt-3 flex max-w-sm items-center justify-center gap-1.5 rounded-md bg-warning-soft p-2 text-sm text-warning-ink"><Clock className="size-4" /> You scanned more than 10 minutes after the class started.</p>}
            </div>
            <dl className="grid grid-cols-2 gap-4 px-6 py-5 text-sm">
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Reference</dt><dd className="font-mono text-base font-bold">{receipt.ref}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Status</dt><dd className={cn('text-base font-bold capitalize', late ? 'text-warning-ink' : 'text-success-ink')}>{receipt.status}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Name</dt><dd className="font-semibold">{user.name}</dd></div>
              <div><dt className="text-xs font-semibold uppercase tracking-wider text-muted-foreground">Recorded</dt><dd className="font-semibold">{new Date(receipt.at).toLocaleString([], { dateStyle: 'medium', timeStyle: 'short' })}</dd></div>
            </dl>
            <div className="token-perf" />
            <div className="flex items-center gap-4 px-6 pb-6 pt-2">
              <div className="rounded-md border bg-white p-1.5"><QRCodeSVG value={receipt.ref} size={64} /></div>
              <p className="text-xs text-muted-foreground">Keep this receipt. If your record looks wrong, show the reference number to your teacher.</p>
            </div>
          </div>
          <div className="mt-4 grid gap-2 sm:grid-cols-3">
            <Button onClick={() => attendanceReceipt({ ...receipt, name: user.name, email: user.email, status: late ? 'Late' : 'Present' })}><Download /> {t('btn.downloadPdf')}</Button>
            <Button variant="outline" onClick={() => { navigator.clipboard.writeText(details); toast.success('Details copied') }}><ClipboardCopy /> {t('btn.copyDetails')}</Button>
            <Button asChild variant="ghost"><Link to="/">Back to dashboard</Link></Button>
          </div>
        </div>
      ) : (
        <div className="rounded-xl border bg-card p-6">
          <div className="mb-5 flex items-start gap-3 rounded-lg bg-primary-soft p-4 text-sm">
            <Camera className="mt-0.5 size-5 shrink-0 text-primary" />
            <p><b>Fastest way:</b> open your phone camera and point it at the QR code on the class screen. Tap the link that appears and your attendance is recorded.</p>
          </div>
          <form onSubmit={(e) => { e.preventDefault(); mark(code) }} className="space-y-4" noValidate>
            <Field id="code" label="Or type the code under the QR" required error={state.error} hint="The code changes every 60 seconds.">
              <Input id="code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. Qm3xT9aLkP2w" className="h-12 font-mono text-base" autoComplete="off" aria-invalid={!!state.error} aria-describedby={state.error ? 'code-err' : undefined} />
            </Field>
            <Button type="submit" size="lg" className="w-full" disabled={state.status === 'working'}>{state.status === 'working' ? <Loader2 className="animate-spin" /> : <QrCode />} {state.status === 'working' ? 'Recording your attendance' : t('btn.markAttendance')}</Button>
          </form>
          <p className="mt-4 text-[13px] text-muted-foreground">{t('rule.late')} QR attendance records your scan; it is not identity verification.</p>
          {state.error && token && <p className="mt-2 flex items-center gap-1 text-[13px] text-muted-foreground"><X className="size-3.5" /> The link you opened did not work. Type the current code above instead.</p>}
        </div>
      )}
    </div>
  )
}
