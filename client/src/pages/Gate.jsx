// Screens shown between "signed in to Firebase" and "can use the app".
import { useState } from 'react'
import { sendEmailVerification } from 'firebase/auth'
import { Loader2, MailCheck, ShieldAlert, UserPlus } from 'lucide-react'
import { toast } from 'sonner'
import { auth } from '@/firebase'
import { api, errMsg } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Logo } from '@/components/common'
import { usePrefs } from '@/lib/prefs'
import { PORTALS } from './Login'

function Shell({ icon: Icon, title, text, children }) {
  const { logout, fbUser } = useAuth()
  const { university } = usePrefs()
  const portal = PORTALS[localStorage.getItem('uvc-portal')] || PORTALS.student
  return (
    <div className="relative isolate flex min-h-screen flex-col items-center justify-center gap-5 overflow-hidden p-6">
      <div className="aurora -z-10" aria-hidden="true" />
      <div className="flex items-center gap-3">
        <Logo className="size-11" />
        <div className="leading-tight"><p className="font-display font-bold">Unified Virtual Campus</p><p className="text-xs text-muted-foreground">{university.name} · {portal.title}</p></div>
      </div>
      <Card className="rise-in w-full max-w-md shadow-lg">
        <CardHeader>
          <span className="mb-2 flex size-12 items-center justify-center rounded-lg bg-primary-soft text-primary"><Icon className="size-6" /></span>
          <CardTitle className="font-display text-xl">{title}</CardTitle>
          <CardDescription>{text}</CardDescription>
        </CardHeader>
        <CardContent className="space-y-3">
          {children}
          <p className="text-xs text-muted-foreground">Signed in as {fbUser?.email}</p>
          <Button variant="ghost" className="w-full" onClick={logout}>Sign out</Button>
        </CardContent>
      </Card>
    </div>
  )
}

export function VerifyEmail() {
  const { refresh } = useAuth()
  const [busy, setBusy] = useState(false)
  return (
    <Shell icon={MailCheck} title="Verify your email" text="We sent a verification link to your email. Open it, then come back and continue.">
      <Button className="w-full" disabled={busy} onClick={async () => { setBusy(true); await refresh(); setBusy(false) }}>
        {busy && <Loader2 className="animate-spin" />} I have verified, continue
      </Button>
      <Button variant="outline" className="w-full" onClick={async () => {
        try { await sendEmailVerification(auth.currentUser); toast.success('Verification email sent again') } catch { toast.error('Please wait a minute before trying again') }
      }}>Resend email</Button>
    </Shell>
  )
}

export function Register() {
  const { refresh, fbUser } = useAuth()
  const [name, setName] = useState(fbUser?.displayName || '')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  async function submit(e) {
    e.preventDefault()
    setBusy(true)
    setError('')
    try {
      await api.post('/auth/register', { name })
      await refresh()
    } catch (err) {
      setError(errMsg(err))
    } finally {
      setBusy(false)
    }
  }
  return (
    <Shell icon={UserPlus} title="Complete your profile" text="Your role (student or faculty) is decided by your university email domain or your admin's invitation.">
      <form onSubmit={submit} className="space-y-3">
        <div className="space-y-2">
          <Label htmlFor="name">Full name</Label>
          <Input id="name" required minLength={2} value={name} onChange={(e) => setName(e.target.value)} />
        </div>
        {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
        <Button type="submit" className="w-full" disabled={busy}>{busy && <Loader2 className="animate-spin" />} Continue</Button>
      </form>
    </Shell>
  )
}

export function Blocked({ status }) {
  const { refresh } = useAuth()
  const text = status === 'pending'
    ? 'Your faculty account is waiting for administrator approval. You will get access once it is approved.'
    : 'Your account has been suspended by the university administrator. Contact the administration office.'
  return (
    <Shell icon={ShieldAlert} title={status === 'pending' ? 'Waiting for approval' : 'Account suspended'} text={text}>
      <Button variant="outline" className="w-full" onClick={refresh}>Check again</Button>
    </Shell>
  )
}
