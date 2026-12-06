// PDF reports and receipts (jsPDF). Clean "receipt" layout: generic UVC mark (or nothing for a custom logo),
// university name, reference number, details, summary, table and page numbers.
import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

const TEAL = [15, 45, 77], INK = [15, 30, 46], GREY = [90, 107, 125], SOFT = [232, 238, 245], AMBER = [217, 119, 6]
const C_PRESENT = [27, 122, 77], C_LATE = [183, 121, 31], C_ABSENT = [180, 35, 24], RULE = [226, 232, 240]
const university = () => { try { return JSON.parse(localStorage.getItem('uvc-university'))?.name || 'Your University' } catch { return 'Your University' } }

export function reportRef(prefix = 'RPT') {
  const d = new Date()
  const ymd = `${d.getFullYear()}${String(d.getMonth() + 1).padStart(2, '0')}${String(d.getDate()).padStart(2, '0')}`
  return `${prefix}-${ymd}-${Math.random().toString(36).slice(2, 6).toUpperCase()}`
}

function mark(doc, x, y, s = 28) {
  doc.setFillColor(...TEAL); doc.roundedRect(x, y, s, s, 6, 6, 'F')
  doc.setTextColor(255, 255, 255); doc.setFont('helvetica', 'bold'); doc.setFontSize(s * 0.34)
  doc.text('UVC', x + s / 2, y + s / 2 + s * 0.06, { align: 'center' })
  doc.setFillColor(...AMBER); doc.roundedRect(x + s * 0.31, y + s * 0.68, s * 0.38, s * 0.05, 1, 1, 'F')
}

// grouped bars: Present / Late / Absent % per class (light-theme status colours, 2pt gaps, legend)
function drawBars(doc, data, x, y, w, h) {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text('Attendance by class', x, y)
  legend(doc, [['Present', C_PRESENT], ['Late', C_LATE], ['Absent', C_ABSENT]], x + w, y)
  const L = 26, T = y + 14, ph = h - 40, pw = w - L
  axis(doc, x + L, T, pw, ph)
  if (!data.length) return
  const g = pw / data.length, bw = Math.min(16, (g - 14) / 3)
  data.forEach((d, i) => {
    const gx = x + L + i * g + (g - (bw * 3 + 4)) / 2
    ;[['presentPct', C_PRESENT], ['latePct', C_LATE], ['absentPct', C_ABSENT]].forEach(([k, c], j) => {
      const bh = (d[k] / 100) * ph, bx = gx + j * (bw + 2)
      if (bh > 0) { doc.setFillColor(...c); doc.rect(bx, T + ph - bh, bw, bh, 'F') }
      doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...GREY); doc.text(String(d[k]), bx + bw / 2, T + ph - bh - 2, { align: 'center' })
    })
    doc.setFont('helvetica', 'bold'); doc.setFontSize(7.5); doc.setTextColor(...INK)
    doc.text(doc.splitTextToSize(String(d.label), g - 4)[0], x + L + i * g + g / 2, T + ph + 11, { align: 'center' })
  })
}
// attendance % trend with the dashed threshold line
function drawTrend(doc, pts, threshold, x, y, w, h) {
  doc.setFont('helvetica', 'bold'); doc.setFontSize(10); doc.setTextColor(...INK); doc.text('Attendance trend' + (pts[0]?.mode === 'week' ? ' (by week)' : ' (by date)'), x, y)
  legend(doc, [['Attendance %', TEAL], ['Late %', C_LATE], [threshold + '% target', C_ABSENT]], x + w, y + 12)
  const L = 26, T = y + 22, ph = h - 48, pw = w - L - 6
  axis(doc, x + L, T, pw + 6, ph)
  const px = (i) => x + L + (pts.length < 2 ? pw / 2 : (i / (pts.length - 1)) * pw), py = (v) => T + ph - (v / 100) * ph
  doc.setDrawColor(...C_ABSENT); doc.setLineWidth(1); doc.setLineDashPattern([4, 3], 0); doc.line(x + L, py(threshold), x + L + pw + 6, py(threshold)); doc.setLineDashPattern([], 0)
  const path = (key, c) => { doc.setDrawColor(...c); doc.setLineWidth(1.5); for (let i = 1; i < pts.length; i++) doc.line(px(i - 1), py(pts[i - 1][key]), px(i), py(pts[i][key])) }
  path('latePercentage', C_LATE); path('percentage', TEAL)
  const every = Math.max(1, Math.ceil(pts.length / 8))
  pts.forEach((p, i) => {
    doc.setFillColor(...(p.percentage < threshold ? C_ABSENT : TEAL)); doc.circle(px(i), py(p.percentage), 2.6, 'F')
    if (i % every === 0) { doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...GREY); doc.text(p.label.replace('Wk of ', ''), px(i), T + ph + 11, { align: 'center' }) }
  })
  doc.setLineWidth(0.5)
}
function axis(doc, x, y, w, h) {
  doc.setLineWidth(0.5); doc.setDrawColor(...RULE)
  ;[0, 25, 50, 75, 100].forEach((v) => {
    const yy = y + h - (v / 100) * h
    doc.line(x, yy, x + w, yy); doc.setFont('helvetica', 'normal'); doc.setFontSize(6.5); doc.setTextColor(...GREY); doc.text(v + '%', x - 4, yy + 2, { align: 'right' })
  })
}
function legend(doc, items, right, y) {
  doc.setFont('helvetica', 'normal'); doc.setFontSize(7)
  let x = right
  for (const [label, c] of [...items].reverse()) {
    x -= doc.getTextWidth(label)
    doc.setTextColor(...GREY); doc.text(label, x, y); x -= 10
    doc.setFillColor(...c); doc.rect(x, y - 6, 7, 7, 'F'); x -= 10
  }
}

