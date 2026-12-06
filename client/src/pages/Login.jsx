import { useState } from 'react'
import { createUserWithEmailAndPassword, GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth'
import { BookOpenCheck, Eye, EyeOff, FileBarChart, GraduationCap, Languages, Loader2, LogIn, Moon, Presentation, QrCode, ShieldCheck, Sun, UserPlus, Users, Video, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { auth } from '@/firebase'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'
import { Logo } from '@/components/common'
import { Field } from './Classes'

const friendly = (code) => ({
  'auth/invalid-credential': 'That email and password do not match. Check both and try again.',
  'auth/email-already-in-use': 'This email already has an account. Sign in instead.',
  'auth/weak-password': 'Use at least 6 characters for your password.',
  'auth/invalid-email': 'Enter a valid email address, like name@university.edu.',
  'auth/popup-closed-by-user': 'The Google window was closed before signing in.',
  'auth/too-many-requests': 'Too many attempts. Wait a few minutes, then try again.',
  'auth/network-request-failed': 'No internet connection. Check your network and try again.',
}[code] || 'We could not sign you in. Please try again.')

// three separate portals; the role itself is always decided by the server
export const PORTALS = {
  student: { icon: GraduationCap, label: 'Student', title: 'Student portal', text: 'Join live classes, mark attendance with QR, read notes and chat in class groups.', perks: [[Video, 'Join live classes from your timetable'], [QrCode, 'Mark attendance in one scan'], [BookOpenCheck, 'Read and download lecture notes']] },
  faculty: { icon: Presentation, label: 'Teacher', title: 'Teacher portal', text: 'Run live classes, take QR attendance with a 10-minute late rule and export reports.', perks: [[Video, 'Teach live with questions and hand raise'], [QrCode, 'QR attendance that refreshes every 60 seconds'], [FileBarChart, 'Daily, monthly and annual reports']] },
  admin: { icon: ShieldCheck, label: 'Admin', title: 'Admin portal', text: 'Approve faculty, manage email domains, review reports and see campus-wide attendance.', perks: [[Users, 'Approve and manage every account'], [FileBarChart, 'Campus-wide attendance analytics'], [ShieldCheck, 'Moderation with a full audit trail']] },
}

export default function Login() {
  const { t, theme, setTheme, lang, setLang } = usePrefs()
  const [portal, setPortal] = useState(() => localStorage.getItem('uvc-portal') || 'student')
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [show, setShow] = useState(false)
  const [busy, setBusy] = useState(false)
  const [errors, setErrors] = useState({})
  const P = PORTALS[portal]

  const pick = (p) => { setPortal(p); localStorage.setItem('uvc-portal', p); if (p === 'admin') setMode('signin') }
  const vEmail = (v) => (/^\S+@\S+\.\S+$/.test(v.trim()) ? '' : 'Enter a valid email address, like name@university.edu.')
  const vPass = (v) => (v.length >= 6 ? '' : 'Use at least 6 characters.')

  async function submit(e) {
    e.preventDefault()
    const next = { email: vEmail(email), password: vPass(password) }
    setErrors(next)
    if (next.email || next.password) return
    setBusy(true)
    sessionStorage.setItem('uvc-portal-choice', portal)
    try {
      if (mode === 'signup') {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password)
        await sendEmailVerification(user)
        toast.success('Account created. Check your inbox for the verification link.')
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      }
    } catch (err) {
      setErrors({ form: friendly(err.code) })
    } finally { setBusy(false) }
  }
  async function google() {
    setErrors({})
    sessionStorage.setItem('uvc-portal-choice', portal)
    try { await signInWithPopup(auth, new GoogleAuthProvider()) } catch (err) { setErrors({ form: friendly(err.code) }) }
  }
  async function reset() {
    const err = vEmail(email)
    if (err) return setErrors({ email: 'Type your email above first, then choose "Forgot password".' })
    try { await sendPasswordResetEmail(auth, email.trim()); toast.success('Password reset link sent to ' + email.trim()) } catch (e) { setErrors({ form: friendly(e.code) }) }
  }

  return (
    <div className="relative grid min-h-screen lg:grid-cols-[1.1fr_1fr]">
      {/* hero (aurora background only here) */}
      <section className="relative hidden overflow-hidden border-r bg-card lg:flex lg:flex-col lg:justify-between lg:p-12">
        <div className="aurora" aria-hidden="true" />
        <div className="relative flex items-center gap-3"><Logo className="size-11" /><p className="text-lg font-bold" style={{ fontFamily: 'var(--font-heading)' }}>{t('app.name')}</p></div>
        <div className="relative max-w-xl">
          <p className="mb-3 inline-flex h-7 items-center gap-1.5 rounded-full bg-primary-soft px-3 text-xs font-semibold text-primary">For admins, teachers and students</p>
          <h1 className="text-[40px] font-bold leading-[1.15] tracking-tight">{t('login.headline')}</h1>
          <p className="mt-4 text-[17px] leading-relaxed text-muted-foreground">{t('login.sub')}</p>
          <div className="mt-8 grid grid-cols-3 gap-3">
            {Object.entries(PORTALS).map(([k, p]) => (
              <button key={k} onClick={() => pick(k)} className={cn('clay clay-press p-4 text-left', portal === k && 'ring-2 ring-primary')}>
                <p.icon className="mb-2 size-6 text-primary" />
                <p className="font-semibold">{p.title}</p>
                <p className="mt-1 text-xs leading-snug text-muted-foreground">{p.perks[0][1]}</p>
              </button>
            ))}
          </div>
        </div>
        <p className="relative text-sm text-muted-foreground">Passwords are handled by Firebase Authentication. Every request is verified on the server.</p>
      </section>

      {/* sign-in */}
      <section className="flex flex-col p-5 sm:p-8">
        <div className="flex items-center justify-between">
          <div className="flex items-center gap-2 lg:invisible"><Logo className="size-9" /><span className="font-bold" style={{ fontFamily: 'var(--font-heading)' }}>{t('app.name')}</span></div>
          <div className="flex gap-1">
            <Button variant="ghost" onClick={() => setLang(lang === 'en' ? 'ur' : 'en')} aria-label="Switch language between English and Urdu"><Languages /> <span className={lang === 'en' ? 'font-urdu leading-none' : ''}>{t('header.lang')}</span></Button>
            <Button variant="ghost" size="icon" onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')} aria-label={t('header.theme')}>{theme === 'dark' ? <Sun /> : <Moon />}</Button>
          </div>
        </div>
        <div className="mx-auto flex w-full max-w-md flex-1 flex-col justify-center py-8">
          <div role="tablist" aria-label="Choose your portal" className="mb-6 grid grid-cols-3 gap-1 rounded-xl border bg-muted p-1">
            {Object.entries(PORTALS).map(([k, p]) => (
              <button key={k} role="tab" aria-selected={portal === k} onClick={() => pick(k)}
                className={cn('flex h-11 items-center justify-center gap-1.5 rounded-lg text-sm font-semibold transition-all duration-200', portal === k ? 'bg-card text-primary shadow-sm' : 'text-muted-foreground hover:text-foreground')}>
                <p.icon className="size-4" /> {p.label}
              </button>
            ))}
          </div>
          <h2 className="text-[28px] font-bold tracking-tight">{mode === 'signup' ? `Create your ${P.label.toLowerCase()} account` : `Sign in to the ${P.title.toLowerCase()}`}</h2>
          <p className="mt-1 text-[15px] text-muted-foreground">{P.text}</p>
          <ul className="mt-4 space-y-1.5 text-sm lg:hidden">{P.perks.map(([I, s]) => <li key={s} className="flex items-center gap-2"><I className="size-4 text-primary" /> {s}</li>)}</ul>

          <form onSubmit={submit} className="mt-6 space-y-4" noValidate>
            <Field id="email" label={t('login.email')} required error={errors.email}>
              <Input id="email" type="email" autoComplete="email" value={email} onChange={(e) => setEmail(e.target.value)} onBlur={() => email && setErrors((x) => ({ ...x, email: vEmail(email) }))} placeholder="name@university.edu" aria-invalid={!!errors.email} aria-describedby={errors.email ? 'email-err' : undefined} />
            </Field>
            <Field id="password" label={t('login.password')} required error={errors.password} hint={mode === 'signup' ? 'At least 6 characters.' : undefined}>
              <div className="relative">
                <Input id="password" type={show ? 'text' : 'password'} autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} value={password} onChange={(e) => setPassword(e.target.value)} onBlur={() => password && setErrors((x) => ({ ...x, password: vPass(password) }))} className="pr-12" aria-invalid={!!errors.password} aria-describedby={errors.password ? 'password-err' : undefined} />
                <button type="button" onClick={() => setShow(!show)} className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md text-muted-foreground hover:bg-muted" aria-label={show ? 'Hide password' : 'Show password'}>{show ? <EyeOff className="size-4" /> : <Eye className="size-4" />}</button>
              </div>
            </Field>
            {errors.form && <p role="alert" className="flex items-start gap-2 rounded-md border border-danger/30 bg-danger-soft p-3 text-sm text-danger-ink"><X className="mt-0.5 size-4 shrink-0" /> {errors.form}</p>}
            <Button type="submit" size="lg" className="w-full" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : mode === 'signup' ? <UserPlus /> : <LogIn />} {mode === 'signup' ? t('login.signUp') : t('login.signIn')}</Button>
          </form>
          <div className="my-4 flex items-center gap-3 text-xs font-medium text-muted-foreground"><span className="h-px flex-1 bg-border" />OR<span className="h-px flex-1 bg-border" /></div>
          <Button variant="outline" size="lg" className="w-full" onClick={google}>
            <svg viewBox="0 0 24 24" className="size-4" aria-hidden="true"><path fill="currentColor" d="M21.35 11.1H12v2.98h5.35c-.23 1.4-1.66 4.1-5.35 4.1-3.22 0-5.85-2.67-5.85-5.96S8.78 6.26 12 6.26c1.83 0 3.06.78 3.76 1.45l2.56-2.47C16.67 3.7 14.55 2.8 12 2.8 6.92 2.8 2.8 6.92 2.8 12s4.12 9.2 9.2 9.2c5.31 0 8.83-3.73 8.83-8.99 0-.6-.07-1.06-.15-1.51z" /></svg>
            {t('login.google')}
          </Button>
          <div className="mt-5 flex flex-wrap justify-between gap-2 text-sm">
            {portal !== 'admin'
              ? <button className="font-semibold text-primary underline-offset-4 hover:underline" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setErrors({}) }}>{mode === 'signup' ? 'I already have an account' : 'New here? Create an account'}</button>
              : <span className="text-muted-foreground">Admin accounts are set up by the university.</span>}
            {mode === 'signin' && <button className="text-muted-foreground underline-offset-4 hover:text-foreground hover:underline" onClick={reset}>Forgot password?</button>}
          </div>
          <p className="mt-6 rounded-lg bg-muted p-3 text-[13px] text-muted-foreground">Use your official university email. Your portal is confirmed by the university: student and teacher email domains are approved by the admin, and teachers are approved before first use.</p>
        </div>
      </section>
    </div>
  )
}
