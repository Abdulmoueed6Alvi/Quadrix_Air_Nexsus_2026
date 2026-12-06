// Shared search + filter bar for attendance records (reports hub, class attendance, dashboards).
import { Search, X } from 'lucide-react'
import { cn } from 'cn'
import { Input } from '@/components/ui/input'

export const selCls = 'h-10 w-full rounded-md border border-input bg-card px-3 text-sm'

export function FilterField({ id, label, children, className }) {
  return (
    <div className={cn('min-w-0 space-y-1', className)}>
      <label htmlFor={id} className="text-xs font-medium text-muted-foreground">{label}</label>
      {children}
    </div>
  )
}

export function SearchBox({ id = 'f-q', value, onChange, placeholder = 'Name, student ID, class or course code', className }) {
  return (
    <div className={cn('relative', className)}>
      <Search className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-muted-foreground" />
      <Input id={id} type="search" value={value} onChange={(e) => onChange(e.target.value)} placeholder={placeholder} className="h-10 pl-9 pr-9" aria-label="Search" />
      {value && <button type="button" onClick={() => onChange('')} className="absolute top-1/2 right-2 flex size-7 -translate-y-1/2 items-center justify-center rounded text-muted-foreground hover:bg-muted" aria-label="Clear search"><X className="size-4" /></button>}
    </div>
  )
}

/**
 * f: { q, cls, department, campus, status, below }  set(patch)
 * show: which controls to render; classes/facets feed the selects; extra = extra controls (dates etc.)
 */
export function RecordFilterBar({ f, set, classes = [], facets = { departments: [], campuses: [] }, show = {}, extra, allClasses = true, threshold = 75, count, onReset }) {
  const s = { q: true, cls: true, department: true, campus: true, status: true, below: true, ...show }
  const active = (f.q || (allClasses && f.cls) || f.department || f.campus || f.status || f.below)
  return (
    <div className="rounded-xl border bg-card p-3 sm:p-4">
      <div className="grid gap-3 sm:grid-cols-2 lg:grid-cols-4 xl:grid-cols-6">
        {s.q && <FilterField id="f-q" label="Search" className="sm:col-span-2"><SearchBox value={f.q} onChange={(q) => set({ q })} /></FilterField>}
        {extra}
        {s.cls && (
          <FilterField id="f-cls" label="Class">
            <select id="f-cls" className={selCls} value={f.cls} onChange={(e) => set({ cls: e.target.value })}>
              {allClasses && <option value="">All classes</option>}
              {classes.map((c) => <option key={c._id} value={c._id}>{c.course ? `${c.course} · ` : ''}{c.title}{c.section ? ` (${c.section})` : ''}</option>)}
            </select>
          </FilterField>
        )}
        {s.department && (
          <FilterField id="f-dep" label="Department">
            <select id="f-dep" className={selCls} value={f.department} onChange={(e) => set({ department: e.target.value })}>
              <option value="">All departments</option>
              {facets.departments.map((d) => <option key={d}>{d}</option>)}
            </select>
          </FilterField>
        )}
        {s.campus && (
          <FilterField id="f-campus" label="Campus">
            <select id="f-campus" className={selCls} value={f.campus} onChange={(e) => set({ campus: e.target.value })}>
              <option value="">All campuses</option>
              {facets.campuses.map((d) => <option key={d}>{d}</option>)}
            </select>
          </FilterField>
        )}
        {s.status && (
          <FilterField id="f-status" label="Status">
            <select id="f-status" className={selCls} value={f.status} onChange={(e) => set({ status: e.target.value })}>
              <option value="">Any status</option><option value="present">Present</option><option value="late">Late</option><option value="absent">Absent</option>
            </select>
          </FilterField>
        )}
      </div>
      <div className="mt-3 flex flex-wrap items-center justify-between gap-2 text-sm">
        {s.below ? (
          <label className="flex cursor-pointer items-center gap-2"><input type="checkbox" className="size-4 accent-[var(--primary)]" checked={!!f.below} onChange={(e) => set({ below: e.target.checked })} />Only students below {threshold}%</label>
        ) : <span />}
        <span className="flex items-center gap-3">
          {count != null && <span className="text-muted-foreground" aria-live="polite">{count} record{count === 1 ? '' : 's'}</span>}
          {active && onReset && <button type="button" onClick={onReset} className="font-medium text-primary hover:underline">Clear filters</button>}
        </span>
      </div>
    </div>
  )
}

// apply the client-side part of the filters
export const applyFilters = (rows, f, matches) => rows.filter((r) =>
  (!f.status || r.status === f.status) && (!f.below || r.below) && matches(r, f.q))
