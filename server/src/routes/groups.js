// Groups:
//  - faculty groups: created by the admin for faculty; only admins / group managers post announcements.
//  - class groups: created by a class teacher for students of that class; every member can post
//    messages and files. Students can join a "joinable" group of a class they are enrolled in.
// Message text and attachments are encrypted at rest (see crypto.js).
import { Router } from 'express'
import { z } from 'zod'
import { Class, Enrollment, Group, GroupMessage, Notification, User } from '../models.js'
import { notify } from '../notify.js'
import { audit, authenticate, HttpError, needUser, parse, role } from '../util.js'

const r = Router()
r.use(authenticate, needUser)

const has = (list, id) => list.some((x) => String(x._id || x) === String(id))
const io = (req) => req.app.get('io')
const populate = (q) => q.populate('members managers', 'name email role avatar').populate('class', 'title course section faculty')

// access for one group: { g, manager }; throws if the user may not read it
export async function groupFor(user, id) {
  const g = await populate(Group.findById(id))
  if (!g) throw new HttpError(404, 'Group not found')
  const teacher = g.kind === 'class' && String(g.class?.faculty) === String(user._id)
  const manager = user.role === 'admin' || teacher || has(g.managers, user._id)
  let member = manager || has(g.members, user._id)
  // a student removed from the class loses access to its groups
  if (member && !manager && g.kind === 'class' && user.role === 'student') {
    member = !!(await Enrollment.findOne({ class: g.class._id, student: user._id, status: 'enrolled' }))
  }
  if (!member) throw new HttpError(403, 'You are not a member of this group')
  return { g, manager }
}

async function ownClass(user, classId) {
  const cls = await Class.findById(classId)
  if (!cls) throw new HttpError(404, 'Class not found')
  if (String(cls.faculty) !== String(user._id)) throw new HttpError(403, 'Only the class teacher can manage its groups')
  return cls
}
const enrolledIds = async (classId) => (await Enrollment.find({ class: classId, status: 'enrolled' }).select('student')).map((e) => String(e.student))

/* ---------- list / discover ---------- */
r.get('/groups', async (req, res) => {
  const u = req.user
  let q
  if (u.role === 'admin') q = {}
  else if (u.role === 'faculty') {
    const mine = await Class.distinct('_id', { faculty: u._id })
    q = { $or: [{ members: u._id }, { managers: u._id }, { kind: 'class', class: { $in: mine } }] }
  } else {
    const classes = await Enrollment.distinct('class', { student: u._id, status: 'enrolled' })
    q = { kind: 'class', class: { $in: classes }, members: u._id }
  }
  if (req.query.class) q = { $and: [q, { class: req.query.class }] }
  res.json(await populate(Group.find(q)).sort({ updatedAt: -1 }))
})

// joinable class groups of my classes that I am not in yet (students)
r.get('/groups/discover', role('student'), async (req, res) => {
  const classes = await Enrollment.distinct('class', { student: req.user._id, status: 'enrolled' })
  res.json(await Group.find({ kind: 'class', joinable: true, class: { $in: classes }, members: { $ne: req.user._id } })
    .populate('class', 'title course section').select('name description class members').sort({ createdAt: -1 })
    .then((list) => list.map((g) => ({ _id: g._id, name: g.name, description: g.description, class: g.class, memberCount: g.members.length }))))
})

