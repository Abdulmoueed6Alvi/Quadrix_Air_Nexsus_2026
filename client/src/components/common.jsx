import { Fragment, useEffect, useRef, useState } from 'react'
import { Link } from 'react-router-dom'
import {
  AlertTriangle, Ban, CalendarClock, Check, CheckCircle2, CircleCheck, CircleStop, CircleX, Clock, Eye,
  Loader2, Mail, MinusCircle, Radio, RefreshCw, SearchX, Send, UserMinus, X,
} from 'lucide-react'
import { cn } from 'cn'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Skeleton } from '@/components/ui/skeleton'
import { Avatar, AvatarFallback, AvatarImage } from '@/components/ui/avatar'
import { Breadcrumb, BreadcrumbItem, BreadcrumbLink, BreadcrumbList, BreadcrumbPage, BreadcrumbSeparator } from '@/components/ui/breadcrumb'

/* ---------- brand ---------- */
export function Logo({ className = 'size-10' }) {
  const { university } = usePrefs()
  if (university.logo) return <img src={university.logo} alt={`${university.name} logo`} className={cn('shrink-0 rounded-lg bg-white object-contain p-1', className)} />
  return (
    // generic "UVC" monogram in navy (no university branding)
    <span className={cn('relative flex shrink-0 flex-col items-center justify-center rounded-lg bg-[#0F2D4D] font-heading font-extrabold leading-none tracking-wide text-white ring-1 ring-white/10 [container-type:inline-size]', className)} aria-hidden="true">
      <span className="text-[30cqw]">UVC</span>
      <span className="mt-[6cqw] h-[5cqw] w-[38cqw] rounded-full bg-highlight" />
    </span>
  )
}

/* ---------- page header with optional breadcrumbs ---------- */
export function PageHeader({ title, subtitle, crumbs, children }) {
  return (
    <div className="mb-6 flex flex-col gap-4 sm:flex-row sm:items-end sm:justify-between">
      <div className="min-w-0">
        {crumbs?.length > 0 && (
          <Breadcrumb className="mb-2">
            <BreadcrumbList>
              {crumbs.map((c, i) => (
                <Fragment key={i}>
                  {i > 0 && <BreadcrumbSeparator />}
                  <BreadcrumbItem>{c.to ? <BreadcrumbLink asChild><Link to={c.to}>{c.label}</Link></BreadcrumbLink> : <BreadcrumbPage>{c.label}</BreadcrumbPage>}</BreadcrumbItem>
                </Fragment>
              ))}
            </BreadcrumbList>
          </Breadcrumb>
        )}
        <h1 className="text-[28px] font-bold tracking-tight md:text-[32px]">{title}</h1>
        {subtitle && <p className="mt-1 max-w-[65ch] text-[15px] text-muted-foreground">{subtitle}</p>}
      </div>
      {children && <div className="flex flex-wrap gap-2">{children}</div>}
    </div>
  )
}

/* ---------- loading ---------- */
// skeleton shaped like a list of rows / cards
export function Loading({ rows = 3, variant = 'rows' }) {
  if (variant === 'cards') {
    return (
      <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3" aria-busy="true" aria-label="Loading">
        {Array.from({ length: rows }).map((_, i) => (
          <div key={i} className="space-y-3 rounded-xl border bg-card p-5"><Skeleton className="h-5 w-2/3" /><Skeleton className="h-4 w-1/2" /><Skeleton className="h-9 w-28" /></div>
        ))}
      </div>
    )
  }
  return (
    <div className="space-y-3" aria-busy="true" aria-label="Loading">
      {Array.from({ length: rows }).map((_, i) => (
        <div key={i} className="flex items-center gap-3 rounded-xl border bg-card p-4"><Skeleton className="size-10 rounded-full" /><div className="flex-1 space-y-2"><Skeleton className="h-4 w-1/3" /><Skeleton className="h-3 w-1/2" /></div></div>
      ))}
    </div>
  )
}

// first-open branded loader: logo + progress bar
export function Spinner({ label = 'Loading Unified Virtual Campus' }) {
  return (
    <div className="flex min-h-[60vh] flex-col items-center justify-center gap-4 text-muted-foreground" role="status">
      <Logo className="size-14" />
      <div className="h-1 w-40 overflow-hidden rounded-full bg-muted"><div className="h-full w-2/5 rounded-full bg-primary" style={{ animation: 'progress-indeterminate 1s ease-in-out infinite' }} /></div>
      <p className="text-sm">{label}</p>
    </div>
  )
}

