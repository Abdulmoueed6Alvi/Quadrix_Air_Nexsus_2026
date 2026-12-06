import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { GoogleGenAI } from '@google/genai'
import { Attendance, AttendanceWindow, Class, Enrollment, Message, Participation, Question, Resource, Session, User } from '../models.js'
import { audit, authenticate, HttpError, needUser, parse, role } from '../util.js'
import { notify } from '../notify.js'
import { notifyLive } from '../socket.js'

const studentsOf = (classId) => Enrollment.distinct('student', { class: classId, status: 'enrolled' })

const r = Router()
r.use(authenticate, needUser)

/* ---------- access helpers ---------- */
// returns the class and how the current user relates to it; throws 403/404 otherwise
export async function classAccess(user, classId) {
  const cls = await Class.findById(classId).populate('faculty', 'name email avatar')
  if (!cls) throw new HttpError(404, 'Class not found')
  const isOwner = String(cls.faculty._id) === String(user._id)
  const isAdmin = user.role === 'admin'
  let enrolled = false
  if (user.role === 'student') {
    enrolled = !!(await Enrollment.findOne({ class: cls._id, student: user._id, status: 'enrolled' }))
  }
  if (!isOwner && !isAdmin && !enrolled) throw new HttpError(403, 'You do not have access to this class')
  return { cls, isOwner, isAdmin, enrolled }
}
const staff = (a) => a.isOwner || a.isAdmin
async function sessionAccess(user, sessionId) {
  const session = await Session.findById(sessionId)
  if (!session) throw new HttpError(404, 'Session not found')
  return { session, ...(await classAccess(user, session.class)) }
}
function ownerOnly(a) {
  if (!a.isOwner) throw new HttpError(403, 'Only the class faculty can do this')
}
const LATE_AFTER_MS = 10 * 60_000
const code6 = () => crypto.randomBytes(4).toString('hex').slice(0, 6).toUpperCase()
const io = (req) => req.app.get('io')

/* ---------- classes ---------- */
r.get('/classes', async (req, res) => {
  const u = req.user
  let classes
  if (u.role === 'admin') classes = await Class.find().populate('faculty', 'name email avatar').sort({ createdAt: -1 })
  else if (u.role === 'faculty') classes = await Class.find({ faculty: u._id }).populate('faculty', 'name email avatar').sort({ createdAt: -1 })
  else {
    const en = await Enrollment.find({ student: u._id, status: 'enrolled' })
    classes = await Class.find({ _id: { $in: en.map((e) => e.class) } }).populate('faculty', 'name email avatar').select('-code').sort({ createdAt: -1 })
  }
  res.json(classes)
})

r.post('/classes', role('faculty'), async (req, res) => {
  const body = parse(z.object({
    title: z.string().trim().min(2).max(120),
    course: z.string().trim().max(60).optional(),
    section: z.string().trim().max(30).optional(),
    schedule: z.string().trim().max(120).optional(),
  }), req.body)
  const cls = await Class.create({ ...body, faculty: req.user._id, code: code6() })
  await audit(req.user, 'class.create', 'Class', { id: cls._id, title: cls.title })
  res.status(201).json(cls)
})

// student joins with the faculty-provided code
r.post('/classes/join', role('student'), async (req, res) => {
  const { code } = parse(z.object({ code: z.string().trim().min(4).max(12) }), req.body)
  const cls = await Class.findOne({ code: code.toUpperCase() })
  if (!cls) throw new HttpError(404, 'No class with this code')
  const existing = await Enrollment.findOne({ class: cls._id, student: req.user._id })
  if (existing?.status === 'removed') throw new HttpError(403, 'You were removed from this class. Contact your faculty or an administrator.')
  if (!existing) await Enrollment.create({ class: cls._id, student: req.user._id, method: 'code' })
  await audit(req.user, 'enrollment.join', 'Class', { class: cls._id, method: 'code' })
  res.json({ ok: true, classId: cls._id, title: cls.title })
})

r.get('/classes/:id', async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  const cls = a.cls.toObject()
  if (!staff(a)) delete cls.code
  res.json({ ...cls, isOwner: a.isOwner })
})

r.get('/classes/:id/roster', async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  const all = await Enrollment.find({ class: a.cls._id }).populate('student', 'name email department avatar').populate('removedBy', 'name').sort({ createdAt: 1 })
  res.json(all)
})

