// Attendance charts (plain SVG). Present = green, Late = amber, Absent = red in both themes (validated palettes in index.css).
// Every chart has a legend, a hover tooltip and a "table" view so identity never depends on colour alone.
import { useEffect, useMemo, useRef, useState } from 'react'
import { BarChart3, Table2, TrendingUp } from 'lucide-react'
import { cn } from 'cn'
import { byClass, trend } from '@/lib/attendance'

const SERIES = [
  { key: 'present', label: 'Present', color: 'var(--chart-present)' },
  { key: 'late', label: 'Late', color: 'var(--chart-late)' },
  { key: 'absent', label: 'Absent', color: 'var(--chart-absent)' },
]

function Legend({ items }) {
  return (
    <ul className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-muted-foreground">
      {items.map((s) => <li key={s.label} className="flex items-center gap-1.5"><span className={cn('inline-block', s.line ? 'h-0.5 w-4' : 'size-2.5 rounded-sm')} style={{ background: s.color, ...(s.dashed && { background: 'none', borderTop: `2px dashed ${s.color}` }) }} />{s.label}</li>)}
    </ul>
  )
}

function Tip({ tip }) {
  if (!tip) return null
  return (
    <div role="status" className="pointer-events-none absolute z-10 min-w-36 -translate-x-1/2 -translate-y-full rounded-md border bg-popover px-2.5 py-2 text-xs shadow-lg" style={{ left: tip.x, top: tip.y - 8 }}>
      <p className="mb-1 font-semibold text-foreground">{tip.title}</p>
      {tip.lines.map(([k, v, c]) => <p key={k} className="flex items-center justify-between gap-3 text-muted-foreground"><span className="flex items-center gap-1.5">{c && <span className="size-2 rounded-sm" style={{ background: c }} />}{k}</span><b className="font-semibold text-foreground">{v}</b></p>)}
    </div>
  )
}

function ChartFrame({ title, icon: Icon, legend, table, children, className }) {
  const [asTable, setAsTable] = useState(false)
  return (
    <figure className={cn('min-w-0', className)}>
      <figcaption className="mb-2 flex flex-wrap items-center justify-between gap-2">
        <span className="flex items-center gap-2 text-sm font-semibold"><Icon className="size-4 text-muted-foreground" />{title}</span>
        <span className="flex items-center gap-3">{legend}<button type="button" onClick={() => setAsTable(!asTable)} className="flex h-8 items-center gap-1 rounded-md px-2 text-xs font-medium text-muted-foreground hover:bg-muted hover:text-foreground" aria-pressed={asTable}>{asTable ? <BarChart3 className="size-3.5" /> : <Table2 className="size-3.5" />}{asTable ? 'Chart' : 'Table'}</button></span>
      </figcaption>
      {asTable ? table : children}
    </figure>
  )
}

// measured pixel width so 1 SVG unit = 1px (text never scales up on wide screens)
function useWidth(ref, ready) {
  const [w, setW] = useState(0)
  useEffect(() => {
    if (!ref.current) return
    const ro = new ResizeObserver(([e]) => setW(Math.floor(e.contentRect.width)))
    ro.observe(ref.current)
    return () => ro.disconnect()
  }, [ref, ready])
  return w
}

const ROUND_TOP = (x, y, w, h, r = 4) => {
  if (h <= 0) return ''
  const rr = Math.min(r, w / 2, h)
  return `M${x},${y + h}V${y + rr}Q${x},${y} ${x + rr},${y}H${x + w - rr}Q${x + w},${y} ${x + w},${y + rr}V${y + h}Z`
}

