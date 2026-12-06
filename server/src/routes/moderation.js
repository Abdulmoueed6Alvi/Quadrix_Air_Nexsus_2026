import { Router } from 'express'
import { z } from 'zod'
import { Class, Enrollment, Message, Report, User } from '../models.js'
import { audit, authenticate, HttpError, needUser, parse, role } from '../util.js'

const r = Router()
r.use(authenticate, needUser)

// Teacher reports a student, or one specific message (the exact text is copied into the report).
r.post('/reports', role('faculty'), async (req, res) => {
  const body = parse(z.object({
    type: z.enum(['student', 'message']),
    studentId: z.string(),
    classId: z.string(),
    sessionId: z.string().optional(),
    messageId: z.string().optional(),
    reason: z.string().trim().min(3).max(120),
    description: z.string().trim().max(1500).optional(),
  }), req.body)

  const cls = await Class.findById(body.classId)
  if (!cls || String(cls.faculty) !== String(req.user._id)) throw new HttpError(403, 'You can only report students of your own classes')
  const student = await User.findOne({ _id: body.studentId, role: 'student' })
  if (!student) throw new HttpError(404, 'Student not found')
  if (!(await Enrollment.findOne({ class: cls._id, student: student._id }))) throw new HttpError(400, 'This student is not in your class')

  const doc = { type: body.type, reporter: req.user._id, reported: student._id, class: cls._id, session: body.sessionId, reason: body.reason, description: body.description }
  if (body.type === 'message') {
    if (!body.messageId) throw new HttpError(400, 'messageId is required to report a message')
    const msg = await Message.findOne({ _id: body.messageId, class: cls._id, sender: student._id })
    if (!msg) throw new HttpError(404, 'Message not found for this student in this class')
    // a little surrounding context (3 messages before and after) for a fair review
    const near = { class: cls._id, ...(msg.session ? { session: msg.session } : {}) }
    const [before, after] = await Promise.all([
      Message.find({ ...near, createdAt: { $lt: msg.createdAt } }).sort({ createdAt: -1 }).limit(3),
      Message.find({ ...near, createdAt: { $gt: msg.createdAt } }).sort({ createdAt: 1 }).limit(3),
    ])
    doc.evidence = {
      messageId: msg._id, text: msg.text, sender: msg.sender, senderName: msg.senderName, sentAt: msg.createdAt,
      context: [...before.reverse(), ...after].map((m) => ({ senderName: m.senderName, text: m.text, sentAt: m.createdAt })),
    }
  }
  const rep = await Report.create(doc)
  await audit(req.user, 'report.create', 'Report', { id: rep._id, type: rep.type, reported: student.email })
  res.status(201).json(rep)
})

// reporter sees only the status of their own reports (no evidence of others)
r.get('/reports/mine', role('faculty'), async (req, res) => {
  res.json(await Report.find({ reporter: req.user._id }).select('type status reason createdAt class reported').populate('reported', 'name email').sort({ createdAt: -1 }))
})

/* ---------- admin review ---------- */
r.get('/reports', role('admin'), async (req, res) => {
  const q = req.query.status ? { status: req.query.status } : {}
  res.json(await Report.find(q).populate('reporter reported', 'name email').populate('class', 'title').sort({ createdAt: -1 }).limit(200))
})

r.get('/reports/:id', role('admin'), async (req, res) => {
  const rep = await Report.findById(req.params.id).populate('reporter reported', 'name email').populate('class', 'title').populate('actions.by views.by', 'name email')
  if (!rep) throw new HttpError(404, 'Report not found')
  await Report.updateOne({ _id: rep._id }, { $push: { views: { by: req.user._id } } }) // who viewed the evidence
  await audit(req.user, 'report.view', 'Report', { id: rep._id })
  res.json(rep)
})

r.patch('/reports/:id', role('admin'), async (req, res) => {
  const { status, note } = parse(z.object({
    status: z.enum(['submitted', 'under_review', 'resolved', 'dismissed']),
    note: z.string().trim().max(1000).optional(),
  }), req.body)
  const rep = await Report.findByIdAndUpdate(
    req.params.id,
    { status, $push: { actions: { by: req.user._id, action: 'status:' + status, note } } },
    { returnDocument: 'after' },
  )
  if (!rep) throw new HttpError(404, 'Report not found')
  await audit(req.user, 'report.review', 'Report', { id: rep._id, status })
  res.json(rep)
})

export default r