// faculty adds a registered student by email
r.post('/classes/:id/students', role('faculty'), async (req, res) => {
  ownerOnly(await classAccess(req.user, req.params.id))
  const { email } = parse(z.object({ email: z.string().trim().toLowerCase().email() }), req.body)
  const student = await User.findOne({ email, role: 'student' })
  if (!student) throw new HttpError(404, 'No registered student with this email. Ask them to register first.')
  const existing = await Enrollment.findOne({ class: req.params.id, student: student._id })
  if (existing?.status === 'removed') throw new HttpError(403, 'This student was removed. An administrator can reinstate them.')
  if (!existing) await Enrollment.create({ class: req.params.id, student: student._id, method: 'faculty' })
  await audit(req.user, 'enrollment.add', 'Class', { class: req.params.id, student: email })
  res.status(201).json({ ok: true })
})

// remove from this class only; attendance and participation history is kept
r.delete('/classes/:id/students/:studentId', role('faculty'), async (req, res) => {
  ownerOnly(await classAccess(req.user, req.params.id))
  const { reason } = parse(z.object({ reason: z.string().trim().max(300).optional() }), req.body)
  const en = await Enrollment.findOneAndUpdate(
    { class: req.params.id, student: req.params.studentId, status: 'enrolled' },
    { status: 'removed', removedBy: req.user._id, removedAt: new Date(), removeReason: reason },
    { returnDocument: 'after' },
  )
  if (!en) throw new HttpError(404, 'Student is not enrolled')
  await audit(req.user, 'enrollment.remove', 'Class', { class: req.params.id, student: req.params.studentId, reason })
  res.json({ ok: true })
})

r.post('/classes/:id/students/:studentId/reinstate', role('admin'), async (req, res) => {
  const en = await Enrollment.findOneAndUpdate(
    { class: req.params.id, student: req.params.studentId, status: 'removed' },
    { status: 'enrolled', $unset: { removedBy: 1, removedAt: 1, removeReason: 1 } },
    { returnDocument: 'after' },
  )
  if (!en) throw new HttpError(404, 'No removed enrollment found')
  await audit(req.user, 'enrollment.reinstate', 'Class', { class: req.params.id, student: req.params.studentId })
  res.json({ ok: true })
})

/* ---------- sessions (live classes) ---------- */
r.get('/classes/:id/sessions', async (req, res) => {
  await classAccess(req.user, req.params.id)
  res.json(await Session.find({ class: req.params.id }).sort({ startsAt: -1 }))
})

r.post('/classes/:id/sessions', role('faculty'), async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  ownerOnly(a)
  const body = parse(z.object({ title: z.string().trim().min(2).max(120), startsAt: z.coerce.date() }), req.body)
  const s = await Session.create({ ...body, class: req.params.id })
  await audit(req.user, 'session.create', 'Session', { id: s._id, class: req.params.id })
  await notify(io(req), await studentsOf(a.cls._id), {
    kind: 'session', title: `New session in ${a.cls.title}`,
    body: `${s.title} · ${s.startsAt.toUTCString().slice(0, 22)} UTC`, link: `/classes/${a.cls._id}`,
  })
  res.status(201).json(s)
})

// live + upcoming sessions across my classes (dashboard)
r.get('/sessions/upcoming', async (req, res) => {
  const u = req.user
  let classIds
  if (u.role === 'admin') classIds = await Class.distinct('_id')
  else if (u.role === 'faculty') classIds = await Class.distinct('_id', { faculty: u._id })
  else classIds = await Enrollment.distinct('class', { student: u._id, status: 'enrolled' })
  const list = await Session.find({ class: { $in: classIds }, status: { $ne: 'ended' } }).populate('class', 'title').sort({ status: 1, startsAt: 1 }).limit(10)
  res.json(list.sort((a, b) => (a.status === 'live' ? -1 : 0) - (b.status === 'live' ? -1 : 0)))
})

r.get('/sessions/:id', async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  res.json({ ...a.session.toObject(), className: a.cls.title, isOwner: a.isOwner, role: a.isOwner ? 'teacher' : a.isAdmin ? 'observer' : 'student' })
})