// returns { doc, ref, filename, save(), data() }
// charts: { bars: byClass(rows), trend: trend(rows), threshold } draws both charts above the table
export function buildReport({ title, subtitle, meta = [], summary = [], columns, rows, note, prefix = 'RPT', filename, landscape = false, charts }) {
  const doc = new jsPDF({ unit: 'pt', format: 'a4', orientation: landscape ? 'landscape' : 'portrait' })
  const W = doc.internal.pageSize.getWidth(), H = doc.internal.pageSize.getHeight(), M = 40
  const ref = reportRef(prefix)
  doc.setFillColor(...TEAL); doc.rect(0, 0, W, 6, 'F')
  mark(doc, M, 26)
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(11); doc.text('Unified Virtual Campus', M + 38, 38)
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY); doc.text(university(), M + 38, 51)
  // reference box
  doc.setDrawColor(...TEAL); doc.setLineDashPattern([3, 2], 0); doc.roundedRect(W - M - 170, 22, 170, 36, 6, 6, 'S'); doc.setLineDashPattern([], 0)
  doc.setFontSize(8); doc.text('REFERENCE', W - M - 160, 35); doc.setFont('courier', 'bold'); doc.setFontSize(11); doc.setTextColor(...TEAL); doc.text(ref, W - M - 160, 50)
  // title
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(20); doc.text(title, M, 92)
  let y = 108
  if (subtitle) { doc.setFont('helvetica', 'normal'); doc.setFontSize(10.5); doc.setTextColor(...GREY); doc.text(doc.splitTextToSize(subtitle, W - 2 * M), M, y); y += 16 }
  // meta grid
  const all = [...meta, ['Generated', new Date().toLocaleString()]]
  const colW = (W - 2 * M) / 3
  all.forEach(([k, v], i) => {
    const cx = M + (i % 3) * colW, cy = y + 14 + Math.floor(i / 3) * 30
    doc.setFontSize(8); doc.setTextColor(...GREY); doc.setFont('helvetica', 'normal'); doc.text(String(k).toUpperCase(), cx, cy)
    doc.setFontSize(10.5); doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.text(doc.splitTextToSize(String(v ?? '-'), colW - 10)[0], cx, cy + 13)
  })
  y += 14 + Math.ceil(all.length / 3) * 30
  // summary tiles
  if (summary.length) {
    const tw = (W - 2 * M - (summary.length - 1) * 8) / summary.length
    summary.forEach(([k, v], i) => {
      const x = M + i * (tw + 8)
      doc.setFillColor(...SOFT); doc.roundedRect(x, y, tw, 46, 6, 6, 'F')
      doc.setFontSize(8); doc.setTextColor(...GREY); doc.setFont('helvetica', 'normal'); doc.text(String(k).toUpperCase(), x + 10, y + 16)
      doc.setFontSize(16); doc.setTextColor(...TEAL); doc.setFont('helvetica', 'bold'); doc.text(String(v), x + 10, y + 36)
    })
    y += 60
  }
  if (charts && (charts.bars?.length || charts.trend?.length)) {
    const ch = 180, gap = 24, both = charts.bars && charts.trend
    if (y + ch > H - 60) { doc.addPage(); y = 50 }
    const cw = both ? (W - 2 * M - gap) / 2 : W - 2 * M
    if (charts.bars) drawBars(doc, charts.bars, M, y + 10, cw, ch)
    if (charts.trend) drawTrend(doc, charts.trend, charts.threshold ?? 75, both ? M + cw + gap : M, y + 10, cw, ch)
    y += ch + 16
  }
  autoTable(doc, {
    startY: y, head: [columns], body: rows, margin: { left: M, right: M, bottom: 50 },
    styles: { fontSize: 9, cellPadding: 5, textColor: INK, lineColor: RULE, lineWidth: 0.5 },
    headStyles: { fillColor: TEAL, textColor: 255, fontStyle: 'bold' },
    alternateRowStyles: { fillColor: [245, 247, 250] },
    didParseCell: (d) => {
      if (d.section !== 'body') return
      const v = String(d.cell.raw).toLowerCase()
      if (v === 'present') d.cell.styles.textColor = [27, 122, 77]
      if (v === 'late') d.cell.styles.textColor = [138, 90, 18]
      if (v === 'present' || v === 'late' || v === 'absent') d.cell.styles.fontStyle = 'bold'
      if (v === 'absent' || v === 'yes') d.cell.styles.textColor = [180, 35, 24]
    },
  })
  const pages = doc.getNumberOfPages()
  for (let i = 1; i <= pages; i++) {
    doc.setPage(i); doc.setFontSize(8); doc.setTextColor(...GREY); doc.setFont('helvetica', 'normal')
    doc.text(note || 'Generated by Unified Virtual Campus.', M, H - 24)
    doc.text(`${ref} · Page ${i} of ${pages}`, W - M, H - 24, { align: 'right' })
  }
  const name = (filename || title).replace(/[^\w-]+/g, '-').replace(/-+/g, '-').toLowerCase() + '.pdf'
  return { doc, ref, filename: name, save: () => doc.save(name), data: () => doc.output('arraybuffer') }
}