/* ---------- create ---------- */
r.post('/groups', role('admin', 'faculty'), async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional(),
    members: z.array(z.string()).max(500).default([]),
    managers: z.array(z.string()).max(50).default([]),
    classId: z.string().optional(),
    allStudents: z.boolean().default(false),
    joinable: z.boolean().default(true),
  }), req.body)

  let g
  if (req.user.role === 'admin' && !body.classId) {
    const faculty = await User.find({ _id: { $in: [...body.members, ...body.managers] }, role: 'faculty' }).select('_id')
    const ok = new Set(faculty.map((f) => String(f._id)))
    g = await Group.create({
      kind: 'faculty', name: body.name, description: body.description, createdBy: req.user._id,
      members: body.members.filter((m) => ok.has(m)), managers: body.managers.filter((m) => ok.has(m)),
    })
  } else {
    if (!body.classId) throw new HttpError(400, 'Choose the class this group belongs to')
    const cls = await ownClass(req.user, body.classId)
    const enrolled = await enrolledIds(cls._id)
    const students = body.allStudents ? enrolled : body.members.filter((m) => enrolled.includes(m))
    g = await Group.create({
      kind: 'class', class: cls._id, name: body.name, description: body.description, joinable: body.joinable,
      createdBy: req.user._id, managers: [req.user._id], members: [req.user._id, ...students],
    })
    await notify(io(req), students, { kind: 'group', title: `Added to group "${g.name}"`, body: `${req.user.name} added you to a group in ${cls.title}.`, link: `/groups?g=${g._id}` })
  }
  await audit(req.user, 'group.create', 'Group', { id: g._id, name: g.name, kind: g.kind })
  res.status(201).json(g)
})

/* ---------- membership ---------- */
r.post('/groups/:id/join', role('student'), async (req, res) => {
  const g = await Group.findById(req.params.id)
  if (!g || g.kind !== 'class' || !g.joinable) throw new HttpError(404, 'This group cannot be joined')
  if (!(await Enrollment.findOne({ class: g.class, student: req.user._id, status: 'enrolled' }))) throw new HttpError(403, 'Join the class first')
  await Group.updateOne({ _id: g._id }, { $addToSet: { members: req.user._id } })
  await audit(req.user, 'group.join', 'Group', { group: g._id })
  res.json({ ok: true })
})

r.post('/groups/:id/leave', async (req, res) => {
  const g = await Group.findById(req.params.id)
  if (!g) throw new HttpError(404, 'Group not found')
  if (g.kind !== 'class' || req.user.role !== 'student') throw new HttpError(400, 'Only students can leave class groups')
  await Group.updateOne({ _id: g._id }, { $pull: { members: req.user._id } })
  res.json({ ok: true })
})

r.post('/groups/:id/members', role('admin', 'faculty'), async (req, res) => {
  const { g, manager } = await groupFor(req.user, req.params.id)
  const { userId } = parse(z.object({ userId: z.string() }), req.body)
  if (g.kind === 'faculty') {
    if (req.user.role !== 'admin') throw new HttpError(403, 'Only administrators manage faculty groups')
    if (!(await User.findOne({ _id: userId, role: 'faculty' }))) throw new HttpError(400, 'Only faculty can join faculty groups')
  } else {
    if (!manager) throw new HttpError(403, 'Only the class teacher can add members')
    if (!(await enrolledIds(g.class._id)).includes(userId)) throw new HttpError(400, 'Only students enrolled in the class can be added')
  }
  await Group.updateOne({ _id: g._id }, { $addToSet: { members: userId } })
  await notify(io(req), [userId], { kind: 'group', title: `Added to group "${g.name}"`, body: `${req.user.name} added you to this group.`, link: `/groups?g=${g._id}` })
  await audit(req.user, 'group.member.add', 'Group', { group: g._id, userId })
  res.json({ ok: true })
})

r.delete('/groups/:id/members/:userId', role('admin', 'faculty'), async (req, res) => {
  const { g, manager } = await groupFor(req.user, req.params.id)
  if (g.kind === 'faculty' ? req.user.role !== 'admin' : !manager) throw new HttpError(403, 'You cannot remove members from this group')
  if (g.kind === 'class' && String(g.class.faculty) === req.params.userId) throw new HttpError(400, 'The class teacher cannot be removed')
  await Group.updateOne({ _id: g._id }, { $pull: { members: req.params.userId, managers: req.params.userId } })
  await audit(req.user, 'group.member.remove', 'Group', { group: g._id, userId: req.params.userId })
  res.json({ ok: true })
})

