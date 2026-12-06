import { Loader2 } from 'lucide-react'
import { Badge } from '@/components/ui/badge'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'

export function PageHeader({ title, subtitle, children }) {
  return (
    <div className="mb-6 flex flex-col gap-3 sm:flex-row sm:items-end sm:justify-between">
      <div>
        <h1 className="text-2xl font-semibold tracking-tight">{title}</h1>
        {subtitle && <p className="text-sm text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

export function Loading({ rows = 3 }) {
  return (
    <div className="space-y-3" aria-busy="true">
      {Array.from({ length: rows }).map((_, i) => <Skeleton key={i} className="h-14 w-full" />)}
    </div>
  )
}

export function Spinner({ label = 'Loading' }) {
  return (
    <div className="flex min-h-[50vh] items-center justify-center gap-2 text-muted-foreground">
      <Loader2 className="size-5 animate-spin" /> {label}
    </div>
  )
}

export function Empty({ icon: Icon, title, text, children }) {
  return (
    <div className="flex flex-col items-center justify-center rounded-xl border border-dashed p-10 text-center">
      {Icon && <Icon className="mb-3 size-10 text-muted-foreground" />}
      <p className="font-medium">{title}</p>
      {text && <p className="mt-1 max-w-sm text-sm text-muted-foreground">{text}</p>}
      {children && <div className="mt-4">{children}</div>}
    </div>
  )
}

export function ErrorBox({ error, onRetry }) {
  if (!error) return null
  return (
    <div role="alert" className="rounded-lg border border-destructive/40 bg-destructive/5 p-4 text-sm text-destructive">
      {error} {onRetry && <button className="ml-2 underline" onClick={onRetry}>Try again</button>}
    </div>
  )
}

const tones = {
  live: 'bg-red-600 text-white', upcoming: 'bg-blue-600 text-white', ended: 'bg-muted text-muted-foreground',
  active: 'bg-emerald-600 text-white', pending: 'bg-amber-500 text-white', suspended: 'bg-red-600 text-white', invited: 'bg-sky-600 text-white',
  present: 'bg-emerald-600 text-white', late: 'bg-amber-500 text-white', absent: 'bg-red-600 text-white',
  submitted: 'bg-sky-600 text-white', under_review: 'bg-amber-500 text-white', resolved: 'bg-emerald-600 text-white', dismissed: 'bg-muted text-muted-foreground',
  enrolled: 'bg-emerald-600 text-white', removed: 'bg-red-600 text-white',
}
export function StatusBadge({ status }) {
  return <Badge className={tones[status] || ''}>{status === 'live' ? '● LIVE' : String(status).replace('_', ' ')}</Badge>
}

export function StatCard({ icon: Icon, label, value, hint }) {
  return (
    <Card>
      <CardContent className="flex items-center gap-4 p-5">
        {Icon && <div className="rounded-lg bg-primary/10 p-3 text-primary"><Icon className="size-5" /></div>}
        <div>
          <p className="text-sm text-muted-foreground">{label}</p>
          <p className="text-2xl font-semibold">{value ?? '-'}</p>
          {hint && <p className="text-xs text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
}
