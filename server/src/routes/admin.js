import { Router } from 'express'
import { z } from 'zod'
import { Attendance, AttendanceWindow, Audit, Class, Domain, Enrollment, Report, Session, User } from '../models.js'
import { audit, authenticate, HttpError, needUser, parse, role } from '../util.js'

const r = Router()
r.use(authenticate, needUser, role('admin'))

/* ---------- approved email domains (student / faculty) ---------- */
r.get('/domains', async (req, res) => res.json(await Domain.find().sort({ type: 1, domain: 1 })))

const domainSchema = z.object({
  type: z.enum(['student', 'faculty']),
  domain: z.string().trim().toLowerCase().regex(/^[a-z0-9.-]+\.[a-z]{2,}$/, 'e.g. au.std.aumc.pk').transform((d) => d.replace(/^@/, '')),
})
r.post('/domains', async (req, res) => {
  const body = parse(domainSchema, { ...req.body, domain: String(req.body?.domain || '').replace(/^@/, '') })
  const d = await Domain.create(body)
  await audit(req.user, 'domain.add', 'Domain', body)
  res.status(201).json(d)
})
r.patch('/domains/:id', async (req, res) => {
  const body = parse(z.object({ enabled: z.boolean().optional(), domain: z.string().trim().toLowerCase().optional() }), req.body)
  const d = await Domain.findByIdAndUpdate(req.params.id, body, { returnDocument: 'after' })
  if (!d) throw new HttpError(404, 'Domain not found')
  await audit(req.user, 'domain.update', 'Domain', { id: d._id, ...body })
  res.json(d)
})
r.delete('/domains/:id', async (req, res) => {
  const d = await Domain.findByIdAndDelete(req.params.id)
  if (d) await audit(req.user, 'domain.delete', 'Domain', { domain: d.domain, type: d.type })
  res.json({ ok: true })
})

/* ---------- users ---------- */
r.get('/users', async (req, res) => {
  const q = {}
  if (req.query.role) q.role = req.query.role
  if (req.query.status) q.status = req.query.status
  if (typeof req.query.department === 'string' && req.query.department) q.department = req.query.department
  if (typeof req.query.campus === 'string' && req.query.campus) q.campus = req.query.campus
  res.json(await User.find(q).sort({ createdAt: -1 }).limit(500))
})

// admin adds / invites a user directly; they get the role when they sign up with this email
r.post('/users', async (req, res) => {
  const body = parse(z.object({
    email: z.string().trim().toLowerCase().email(),
    name: z.string().trim().max(80).optional(),
    role: z.enum(['faculty', 'student', 'admin']),
    department: z.string().max(80).optional(),
    campus: z.string().max(80).optional(),
  }), req.body)
  if (await User.findOne({ email: body.email })) throw new HttpError(409, 'A user with this email already exists')
  const u = await User.create({ ...body, status: 'invited' })
  await audit(req.user, 'user.invite', 'User', { email: u.email, role: u.role })
  res.status(201).json(u)
})

r.patch('/users/:id', async (req, res) => {
  const body = parse(z.object({
    role: z.enum(['faculty', 'student', 'admin']).optional(),
    status: z.enum(['active', 'pending', 'suspended']).optional(),
    name: z.string().trim().max(80).optional(),
    department: z.string().max(80).optional(),
    campus: z.string().max(80).optional(),
  }), req.body)
  if (String(req.params.id) === String(req.user._id) && (body.status === 'suspended' || (body.role && body.role !== 'admin'))) {
    throw new HttpError(400, 'You cannot suspend or demote yourself')
  }
  const u = await User.findByIdAndUpdate(req.params.id, body, { returnDocument: 'after' })
  if (!u) throw new HttpError(404, 'User not found')
  await audit(req.user, 'user.update', 'User', { email: u.email, ...body })
  res.json(u)
})

/* ---------- audit trail & overview ---------- */
r.get('/audit', async (req, res) => res.json(await Audit.find().sort({ createdAt: -1 }).limit(200)))

r.get('/overview', async (req, res) => {
  const [students, faculty, pendingFaculty, classes, sessions, reports, openReports, present, total] = await Promise.all([
    User.countDocuments({ role: 'student' }),
    User.countDocuments({ role: 'faculty' }),
    User.countDocuments({ role: 'faculty', status: 'pending' }),
    Class.countDocuments(),
    Session.countDocuments(),
    Report.countDocuments(),
    Report.countDocuments({ status: { $in: ['submitted', 'under_review'] } }),
    Attendance.countDocuments({ status: { $in: ['present', 'late'] } }),
    Attendance.countDocuments(),
  ])
  const enrollments = await Enrollment.countDocuments({ status: 'enrolled' })
  const windows = await AttendanceWindow.countDocuments()
  res.json({ students, faculty, pendingFaculty, classes, sessions, enrollments, reports, openReports, attendanceWindows: windows, attendanceRecords: total, attendancePercent: total ? Math.round((present / total) * 100) : null })
})

export default r
