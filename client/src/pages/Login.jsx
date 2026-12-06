import { useState } from 'react'
import { createUserWithEmailAndPassword, GoogleAuthProvider, sendEmailVerification, sendPasswordResetEmail, signInWithEmailAndPassword, signInWithPopup } from 'firebase/auth'
import { GraduationCap, Loader2 } from 'lucide-react'
import { toast } from 'sonner'
import { auth } from '@/firebase'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardDescription, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'

const friendly = (code) => ({
  'auth/invalid-credential': 'Wrong email or password.',
  'auth/email-already-in-use': 'This email already has an account. Sign in instead.',
  'auth/weak-password': 'Password must be at least 6 characters.',
  'auth/invalid-email': 'Enter a valid email address.',
  'auth/popup-closed-by-user': 'Google sign-in was closed.',
  'auth/too-many-requests': 'Too many attempts. Try again in a few minutes.',
}[code] || 'Could not sign in. Please try again.')

export default function Login() {
  const [mode, setMode] = useState('signin')
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')

  async function submit(e) {
    e.preventDefault()
    setError('')
    setBusy(true)
    try {
      if (mode === 'signup') {
        const { user } = await createUserWithEmailAndPassword(auth, email.trim(), password)
        await sendEmailVerification(user)
        toast.success('Account created. Check your inbox to verify your email.')
      } else {
        await signInWithEmailAndPassword(auth, email.trim(), password)
      }
    } catch (err) {
      setError(friendly(err.code))
    } finally {
      setBusy(false)
    }
  }

  async function google() {
    setError('')
    try { await signInWithPopup(auth, new GoogleAuthProvider()) } catch (err) { setError(friendly(err.code)) }
  }

  async function reset() {
    if (!email) return setError('Type your email first, then click "Forgot password".')
    try { await sendPasswordResetEmail(auth, email.trim()); toast.success('Password reset email sent.') } catch (err) { setError(friendly(err.code)) }
  }

  return (
    <div className="grid min-h-screen lg:grid-cols-2">
      <div className="hidden flex-col justify-between bg-primary p-10 text-primary-foreground lg:flex">
        <div className="flex items-center gap-2 text-lg font-semibold"><GraduationCap /> Unified Virtual Campus</div>
        <div className="space-y-4">
          <h2 className="text-4xl font-semibold leading-tight">One place for online classes, attendance and learning resources.</h2>
          <ul className="space-y-2 text-primary-foreground/80">
            <li>• Live classrooms with questions and hand raise</li>
            <li>• QR attendance and participation history</li>
            <li>• Class resources, reports and moderation</li>
          </ul>
        </div>
        <p className="text-sm text-primary-foreground/70">For university admins, faculty and students.</p>
      </div>

      <div className="flex items-center justify-center p-6">
        <Card className="w-full max-w-md">
          <CardHeader>
            <CardTitle className="text-2xl">{mode === 'signup' ? 'Create your account' : 'Sign in'}</CardTitle>
            <CardDescription>
              {mode === 'signup' ? 'Use your official university email. You will verify it before access.' : 'Welcome back. Sign in with your university email.'}
            </CardDescription>
          </CardHeader>
          <CardContent className="space-y-4">
            <form onSubmit={submit} className="space-y-4">
              <div className="space-y-2">
                <Label htmlFor="email">University email</Label>
                <Input id="email" type="email" autoComplete="email" required value={email} onChange={(e) => setEmail(e.target.value)} placeholder="name@university.edu.pk" />
              </div>
              <div className="space-y-2">
                <Label htmlFor="password">Password</Label>
                <Input id="password" type="password" autoComplete={mode === 'signup' ? 'new-password' : 'current-password'} required minLength={6} value={password} onChange={(e) => setPassword(e.target.value)} />
              </div>
              {error && <p role="alert" className="text-sm text-destructive">{error}</p>}
              <Button type="submit" className="w-full" disabled={busy}>
                {busy && <Loader2 className="animate-spin" />} {mode === 'signup' ? 'Create account' : 'Sign in'}
              </Button>
            </form>
            <div className="flex items-center gap-3 text-xs text-muted-foreground"><span className="h-px flex-1 bg-border" />OR<span className="h-px flex-1 bg-border" /></div>
            <Button variant="outline" className="w-full" onClick={google}>Continue with Google</Button>
            <div className="flex justify-between text-sm">
              <button className="text-primary underline-offset-4 hover:underline" onClick={() => { setMode(mode === 'signup' ? 'signin' : 'signup'); setError('') }}>
                {mode === 'signup' ? 'I already have an account' : 'Create an account'}
              </button>
              {mode === 'signin' && <button className="text-muted-foreground hover:underline" onClick={reset}>Forgot password?</button>}
            </div>
          </CardContent>
        </Card>
      </div>
    </div>
  )
}