r.post('/groups/:id/managers', role('admin'), async (req, res) => {
  const { userId } = parse(z.object({ userId: z.string() }), req.body)
  const g = await Group.findByIdAndUpdate(req.params.id, { $addToSet: { managers: userId, members: userId } }, { returnDocument: 'after' })
  res.json(g)
})

/* ---------- messages ---------- */
const view = (m) => {
  const o = m.toJSON()
  if (o.deleted) { o.text = undefined; o.attachmentUrl = undefined; o.attachmentName = undefined }
  return o
}

r.get('/groups/:id/messages', async (req, res) => {
  await groupFor(req.user, req.params.id)
  const list = await GroupMessage.find({ group: req.params.id }).sort({ createdAt: -1 }).limit(200)
  res.json(list.reverse().map(view))
})

r.post('/groups/:id/messages', async (req, res) => {
  const { g, manager } = await groupFor(req.user, req.params.id)
  if (g.kind === 'faculty' && !manager) throw new HttpError(403, 'Only administrators or group managers can post')
  const body = parse(z.object({
    text: z.string().trim().max(4000).optional(),
    attachmentUrl: z.string().url().max(500).refine((u) => u.startsWith('https://'), 'Attachment must be an https link').optional(),
    attachmentName: z.string().trim().max(160).optional(),
  }), req.body)
  if (!body.text && !body.attachmentUrl) throw new HttpError(400, 'Write a message or attach a file')
  const m = await GroupMessage.create({ ...body, group: g._id, sender: req.user._id, senderName: req.user.name || req.user.email, senderRole: req.user.role })
  await Group.updateOne({ _id: g._id }, { $set: { updatedAt: new Date() } })
  const json = view(m)
  io(req)?.to('group:' + g._id).emit('group:message', json)

  const everyone = [...g.members, ...g.managers].map((x) => String(x._id || x))
  if (g.kind === 'class') everyone.push(String(g.class.faculty))
  const others = everyone.filter((id) => id !== String(req.user._id))
  const preview = body.text || `Shared a file: ${body.attachmentName || 'attachment'}`
  await notify(io(req), others, { kind: 'group-message', title: `${m.senderName} in ${g.name}`, body: preview, link: `/groups?g=${g._id}` })
  res.status(201).json(json)
})

// sender, the class teacher, a group manager or an admin can remove a message (kept for audit, hidden from members)
r.delete('/groups/:id/messages/:mid', async (req, res) => {
  const { g, manager } = await groupFor(req.user, req.params.id)
  const m = await GroupMessage.findOne({ _id: req.params.mid, group: g._id })
  if (!m) throw new HttpError(404, 'Message not found')
  if (!manager && String(m.sender) !== String(req.user._id)) throw new HttpError(403, 'You cannot remove this message')
  m.deleted = true
  m.deletedBy = req.user._id
  await m.save()
  await audit(req.user, 'group.message.remove', 'GroupMessage', { group: g._id, message: m._id })
  io(req)?.to('group:' + g._id).emit('group:message:removed', { _id: m._id, group: g._id })
  res.json({ ok: true })
})

/* ---------- notifications ---------- */
r.get('/notifications', async (req, res) => {
  const [list, unread] = await Promise.all([
    Notification.find({ user: req.user._id }).sort({ createdAt: -1 }).limit(30),
    Notification.countDocuments({ user: req.user._id, read: false }),
  ])
  res.json({ unread, list })
})

r.post('/notifications/read', async (req, res) => {
  const { ids } = parse(z.object({ ids: z.array(z.string()).max(100).optional() }), req.body)
  const q = { user: req.user._id, read: false }
  if (ids) q._id = { $in: ids }
  await Notification.updateMany(q, { read: true })
  res.json({ ok: true })
})

export default r
