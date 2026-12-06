import { useMemo, useState } from 'react'
import { Link, useNavigate } from 'react-router-dom'
import { ArrowRight, BookOpen, CheckCircle2, Copy, Heart, LayoutGrid, List, Loader2, LogIn, Plus, Search, X } from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, errMsg } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Card, CardContent } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle, DialogTrigger } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { ToggleGroup, ToggleGroupItem } from '@/components/ui/toggle-group'
import { Empty, ErrorBox, Loading, NoResults, PageHeader } from '@/components/common'

/* ---------- form field with visible label, inline error on blur ---------- */
export function Field({ id, label, required, optional, error, hint, children }) {
  return (
    <div className="space-y-1.5">
      <Label htmlFor={id} className="text-sm font-medium">{label}{required && <span className="text-danger-ink"> *</span>}{optional && <span className="font-normal text-muted-foreground"> (optional)</span>}</Label>
      {children}
      {error ? <p id={id + '-err'} className="flex items-center gap-1 text-[13px] font-medium text-danger-ink"><X className="size-3.5" /> {error}</p> : hint && <p className="text-[13px] text-muted-foreground">{hint}</p>}
    </div>
  )
}

function FavButton({ id, title }) {
  const { favourites, toggleFavourite } = usePrefs()
  const on = favourites.includes(id)
  const [popKey, setPopKey] = useState(0)
  return (
    <button type="button" aria-pressed={on} aria-label={on ? `Remove ${title} from favourites` : `Add ${title} to favourites`}
      onClick={(e) => { e.preventDefault(); e.stopPropagation(); toggleFavourite(id); setPopKey((k) => k + 1); toast(on ? 'Removed from favourites' : 'Added to favourites', { action: { label: 'Undo', onClick: () => toggleFavourite(id) } }) }}
      className="flex size-11 shrink-0 items-center justify-center rounded-full text-muted-foreground transition-colors hover:bg-danger-soft hover:text-danger focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
      <Heart key={popKey} className={cn('size-5', on && 'pop fill-danger text-danger')} />
    </button>
  )
}

export function ClassGrid({ classes, view = 'grid' }) {
  const navigate = useNavigate()
  const { addRecent } = usePrefs()
  const open = (c) => { addRecent({ id: c._id, title: c.title, to: `/classes/${c._id}` }); navigate(`/classes/${c._id}`) }
  if (view === 'list') {
    return (
      <Card className="divide-y py-0">
        {classes.map((c) => (
          <div key={c._id} role="link" tabIndex={0} onClick={() => open(c)} onKeyDown={(e) => e.key === 'Enter' && open(c)}
            className="group flex cursor-pointer items-center gap-4 px-4 py-3 transition-colors hover:bg-muted focus-visible:bg-muted focus-visible:outline-none">
            <span className="flex size-10 shrink-0 items-center justify-center rounded-lg bg-primary-soft text-sm font-bold text-primary">{(c.course || c.title).slice(0, 2).toUpperCase()}</span>
            <div className="min-w-0 flex-1"><p className="truncate font-semibold">{c.title}</p><p className="truncate text-sm text-muted-foreground">{[c.course, c.section && `Section ${c.section}`, c.schedule].filter(Boolean).join(' · ')}</p></div>
            <p className="hidden w-48 truncate text-sm text-muted-foreground md:block">{c.faculty?.name}</p>
            <FavButton id={c._id} title={c.title} />
            <ArrowRight className="size-4 text-muted-foreground transition-transform group-hover:translate-x-0.5" />
          </div>
        ))}
      </Card>
    )
  }
  return (
    <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-3">
      {classes.map((c) => (
        <Card key={c._id} role="link" tabIndex={0} onClick={() => open(c)} onKeyDown={(e) => e.key === 'Enter' && open(c)}
          className="lift group cursor-pointer gap-0 py-0 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
          <CardContent className="flex h-full flex-col p-5">
            <div className="flex items-start justify-between gap-2">
              <span className="flex size-11 items-center justify-center rounded-xl bg-primary-soft text-sm font-bold text-primary">{(c.course || c.title).replace(/[^A-Za-z]/g, '').slice(0, 2).toUpperCase()}</span>
              <FavButton id={c._id} title={c.title} />
            </div>
            <p className="mt-3 text-[17px] font-semibold leading-snug" style={{ fontFamily: 'var(--font-heading)' }}>{c.title}</p>
            <p className="text-sm text-muted-foreground">{[c.course, c.section && `Section ${c.section}`].filter(Boolean).join(' · ') || 'Class'}</p>
            <p className="mt-3 text-sm">{c.schedule || 'No schedule set'}</p>
            <div className="mt-auto flex items-center justify-between gap-2 pt-4">
              <p className="truncate text-sm text-muted-foreground">{c.faculty?.name}</p>
              {c.code ? (
                <button onClick={(e) => { e.stopPropagation(); navigator.clipboard.writeText(c.code); toast.success(`Code ${c.code} copied`) }} className="inline-flex h-9 items-center gap-1.5 rounded-full border px-3 font-mono text-xs font-semibold hover:border-primary/50" aria-label={`Copy class code ${c.code}`}>
                  {c.code} <Copy className="size-3.5" />
                </button>
              ) : <span className="inline-flex items-center gap-1 text-sm font-semibold text-primary opacity-100 transition-opacity md:opacity-0 md:group-hover:opacity-100">Open <ArrowRight className="size-4" /></span>}
            </div>
          </CardContent>
        </Card>
      ))}
    </div>
  )
}

