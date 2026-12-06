import { Router } from 'express'
import { z } from 'zod'
import { Group, GroupMessage, User } from '../models.js'
import { audit, authenticate, HttpError, needUser, parse, role } from '../util.js'

const r = Router()
r.use(authenticate, needUser, role('admin', 'faculty'))

const has = (list, id) => list.some((x) => String(x._id || x) === String(id))

async function groupFor(user, id) {
  const g = await Group.findById(id).populate('members managers', 'name email')
  if (!g) throw new HttpError(404, 'Group not found')
  const manager = user.role === 'admin' || has(g.managers, user._id)
  if (!manager && !has(g.members, user._id)) throw new HttpError(403, 'You are not a member of this group')
  return { g, manager }
}

r.get('/groups', async (req, res) => {
  const q = req.user.role === 'admin' ? {} : { $or: [{ members: req.user._id }, { managers: req.user._id }] }
  res.json(await Group.find(q).populate('members managers', 'name email').sort({ createdAt: -1 }))
})

r.post('/groups', role('admin'), async (req, res) => {
  const body = parse(z.object({
    name: z.string().trim().min(2).max(80),
    description: z.string().trim().max(300).optional(),
    members: z.array(z.string()).default([]),
    managers: z.array(z.string()).default([]),
  }), req.body)
  const faculty = await User.find({ _id: { $in: [...body.members, ...body.managers] }, role: 'faculty' }).select('_id')
  const ok = new Set(faculty.map((f) => String(f._id)))
  const g = await Group.create({
    ...body, createdBy: req.user._id,
    members: body.members.filter((m) => ok.has(m)), managers: body.managers.filter((m) => ok.has(m)),
  })
  await audit(req.user, 'group.create', 'Group', { id: g._id, name: g.name })
  res.status(201).json(g)
})

r.post('/groups/:id/members', role('admin'), async (req, res) => {
  const { userId } = parse(z.object({ userId: z.string() }), req.body)
  if (!(await User.findOne({ _id: userId, role: 'faculty' }))) throw new HttpError(400, 'Only faculty can join faculty groups')
  const g = await Group.findByIdAndUpdate(req.params.id, { $addToSet: { members: userId } }, { returnDocument: 'after' })
  await audit(req.user, 'group.member.add', 'Group', { group: req.params.id, userId })
  res.json(g)
})
r.delete('/groups/:id/members/:userId', role('admin'), async (req, res) => {
  const g = await Group.findByIdAndUpdate(req.params.id, { $pull: { members: req.params.userId, managers: req.params.userId } }, { returnDocument: 'after' })
  await audit(req.user, 'group.member.remove', 'Group', { group: req.params.id, userId: req.params.userId })
  res.json(g)
})
r.post('/groups/:id/managers', role('admin'), async (req, res) => {
  const { userId } = parse(z.object({ userId: z.string() }), req.body)
  const g = await Group.findByIdAndUpdate(req.params.id, { $addToSet: { managers: userId, members: userId } }, { returnDocument: 'after' })
  res.json(g)
})

r.get('/groups/:id/messages', async (req, res) => {
  await groupFor(req.user, req.params.id)
  res.json(await GroupMessage.find({ group: req.params.id }).sort({ createdAt: -1 }).limit(100).then((m) => m.reverse()))
})

// announcements: only admins / group managers can post, members read
r.post('/groups/:id/messages', async (req, res) => {
  const { manager } = await groupFor(req.user, req.params.id)
  if (!manager) throw new HttpError(403, 'Only administrators or group managers can post')
  const body = parse(z.object({
    text: z.string().trim().max(2000).optional(),
    attachmentUrl: z.string().url().optional(),
    attachmentName: z.string().max(120).optional(),
  }), req.body)
  if (!body.text && !body.attachmentUrl) throw new HttpError(400, 'Write a message or attach a document')
  const m = await GroupMessage.create({ ...body, group: req.params.id, sender: req.user._id, senderName: req.user.name || req.user.email })
  req.app.get('io')?.to('group:' + req.params.id).emit('group:message', m)
  res.status(201).json(m)
})

export default r