/* ---------- empty / no results / error ---------- */
export function Empty({ icon: Icon, title, text, children }) {
  return (
    <div className="clay flex flex-col items-center justify-center p-10 text-center">
      {Icon && <span className="mb-4 flex size-14 items-center justify-center rounded-2xl bg-card text-primary shadow-sm"><Icon className="size-7" /></span>}
      <p className="text-lg font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>{title}</p>
      {text && <p className="mt-1 max-w-sm text-[15px] text-muted-foreground">{text}</p>}
      {children && <div className="mt-5 flex flex-wrap justify-center gap-2">{children}</div>}
    </div>
  )
}

export function NoResults({ query, onClear, hint = 'Try a shorter search or remove a filter.' }) {
  const { t } = usePrefs()
  return (
    <div className="flex flex-col items-center rounded-xl border border-dashed bg-card p-10 text-center">
      <SearchX className="mb-3 size-9 text-muted-foreground" />
      <p className="font-semibold">{query ? t('search.none', { q: query }) : 'Nothing matches these filters'}</p>
      <p className="mt-1 text-sm text-muted-foreground">{hint}</p>
      {onClear && <Button variant="outline" className="mt-4" onClick={onClear}><X /> {t('btn.clearFilters')}</Button>}
    </div>
  )
}

const friendly = (e) => {
  const s = String(e || '')
  if (/network|reach the server|Failed to fetch/i.test(s)) return ['We could not reach the server.', 'Your internet may be down, or the server is waking up (this can take up to a minute).']
  if (/403|Forbidden|access/i.test(s)) return ["You don't have access to this.", s]
  if (/404|not found/i.test(s)) return ['We could not find this.', s]
  return ['Something went wrong.', s]
}
export function ErrorBox({ error, onRetry }) {
  const { t } = usePrefs()
  if (!error) return null
  const [what, why] = friendly(error)
  return (
    <div role="alert" className="mb-4 flex flex-col gap-3 rounded-xl border border-danger/40 bg-danger-soft p-4 text-danger-ink sm:flex-row sm:items-center">
      <AlertTriangle className="size-5 shrink-0" />
      <div className="flex-1 text-sm"><p className="font-semibold">{what}</p><p>{why}</p>{onRetry && <p className="text-xs opacity-90">Check your connection, then try again.</p>}</div>
      {onRetry && <Button variant="outline" size="sm" onClick={onRetry} className="border-danger/40 bg-card text-danger-ink"><RefreshCw /> {t('btn.retry')}</Button>}
    </div>
  )
}

/* ---------- status pill: colour + icon + word ---------- */
const STATUS = {
  live: ['danger', Radio], upcoming: ['info', CalendarClock], ended: ['muted', CircleStop],
  active: ['success', CircleCheck], pending: ['warning', Clock], suspended: ['danger', Ban], invited: ['info', Mail],
  present: ['success', CircleCheck], late: ['warning', Clock], absent: ['danger', CircleX],
  submitted: ['info', Send], under_review: ['warning', Eye], resolved: ['success', CheckCircle2], dismissed: ['muted', MinusCircle],
  enrolled: ['success', CircleCheck], removed: ['danger', UserMinus],
}
const TONE = {
  success: 'bg-success-soft text-success-ink border-success/30',
  warning: 'bg-warning-soft text-warning-ink border-warning/40',
  danger: 'bg-danger-soft text-danger-ink border-danger/30',
  info: 'bg-primary-soft text-primary border-primary/25',
  muted: 'bg-muted text-muted-foreground border-border',
}
export function StatusBadge({ status, className }) {
  const { t } = usePrefs()
  const [tone, Icon] = STATUS[status] || ['muted', null]
  const key = 'status.' + status
  const label = t(key) !== key ? t(key) : String(status).replace('_', ' ')
  return (
    <span className={cn('inline-flex h-6 shrink-0 items-center gap-1 rounded-full border px-2.5 text-xs font-semibold capitalize', TONE[tone], className)}>
      {Icon && <Icon className={cn('size-3.5', status === 'live' && 'animate-pulse')} aria-hidden="true" />}
      {label}
    </span>
  )
}

/* ---------- numbers ---------- */
export function AnimatedNumber({ value, suffix = '' }) {
  const [n, setN] = useState(0)
  const from = useRef(0)
  useEffect(() => {
    if (value == null || isNaN(value)) return
    const reduce = document.documentElement.classList.contains('reduce-motion') || window.matchMedia('(prefers-reduced-motion: reduce)').matches
    if (reduce) { setN(value); from.current = value; return }
    const start = performance.now(), a = from.current, d = 700
    let raf
    const step = (now) => {
      const p = Math.min(1, (now - start) / d)
      setN(Math.round(a + (value - a) * (1 - Math.pow(1 - p, 3))))
      if (p < 1) raf = requestAnimationFrame(step); else from.current = value
    }
    raf = requestAnimationFrame(step)
    return () => cancelAnimationFrame(raf)
  }, [value])
  if (value == null || isNaN(value)) return <span>-</span>
  return <span>{n}{suffix}</span>
}