// small printed receipt (attendance confirmation)
export function attendanceReceipt({ ref, name, email, className, sessionTitle, status, at }) {
  const doc = new jsPDF({ unit: 'pt', format: [300, 440] })
  const W = 300
  doc.setFillColor(...TEAL); doc.rect(0, 0, W, 6, 'F')
  mark(doc, W / 2 - 16, 22, 32)
  doc.setTextColor(...INK); doc.setFont('helvetica', 'bold'); doc.setFontSize(13); doc.text('Attendance receipt', W / 2, 78, { align: 'center' })
  doc.setFont('helvetica', 'normal'); doc.setFontSize(9); doc.setTextColor(...GREY); doc.text(university(), W / 2, 92, { align: 'center' })
  doc.setDrawColor(...GREY); doc.setLineDashPattern([2, 2], 0); doc.line(20, 104, W - 20, 104)
  const rows = [['Reference', ref], ['Name', name], ['Email', email], ['Class', className], ['Session', sessionTitle], ['Status', status], ['Recorded', new Date(at).toLocaleString()]]
  let y = 124
  for (const [k, v] of rows) {
    doc.setFontSize(8); doc.setTextColor(...GREY); doc.text(k.toUpperCase(), 20, y)
    doc.setFontSize(10); doc.setTextColor(...(k === 'Status' ? (status === 'Late' ? [138, 90, 18] : [27, 122, 77]) : INK)); doc.setFont(k === 'Reference' ? 'courier' : 'helvetica', 'bold')
    doc.text(doc.splitTextToSize(String(v || '-'), W - 40)[0], 20, y + 13); doc.setFont('helvetica', 'normal')
    y += 34
  }
  doc.line(20, y, W - 20, y)
  doc.setFontSize(8); doc.setTextColor(...GREY)
  doc.text(doc.splitTextToSize('0-10 minutes after start = Present, later = Late. QR attendance records a scan; it is not identity verification.', W - 40), 20, y + 16)
  doc.save(`attendance-receipt-${ref}.pdf`)
}

/* ---------- existing exports, now using the shared layout ---------- */
export function attendancePdf(cls, summary) {
  const avg = summary.students.length ? Math.round(summary.students.reduce((t, s) => t + s.percentage, 0) / summary.students.length) : 0
  return buildReport({
    title: 'Class attendance summary', prefix: 'ATT', filename: `attendance-${cls.course || cls.title}`,
    subtitle: `${cls.title}${cls.course ? ' (' + cls.course + ')' : ''}${cls.section ? ', section ' + cls.section : ''}`,
    meta: [['Teacher', cls.faculty?.name], ['Sessions with attendance', summary.sessions], ['Low threshold', summary.threshold + '%']],
    summary: [['Students', summary.students.length], ['Average', avg + '%'], ['Below threshold', summary.students.filter((s) => s.below).length]],
    columns: ['Student', 'Email', 'On time', 'Late', 'Absent', 'Attendance', 'Below'],
    rows: summary.students.map((s) => [s.student.name || '', s.student.email, s.onTime ?? s.present, s.late ?? 0, s.absent, s.percentage + '%', s.below ? 'YES' : '']),
    note: 'QR-based attendance. 0-10 min = present, later = late. Not identity verification.',
  })
}

export function participationPdf(session, rows, fmtDuration) {
  return buildReport({
    title: 'Session join and leave log', prefix: 'LOG', filename: `log-${session.title}`,
    subtitle: `${session.className} · ${session.title}`,
    meta: [['Started', session.startedAt ? new Date(session.startedAt).toLocaleString() : '-'], ['Ended', session.endedAt ? new Date(session.endedAt).toLocaleString() : 'Still live'], ['Students connected', rows.length]],
    columns: ['Student', 'First join', 'Last leave', 'Joins', 'Total minutes', 'Intervals'],
    rows: rows.map((r) => [
      r.student.name || r.student.email,
      new Date(r.firstJoin).toLocaleTimeString(),
      r.intervals.at(-1)?.leftAt ? new Date(r.intervals.at(-1).leftAt).toLocaleTimeString() : 'connected',
      r.joins, Math.round(r.totalMs / 60000),
      r.intervals.map((i) => `${new Date(i.joinedAt).toLocaleTimeString()} - ${i.leftAt ? new Date(i.leftAt).toLocaleTimeString() : 'now'} (${fmtDuration(i.ms)})`).join('\n'),
    ]),
    note: 'Connection history only. It does not prove attention or physical presence.',
  })
}