/* ---------- 3 separate bars per class: Present / Late / Absent (% of student-sessions) ---------- */
export function AttendanceBars({ rows, data: given, height = 220 }) {
  const data = useMemo(() => given || byClass(rows || []), [given, rows])
  const box = useRef(null)
  const [tip, setTip] = useState(null)
  const bw0 = useWidth(box, data.length > 0)
  const W = Math.max(320, bw0, data.length * 112), H = height, L = 34, B = 34, T = 14
  const plotW = W - L - 8, plotH = H - B - T
  const group = plotW / Math.max(1, data.length), bw = Math.min(22, (group - 24) / 3)
  const y = (v) => T + plotH - (v / 100) * plotH
  const show = (e, d) => {
    const r = box.current.getBoundingClientRect()
    setTip({ x: e.clientX - r.left, y: e.clientY - r.top, title: d.title, lines: [...SERIES.map((s) => [s.label, `${d[s.key + 'Pct']}% (${d[s.key]})`, s.color]), ['Attendance', `${d.percentage}%`]] })
  }
  const table = (
    <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">Class</th><th className="font-medium">Present</th><th className="font-medium">Late</th><th className="font-medium">Absent</th><th className="font-medium">Attendance</th></tr></thead>
      <tbody>{data.map((d) => <tr key={d.key} className="border-b last:border-0"><td className="py-2 font-medium">{d.title}</td><td>{d.present} ({d.presentPct}%)</td><td>{d.late} ({d.latePct}%)</td><td>{d.absent} ({d.absentPct}%)</td><td className="font-semibold">{d.percentage}%</td></tr>)}</tbody></table>
  )
  return (
    <ChartFrame title="Attendance by class" icon={BarChart3} legend={<Legend items={SERIES} />} table={table}>
      {!data.length ? <p className="py-10 text-center text-sm text-muted-foreground">No attendance has been recorded for these filters.</p> : (
        <div ref={box} className="relative overflow-x-auto" onMouseLeave={() => setTip(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-none" role="img" aria-label={`Attendance by class: ${data.map((d) => `${d.title} present ${d.presentPct}%, late ${d.latePct}%, absent ${d.absentPct}%`).join('; ')}`}>
            {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={L} x2={W - 8} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth="1" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">{v}%</text></g>)}
            {data.map((d, i) => {
              const gx = L + i * group + (group - (bw * 3 + 4)) / 2
              return (
                <g key={d.key}>
                  {SERIES.map((s, j) => {
                    const v = d[s.key + 'Pct'], x = gx + j * (bw + 2), top = y(v)
                    return (
                      <g key={s.key}>
                        <path d={ROUND_TOP(x, top, bw, T + plotH - top)} fill={s.color} />
                        <text x={x + bw / 2} y={top - 4} textAnchor="middle" fontSize="9.5" fontWeight="600" fill="var(--muted-foreground)">{v}</text>
                      </g>
                    )
                  })}
                  {/* hit target bigger than the marks */}
                  <rect x={L + i * group} y={T} width={group} height={plotH} fill="transparent" onMouseMove={(e) => show(e, d)} />
                  <text x={L + i * group + group / 2} y={H - B + 16} textAnchor="middle" fontSize="11" fontWeight="600" fill="var(--foreground)">{d.label}</text>
                </g>
              )
            })}
          </svg>
          <Tip tip={tip} />
        </div>
      )}
    </ChartFrame>
  )
}

/* ---------- attendance % over dates / weeks with the 75% threshold ---------- */
export function AttendanceTrend({ rows, points: given, threshold = 75, height = 220 }) {
  const pts = useMemo(() => given || trend(rows || []), [given, rows])
  const box = useRef(null)
  const [hover, setHover] = useState(null)
  const bw0 = useWidth(box, pts.length > 0)
  const W = Math.max(320, bw0, pts.length * 64), H = height, L = 34, R = 12, B = 34, T = 14
  const plotW = W - L - R, plotH = H - B - T
  const x = (i) => L + (pts.length < 2 ? plotW / 2 : (i / (pts.length - 1)) * plotW)
  const y = (v) => T + plotH - (v / 100) * plotH
  const line = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.percentage)}`).join('')
  const lateLine = pts.map((p, i) => `${i ? 'L' : 'M'}${x(i)},${y(p.latePercentage)}`).join('')
  const move = (e) => {
    const r = box.current.getBoundingClientRect()
    const px = ((e.clientX - r.left) / r.width) * W
    let best = 0
    pts.forEach((_, i) => { if (Math.abs(x(i) - px) < Math.abs(x(best) - px)) best = i })
    setHover(best)
  }
  const h = hover != null ? pts[hover] : null
  const below = pts.filter((p) => p.percentage < threshold).length
  const table = (
    <table className="w-full text-sm"><thead><tr className="border-b text-left text-xs text-muted-foreground"><th className="py-2 font-medium">{pts[0]?.mode === 'week' ? 'Week' : 'Date'}</th><th className="font-medium">Attendance</th><th className="font-medium">Late</th><th className="font-medium">Records</th></tr></thead>
      <tbody>{pts.map((p) => <tr key={p.key} className="border-b last:border-0"><td className="py-2 font-medium">{p.label}</td><td className={cn('font-semibold', p.percentage < threshold && 'text-danger-ink')}>{p.percentage}%</td><td>{p.latePercentage}%</td><td>{p.total}</td></tr>)}</tbody></table>
  )
  return (
    <ChartFrame title={`Attendance trend${pts[0]?.mode === 'week' ? ' by week' : ' by date'}`} icon={TrendingUp} table={table}
      legend={<Legend items={[{ label: 'Attendance %', color: 'var(--primary)', line: true }, { label: 'Late %', color: 'var(--chart-late)', line: true }, { label: `${threshold}% target`, color: 'var(--chart-absent)', line: true, dashed: true }]} />}>
      {!pts.length ? <p className="py-10 text-center text-sm text-muted-foreground">No attendance has been recorded for these filters.</p> : (
        <div ref={box} className="relative overflow-x-auto" onMouseMove={move} onMouseLeave={() => setHover(null)}>
          <svg viewBox={`0 0 ${W} ${H}`} width={W} height={H} className="block max-w-none" role="img" aria-label={`Attendance trend: ${pts.map((p) => `${p.label} ${p.percentage}%`).join(', ')}. ${below} point(s) below ${threshold}%.`}>
            {[0, 25, 50, 75, 100].map((v) => <g key={v}><line x1={L} x2={W - R} y1={y(v)} y2={y(v)} stroke="var(--border)" strokeWidth="1" /><text x={L - 6} y={y(v) + 4} textAnchor="end" fontSize="10" fill="var(--muted-foreground)">{v}%</text></g>)}
            <line x1={L} x2={W - R} y1={y(threshold)} y2={y(threshold)} stroke="var(--chart-absent)" strokeWidth="1.5" strokeDasharray="5 4" />
            <text x={W - R} y={y(threshold) - 5} textAnchor="end" fontSize="10" fontWeight="600" fill="var(--danger-ink)">{threshold}% target</text>
            {h && <line x1={x(hover)} x2={x(hover)} y1={T} y2={T + plotH} stroke="var(--muted-foreground)" strokeWidth="1" strokeDasharray="2 3" />}
            <path d={lateLine} fill="none" stroke="var(--chart-late)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            <path d={line} fill="none" stroke="var(--primary)" strokeWidth="2" strokeLinejoin="round" strokeLinecap="round" />
            {pts.map((p, i) => <circle key={p.key} cx={x(i)} cy={y(p.percentage)} r={hover === i ? 5.5 : 4} fill={p.percentage < threshold ? 'var(--chart-absent)' : 'var(--primary)'} stroke="var(--card)" strokeWidth="2" />)}
            {pts.map((p, i) => (pts.length <= 10 || i % Math.ceil(pts.length / 10) === 0) && <text key={p.key} x={x(i)} y={H - B + 16} textAnchor={pts.length > 1 && i === pts.length - 1 ? "end" : i === 0 && pts.length > 1 ? "start" : "middle"} fontSize="10" fill="var(--muted-foreground)">{p.label.replace('Wk of ', '')}</text>)}
          </svg>
          {h && <Tip tip={{ x: (x(hover) / W) * (box.current?.getBoundingClientRect().width || W), y: (y(h.percentage) / H) * (box.current?.getBoundingClientRect().height || H), title: h.label, lines: [['Attendance', `${h.percentage}%`, 'var(--primary)'], ['Late', `${h.latePercentage}%`, 'var(--chart-late)'], ['Records', h.total]] }} />}
        </div>
      )}
    </ChartFrame>
  )
}

/* both charts side by side, used on dashboards and the class attendance page */
export function AttendanceCharts({ rows, threshold = 75, className }) {
  return (
    <div className={cn('grid gap-6 lg:grid-cols-2', className)}>
      <AttendanceBars rows={rows} />
      <AttendanceTrend rows={rows} threshold={threshold} />
    </div>
  )
}