export function StatCard({ icon: Icon, label, value, suffix, hint, tone = 'primary', to, loading }) {
  const tones = { primary: 'bg-primary-soft text-primary', success: 'bg-success-soft text-success-ink', warning: 'bg-warning-soft text-warning-ink', danger: 'bg-danger-soft text-danger-ink' }
  const body = (
    <Card className={cn('h-full py-0', to && 'lift')}>
      <CardContent className="flex h-full items-start gap-4 p-5">
        {Icon && <span className={cn('flex size-11 shrink-0 items-center justify-center rounded-xl', tones[tone])}><Icon className="size-5" /></span>}
        <div className="min-w-0">
          <p className="text-sm font-medium text-muted-foreground">{label}</p>
          {loading ? <Skeleton className="mt-1 h-8 w-16" /> : <p className="text-[28px] font-bold leading-tight tracking-tight" style={{ fontFamily: 'var(--font-heading)' }}><AnimatedNumber value={value} suffix={suffix} /></p>}
          {hint && <p className="mt-0.5 text-[13px] text-muted-foreground">{hint}</p>}
        </div>
      </CardContent>
    </Card>
  )
  return to ? <Link to={to} className="block rounded-xl focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">{body}</Link> : body
}

// thin progress bar with the value written as text
export function Meter({ value, tone }) {
  const v = Math.max(0, Math.min(100, value ?? 0))
  const color = tone || (v < 60 ? 'bg-danger' : v < 75 ? 'bg-warning' : 'bg-success')
  return (
    <div className="flex items-center gap-2">
      <div className="h-1.5 flex-1 overflow-hidden rounded-full bg-muted" role="meter" aria-valuenow={v} aria-valuemin={0} aria-valuemax={100}><div className={cn('h-full rounded-full transition-[width] duration-700', color)} style={{ width: v + '%' }} /></div>
      <span className="w-10 text-right text-xs font-semibold tabular-nums">{value == null ? '-' : v + '%'}</span>
    </div>
  )
}

/* ---------- button with spinner -> check -> label ---------- */
export function ActionButton({ onAction, children, doneLabel = 'Done', icon: Icon, ...props }) {
  const [state, setState] = useState('idle')
  async function run(e) {
    if (state === 'busy') return
    setState('busy')
    const started = Date.now()
    try {
      await onAction?.(e)
      await new Promise((r) => setTimeout(r, Math.max(0, 600 - (Date.now() - started))))
      setState('done')
      setTimeout(() => setState('idle'), 1600)
    } catch { setState('idle') }
  }
  return (
    <Button {...props} onClick={run} disabled={props.disabled || state === 'busy'} aria-live="polite">
      {state === 'busy' ? <Loader2 className="animate-spin" /> : state === 'done' ? <Check /> : Icon ? <Icon /> : null}
      {state === 'done' ? doneLabel : children}
    </Button>
  )
}

/* ---------- csv ---------- */
export function downloadCsv(filename, rows) {
  const esc = (v) => {
    const s = v == null ? '' : String(v)
    return /[",\n]/.test(s) ? `"${s.replace(/"/g, '""')}"` : s
  }
  const csv = '﻿' + rows.map((r) => r.map(esc).join(',')).join('\r\n')
  const href = URL.createObjectURL(new Blob([csv], { type: 'text/csv;charset=utf-8' }))
  const a = Object.assign(document.createElement('a'), { href, download: filename })
  document.body.appendChild(a); a.click(); a.remove()
  setTimeout(() => URL.revokeObjectURL(href), 5000)
}

export const initials = (name = '') => {
  const p = String(name).replace(/^(dr|mr|ms|mrs|prof)\.?\s+/i, '').trim().split(/\s+/).filter(Boolean)
  return ((p[0]?.[0] || '') + (p.length > 1 ? p[p.length - 1][0] : '')).toUpperCase() || '?'
}

// small square face crop of a Cloudinary image, so profile pictures load fast
export const avatarThumb = (url, size = 160) => url?.includes('/image/upload/') ? url.replace('/image/upload/', `/image/upload/c_fill,g_face,w_${size},h_${size},q_auto,f_auto/`) : url

// profile picture with initials fallback; pass a user-like object { name, email, avatar }
export function UserAvatar({ user, name, src, className, fallbackClassName, size }) {
  const label = name || user?.name || user?.email || ''
  const img = src ?? user?.avatar
  return (
    <Avatar size={size} className={className}>
      {img && <AvatarImage src={avatarThumb(img)} alt={label} className="object-cover" />}
      <AvatarFallback className={fallbackClassName}>{initials(label)}</AvatarFallback>
    </Avatar>
  )
}
