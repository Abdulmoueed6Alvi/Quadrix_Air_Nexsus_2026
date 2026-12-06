import { jsPDF } from 'jspdf'
import autoTable from 'jspdf-autotable'

export function attendancePdf(cls, summary) {
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text('Attendance report', 14, 18)
  doc.setFontSize(10)
  doc.text(`${cls.title}${cls.course ? ' (' + cls.course + ')' : ''}${cls.section ? ' - Section ' + cls.section : ''}`, 14, 26)
  doc.text(`Faculty: ${cls.faculty?.name || ''}   Sessions with attendance: ${summary.sessions}   Threshold: ${summary.threshold}%`, 14, 32)
  doc.text(`Generated: ${new Date().toLocaleString()}`, 14, 38)
  autoTable(doc, {
    startY: 44,
    head: [['Student', 'Email', 'Present', 'Absent', '%', 'Below threshold']],
    body: summary.students.map((s) => [s.student.name || '', s.student.email, s.present, s.absent, s.percentage + '%', s.below ? 'YES' : '']),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 41, 59] },
  })
  doc.setFontSize(8)
  doc.text('QR-based attendance recording. It is not identity or presence verification.', 14, doc.internal.pageSize.height - 10)
  doc.save(`attendance-${(cls.course || cls.title).replace(/\s+/g, '-')}.pdf`)
}

export function participationPdf(session, rows, fmtDuration) {
  const doc = new jsPDF()
  doc.setFontSize(16)
  doc.text('Session participation history', 14, 18)
  doc.setFontSize(10)
  doc.text(`${session.className} - ${session.title}`, 14, 26)
  autoTable(doc, {
    startY: 32,
    head: [['Student', 'First join', 'Joins', 'Connected time', 'Intervals']],
    body: rows.map((r) => [
      r.student.name || r.student.email,
      new Date(r.firstJoin).toLocaleTimeString(),
      r.joins,
      fmtDuration(r.totalMs),
      r.intervals.map((i) => `${new Date(i.joinedAt).toLocaleTimeString()} - ${i.leftAt ? new Date(i.leftAt).toLocaleTimeString() : 'connected'}`).join('\n'),
    ]),
    styles: { fontSize: 9 },
    headStyles: { fillColor: [30, 41, 59] },
  })
  doc.setFontSize(8)
  doc.text('Connection history only. It does not prove attention or physical presence.', 14, doc.internal.pageSize.height - 10)
  doc.save('participation.pdf')
}