r.post('/sessions/:id/start', role('faculty'), async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  ownerOnly(a)
  if (a.session.status === 'ended') throw new HttpError(400, 'Session already ended')
  const wasLive = a.session.status === 'live'
  a.session.status = 'live'
  a.session.startedAt ||= new Date()
  await a.session.save()
  if (!wasLive) await notifyLive(io(req), a.session, a.cls)
  io(req)?.to('session:' + a.session._id).emit('session:status', { status: 'live' })
  res.json(a.session)
})

r.post('/sessions/:id/end', role('faculty'), async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  ownerOnly(a)
  a.session.status = 'ended'
  a.session.endedAt = new Date()
  await a.session.save()
  await Participation.updateMany({ session: a.session._id, leftAt: null }, { leftAt: new Date() })
  io(req)?.to('session:' + a.session._id).emit('session:status', { status: 'ended' })
  res.json(a.session)
})

/* ---------- QR attendance ---------- */
r.post('/sessions/:id/attendance/start', role('faculty'), async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  ownerOnly(a)
  const { minutes } = parse(z.object({ minutes: z.number().int().min(1).max(60).default(5) }), req.body)
  const w = await AttendanceWindow.create({
    session: a.session._id, class: a.cls._id, createdBy: req.user._id,
    token: crypto.randomBytes(9).toString('base64url'), expiresAt: new Date(Date.now() + minutes * 60_000),
  })
  await audit(req.user, 'attendance.start', 'Session', { session: a.session._id, minutes })
  res.status(201).json({ token: w.token, expiresAt: w.expiresAt, serverNow: new Date() })
})

r.get('/sessions/:id/attendance/window', async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  const w = await AttendanceWindow.findOne({ session: a.session._id, expiresAt: { $gt: new Date() } }).sort({ createdAt: -1 })
  res.json(w ? { token: w.token, expiresAt: w.expiresAt, serverNow: new Date() } : null)
})

// student scans the QR code
r.post('/attendance/mark', role('student'), async (req, res) => {
  const { token } = parse(z.object({ token: z.string().min(6).max(64) }), req.body)
  const w = await AttendanceWindow.findOne({ token })
  if (!w) throw new HttpError(404, 'Invalid attendance code')
  if (w.expiresAt < new Date()) throw new HttpError(410, 'This attendance window has expired')
  const en = await Enrollment.findOne({ class: w.class, student: req.user._id, status: 'enrolled' })
  if (!en) throw new HttpError(403, 'You are not enrolled in this class')
  // 0-10 minutes after the class started = present, later = late
  const session = await Session.findById(w.session)
  const started = (session?.startedAt || session?.startsAt)?.getTime()
  const status = started && Date.now() - started > LATE_AFTER_MS ? 'late' : 'present'
  try {
    await Attendance.create({ session: w.session, class: w.class, student: req.user._id, status, method: 'qr' })
  } catch (e) {
    if (e.code !== 11000) throw e
    // a record exists: a scan may upgrade an "absent" (student arrived after being marked absent), never change present/late
    const upgraded = await Attendance.findOneAndUpdate(
      { session: w.session, student: req.user._id, status: 'absent' },
      { $set: { status, method: 'qr', at: new Date() }, $unset: { markedBy: 1 } }, { new: true })
    if (!upgraded) throw new HttpError(409, 'Your attendance is already recorded for this session')
  }
  const cls = await Class.findById(w.class)
  res.status(201).json({ ok: true, className: cls?.title, status, sessionTitle: session?.title, at: new Date() })
})

// attendance list for one session: every enrolled student with their status
r.get('/sessions/:id/attendance', async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  const [enrolled, records] = await Promise.all([
    Enrollment.find({ class: a.cls._id, status: 'enrolled' }).populate('student', 'name email avatar'),
    Attendance.find({ session: a.session._id }),
  ])
  const byStudent = new Map(records.map((x) => [String(x.student), x]))
  res.json(enrolled.map((e) => {
    const rec = byStudent.get(String(e.student._id))
    return { student: e.student, status: rec?.status || 'absent', method: rec?.method || null, at: rec?.at || null }
  }))
})