export function JoinClassDialog({ onJoined }) {
  const { t } = usePrefs()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [code, setCode] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const check = (v) => (/^[A-Z0-9]{6}$/.test(v.replace(/[\s-]/g, '')) ? '' : 'The class code has 6 letters or numbers, like 4F9A2C.')
  async function join(e) {
    e.preventDefault()
    const clean = code.replace(/[\s-]/g, '').toUpperCase()
    const err = check(clean); setError(err); if (err) return
    setBusy(true)
    try {
      const { data } = await api.post('/classes/join', { code: clean })
      setDone({ ...data, ref: 'ENR-' + String(data.classId).slice(-6).toUpperCase() })
      onJoined?.()
    } catch (err2) { setError(errMsg(err2)) } finally { setBusy(false) }
  }
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setDone(null); setCode(''); setError('') } }}>
      <DialogTrigger asChild><Button><LogIn /> {t('btn.joinByCode')}</Button></DialogTrigger>
      <DialogContent className="glass">
        {done ? (
          <div className="py-2 text-center">
            <CheckCircle2 className="mx-auto mb-3 size-12 text-success" />
            <DialogTitle className="text-xl">You joined {done.title}</DialogTitle>
            <DialogDescription className="mt-1">Reference <span className="font-mono font-semibold text-foreground">{done.ref}</span>. Your sessions, notes and groups for this class are ready.</DialogDescription>
            <div className="mt-5 flex justify-center gap-2"><Button variant="outline" onClick={() => setOpen(false)}>Close</Button><Button onClick={() => { setOpen(false); navigate(`/classes/${done.classId}`) }}>Open class <ArrowRight /></Button></div>
          </div>
        ) : (
          <>
            <DialogHeader><DialogTitle>Join a class</DialogTitle><DialogDescription>Your teacher shares a 6-character code in class or by email.</DialogDescription></DialogHeader>
            <form onSubmit={join} className="space-y-4" noValidate>
              <Field id="code" label="Class code" required error={error}>
                <Input id="code" value={code} onChange={(e) => setCode(e.target.value.toUpperCase())} onBlur={() => code && setError(check(code.toUpperCase()))} placeholder="4F9A2C" className="h-12 text-center font-mono text-lg tracking-[0.3em] uppercase" aria-invalid={!!error} aria-describedby={error ? 'code-err' : undefined} autoComplete="off" />
              </Field>
              <DialogFooter><Button type="submit" className="w-full sm:w-auto" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <LogIn />} {t('btn.joinClass')}</Button></DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

function NewClassDialog({ onCreated }) {
  const { t } = usePrefs()
  const empty = { title: '', course: '', section: '', schedule: '', department: '', campus: '' }
  const [open, setOpen] = useState(false)
  const [f, setF] = useState(empty)
  const [errors, setErrors] = useState({})
  const [busy, setBusy] = useState(false)
  const [done, setDone] = useState(null)
  const validate = (k, v) => (k === 'title' && v.trim().length < 2 ? 'Enter the class title (at least 2 characters).' : '')
  async function create(e) {
    e.preventDefault()
    const err = validate('title', f.title); setErrors({ title: err }); if (err) return
    setBusy(true)
    try {
      const { data } = await api.post('/classes', Object.fromEntries(Object.entries(f).filter(([, v]) => v.trim())))
      setDone(data); onCreated?.()
    } catch (err2) { toast.error(errMsg(err2)) } finally { setBusy(false) }
  }
  const input = (k, label, ph, opts = {}) => (
    <Field id={'nc-' + k} label={label} required={opts.required} optional={!opts.required} error={errors[k]} hint={opts.hint}>
      <Input id={'nc-' + k} value={f[k]} placeholder={ph} aria-invalid={!!errors[k]} onChange={(e) => setF({ ...f, [k]: e.target.value })} onBlur={(e) => setErrors({ ...errors, [k]: validate(k, e.target.value) })} />
    </Field>
  )
  return (
    <Dialog open={open} onOpenChange={(o) => { setOpen(o); if (!o) { setDone(null); setF(empty); setErrors({}) } }}>
      <DialogTrigger asChild><Button><Plus /> {t('btn.createClass')}</Button></DialogTrigger>
      <DialogContent className="glass">
        {done ? (
          <div className="py-2 text-center">
            <CheckCircle2 className="mx-auto mb-3 size-12 text-success" />
            <DialogTitle className="text-xl">{done.title} is ready</DialogTitle>
            <DialogDescription className="mt-1">Share this join code with your students:</DialogDescription>
            <p className="my-4 font-mono text-3xl font-bold tracking-[0.3em] text-primary">{done.code}</p>
            <div className="flex justify-center gap-2"><Button variant="outline" onClick={() => { navigator.clipboard.writeText(done.code); toast.success('Code copied') }}><Copy /> Copy code</Button><Button asChild><Link to={`/classes/${done._id}`}>Open class</Link></Button></div>
          </div>
        ) : (
          <>
            <DialogHeader><DialogTitle>Create a class</DialogTitle><DialogDescription>You get a join code to share with students.</DialogDescription></DialogHeader>
            <form onSubmit={create} className="space-y-4" noValidate>
              {input('title', 'Class title', 'Database Systems', { required: true })}
              <div className="grid grid-cols-2 gap-3">{input('course', 'Course code', 'CS-220')}{input('section', 'Section', 'A')}</div>
              {input('schedule', 'Weekly schedule', 'Tue & Thu, 11:00-12:30')}
              <div className="grid grid-cols-2 gap-3">{input('department', 'Department', 'Computer Science')}{input('campus', 'Campus', 'Main Campus')}</div>
              <DialogFooter><Button type="submit" disabled={busy}>{busy ? <Loader2 className="animate-spin" /> : <Plus />} {t('btn.createClass')}</Button></DialogFooter>
            </form>
          </>
        )}
      </DialogContent>
    </Dialog>
  )
}

export default function Classes() {
  const { user } = useAuth()
  const { t, favourites } = usePrefs()
  const { data, loading, error, reload } = useApi('/classes')
  const [q, setQ] = useState('')
  const [chip, setChip] = useState('all')
  const [sort, setSort] = useState('title')
  const [dep, setDep] = useState('')
  const [cmp, setCmp] = useState('')
  const facets = useMemo(() => ({ deps: [...new Set((data || []).map((c) => c.department).filter(Boolean))].sort(), cmps: [...new Set((data || []).map((c) => c.campus).filter(Boolean))].sort() }), [data])
  const [view, setView] = useState(() => localStorage.getItem('uvc-class-view') || 'grid')
  const setViewSaved = (v) => { if (v) { setView(v); localStorage.setItem('uvc-class-view', v) } }

  const rows = useMemo(() => {
    let r = (data || []).filter((c) => !q || `${c.title} ${c.course || ''} ${c.section || ''} ${c.faculty?.name || ''} ${c.code || ''} ${c.department || ''} ${c.campus || ''}`.toLowerCase().includes(q.toLowerCase()) && (!dep || c.department === dep) && (!cmp || c.campus === cmp))
    if (chip === 'fav') r = r.filter((c) => favourites.includes(c._id))
    return [...r].sort((a, b) => (sort === 'newest' ? new Date(b.createdAt) - new Date(a.createdAt) : sort === 'course' ? (a.course || '').localeCompare(b.course || '') : a.title.localeCompare(b.title)))
  }, [data, q, chip, sort, favourites, dep, cmp])
  const clear = () => { setQ(''); setChip('all'); setDep(''); setCmp('') }

  return (
    <div>
      <PageHeader title={user.role === 'admin' ? 'All classes' : t('nav.myClasses')} subtitle={t('page.classesSub')} crumbs={[{ label: t('nav.dashboard'), to: '/' }, { label: t('nav.classes') }]}>
        {user.role === 'faculty' && <NewClassDialog onCreated={reload} />}
        {user.role === 'student' && <JoinClassDialog onJoined={reload} />}
      </PageHeader>
      <ErrorBox error={error} onRetry={reload} />
      <div className="mb-4 flex flex-col gap-3 md:flex-row md:items-center">
        <div className="relative flex-1 md:max-w-sm">
          <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
          <Input value={q} onChange={(e) => setQ(e.target.value)} placeholder={t('search.placeholder')} className="pl-9" aria-label="Search classes" />
          {q && <button onClick={() => setQ('')} className="absolute right-1 top-1/2 flex size-9 -translate-y-1/2 items-center justify-center rounded-md hover:bg-muted" aria-label="Clear search"><X className="size-4" /></button>}
        </div>
        <div className="flex flex-wrap items-center gap-2">
          {[['all', t('filter.all')], ['fav', t('dash.favourites')]].map(([k, label]) => (
            <button key={k} onClick={() => setChip(k)} aria-pressed={chip === k} className={cn('h-9 rounded-full border px-4 text-sm font-medium transition-colors', chip === k ? 'border-primary bg-primary text-primary-foreground' : 'bg-card hover:border-primary/50')}>{label}</button>
          ))}
          {facets.deps.length > 0 && <select value={dep} onChange={(e) => setDep(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm" aria-label="Filter by department"><option value="">All departments</option>{facets.deps.map((d) => <option key={d}>{d}</option>)}</select>}
          {facets.cmps.length > 0 && <select value={cmp} onChange={(e) => setCmp(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm" aria-label="Filter by campus"><option value="">All campuses</option>{facets.cmps.map((d) => <option key={d}>{d}</option>)}</select>}
          <select value={sort} onChange={(e) => setSort(e.target.value)} className="h-9 rounded-md border border-input bg-card px-2 text-sm" aria-label="Sort classes">
            <option value="title">Sort: A to Z</option><option value="course">Sort: course code</option><option value="newest">Sort: newest</option>
          </select>
          <ToggleGroup type="single" value={view} onValueChange={setViewSaved} variant="outline" aria-label="View">
            <ToggleGroupItem value="grid" aria-label="Grid view" className="size-9"><LayoutGrid /></ToggleGroupItem>
            <ToggleGroupItem value="list" aria-label="List view" className="size-9"><List /></ToggleGroupItem>
          </ToggleGroup>
        </div>
      </div>
      {!loading && data?.length > 0 && <p className="mb-3 text-sm text-muted-foreground" aria-live="polite">{t('search.results', { n: rows.length })}</p>}
      {loading ? <Loading variant="cards" rows={3} /> : !data?.length ? (
        <Empty icon={BookOpen} title={user.role === 'student' ? 'Join your first class' : 'No classes yet'} text={user.role === 'faculty' ? 'Create a class to get a join code for your students.' : user.role === 'student' ? 'Ask your teacher for the 6-character class code.' : 'Faculty have not created classes yet.'}>
          {user.role === 'faculty' && <NewClassDialog onCreated={reload} />}
          {user.role === 'student' && <JoinClassDialog onJoined={reload} />}
        </Empty>
      ) : !rows.length ? <NoResults query={q} onClear={clear} hint={chip === 'fav' ? 'You have no favourites that match. Tap the heart on a class to add it.' : undefined} /> : <ClassGrid classes={rows} view={view} />}
    </div>
  )
}