// faculty marks / corrects a record
r.put('/sessions/:id/attendance/:studentId', role('faculty'), async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  ownerOnly(a)
  const { status } = parse(z.object({ status: z.enum(['present', 'late', 'absent']) }), req.body)
  const en = await Enrollment.findOne({ class: a.cls._id, student: req.params.studentId, status: 'enrolled' })
  if (!en) throw new HttpError(404, 'Student is not enrolled')
  await Attendance.findOneAndUpdate(
    { session: a.session._id, student: req.params.studentId },
    { status, method: 'manual', markedBy: req.user._id, class: a.cls._id, at: new Date() },
    { upsert: true },
  )
  await audit(req.user, 'attendance.correct', 'Session', { session: a.session._id, student: req.params.studentId, status })
  res.json({ ok: true })
})

async function summaryFor(classId, threshold = 75) {
  const windows = await AttendanceWindow.distinct('session', { class: classId })
  const conducted = windows.length
  const [enrolled, records] = await Promise.all([
    Enrollment.find({ class: classId, status: 'enrolled' }).populate('student', 'name email avatar'),
    Attendance.find({ class: classId, session: { $in: windows } }),
  ])
  const students = enrolled.map((e) => {
    const mine = records.filter((x) => String(x.student) === String(e.student._id))
    const present = mine.filter((x) => x.status !== 'absent').length // attended (on time or late)
    const late = mine.filter((x) => x.status === 'late').length
    const pct = conducted ? Math.round((present / conducted) * 100) : 0
    return { student: e.student, present, late, onTime: present - late, absent: conducted - present, percentage: pct, below: conducted > 0 && pct < threshold }
  })
  return { sessions: conducted, threshold, students }
}

r.get('/classes/:id/attendance-summary', async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  res.json(await summaryFor(a.cls._id, Number(req.query.threshold) || 75))
})

// a student's own attendance in a class
r.get('/classes/:id/my-attendance', role('student'), async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  const s = await summaryFor(a.cls._id)
  res.json({ sessions: s.sessions, ...(s.students.find((x) => String(x.student._id) === String(req.user._id)) || { present: 0, absent: 0, percentage: 0 }) })
})

/* ---------- live-class participation log (connection history) ---------- */
r.get('/sessions/:id/participation', async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  const rows = await Participation.find({ session: a.session._id }).populate('student', 'name email avatar').sort({ joinedAt: 1 })
  const now = Date.now()
  const map = new Map()
  for (const p of rows) {
    const key = String(p.student._id)
    const entry = map.get(key) || { student: p.student, firstJoin: p.joinedAt, joins: 0, totalMs: 0, connected: false, intervals: [] }
    const end = p.leftAt ? p.leftAt.getTime() : now
    entry.joins += 1
    entry.totalMs += end - p.joinedAt.getTime()
    if (!p.leftAt) entry.connected = true
    entry.intervals.push({ joinedAt: p.joinedAt, leftAt: p.leftAt || null, ms: end - p.joinedAt.getTime() })
    map.set(key, entry)
  }
  res.json({ note: 'Connection history only. It does not prove attention.', students: [...map.values()] })
})

r.get('/sessions/:id/questions', async (req, res) => {
  const a = await sessionAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  res.json(await Question.find({ session: a.session._id }).sort({ createdAt: 1 }))
})

/* ---------- learning resources ---------- */
r.get('/classes/:id/resources', async (req, res) => {
  await classAccess(req.user, req.params.id)
  res.json(await Resource.find({ class: req.params.id }).sort({ createdAt: -1 }))
})
r.post('/classes/:id/resources', role('faculty'), async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  ownerOnly(a)
  const body = parse(z.object({
    title: z.string().trim().min(1).max(120),
    topic: z.string().trim().max(80).optional(),
    url: z.string().url().max(500),
    kind: z.string().max(20).optional(),
  }), req.body)
  const doc = await Resource.create({ ...body, class: req.params.id, uploadedBy: req.user._id })
  await notify(io(req), await studentsOf(a.cls._id), { kind: 'resource', title: `New resource in ${a.cls.title}`, body: doc.title, link: `/classes/${a.cls._id}?tab=resources` })
  res.status(201).json(doc)
})
r.delete('/classes/:id/resources/:rid', role('faculty'), async (req, res) => {
  ownerOnly(await classAccess(req.user, req.params.id))
  await Resource.deleteOne({ _id: req.params.rid, class: req.params.id })
  res.json({ ok: true })
})

/* ---------- class chat history ---------- */
r.get('/classes/:id/messages', async (req, res) => {
  await classAccess(req.user, req.params.id)
  const q = { class: req.params.id }
  if (req.query.session) q.session = req.query.session
  res.json(await Message.find(q).sort({ createdAt: -1 }).limit(100).then((m) => m.reverse()))
})
// teacher hides a message from the normal view (a report keeps its own copy)
r.delete('/messages/:id', role('faculty'), async (req, res) => {
  const m = await Message.findById(req.params.id)
  if (!m) throw new HttpError(404, 'Message not found')
  ownerOnly(await classAccess(req.user, m.class))
  m.deleted = true
  await m.save()
  await audit(req.user, 'message.delete', 'Message', { id: m._id })
  res.json({ ok: true })
})

/* ---------- analytics ---------- */
r.get('/overview', role('faculty'), async (req, res) => {
  const classes = await Class.find({ faculty: req.user._id })
  const ids = classes.map((c) => c._id)
  const [students, sessions, live] = await Promise.all([
    Enrollment.distinct('student', { class: { $in: ids }, status: 'enrolled' }),
    Session.countDocuments({ class: { $in: ids } }),
    Session.countDocuments({ class: { $in: ids }, status: 'live' }),
  ])
  res.json({ classes: classes.length, students: students.length, sessions, live })
})

// attendance per class for dashboards and reports: admin = all classes, faculty = own, student = own record
r.get('/analytics/attendance', async (req, res) => {
  const u = req.user
  const threshold = Number(req.query.threshold) || 75
  let classes
  if (u.role === 'admin') classes = await Class.find().select('title course section faculty')
  else if (u.role === 'faculty') classes = await Class.find({ faculty: u._id }).select('title course section faculty')
  else classes = await Class.find({ _id: { $in: await Enrollment.distinct('class', { student: u._id, status: 'enrolled' }) } }).select('title course section faculty')
  const out = []
  for (const c of classes) {
    const s = await summaryFor(c._id, threshold)
    const rows = u.role === 'student' ? s.students.filter((x) => String(x.student._id) === String(u._id)) : s.students
    const sum = (k) => rows.reduce((t, x) => t + x[k], 0)
    const possible = s.sessions * rows.length
    out.push({
      class: { _id: c._id, title: c.title, course: c.course, section: c.section },
      sessions: s.sessions, students: rows.length,
      onTime: sum('onTime'), late: sum('late'), absent: sum('absent'),
      percentage: possible ? Math.round((sum('present') / possible) * 100) : null,
      low: u.role === 'student' ? [] : rows.filter((x) => x.below).map((x) => ({ student: x.student, percentage: x.percentage, late: x.late, absent: x.absent })),
    })
  }
  res.json({ threshold, classes: out })
})

// short AI explanation of attendance patterns (assistance only)
r.post('/classes/:id/ai-insight', async (req, res) => {
  const a = await classAccess(req.user, req.params.id)
  if (!staff(a)) throw new HttpError(403, 'Forbidden')
  const s = await summaryFor(a.cls._id)
  const lines = s.students.map((x) => `${x.student.name || x.student.email}: ${x.present}/${s.sessions} (${x.percentage}%)`).join('\n')
  const fallback = () => {
    const low = s.students.filter((x) => x.below).map((x) => x.student.name || x.student.email)
    const avg = s.students.length ? Math.round(s.students.reduce((t, x) => t + x.percentage, 0) / s.students.length) : 0
    return `Average attendance is ${avg}% over ${s.sessions} session(s). ${low.length ? 'Below ' + s.threshold + '%: ' + low.join(', ') + '.' : 'No student is below the threshold.'}`
  }
  if (!s.sessions || !process.env.AI_API_KEY) return res.json({ text: fallback(), source: 'rules' })
  const prompt = `You help a university teacher. Class "${a.cls.title}", ${s.sessions} attendance sessions. Attendance per student:\n${lines}\nIn 3 short sentences, describe the pattern and name students who may need attention. This is only assistance, not an academic decision.`
  const ai = new GoogleGenAI({ apiKey: process.env.AI_API_KEY })
  for (const model of [process.env.AI_MODEL, process.env.AI_MODEL_FALLBACK].filter(Boolean)) {
    try {
      const out = await ai.models.generateContent({ model, contents: prompt })
      if (out.text) return res.json({ text: out.text.trim(), source: model })
    } catch { /* try next model */ }
  }
  res.json({ text: fallback(), source: 'rules' })
})

export default r
