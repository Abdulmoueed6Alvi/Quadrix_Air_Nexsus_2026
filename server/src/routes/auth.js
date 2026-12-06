import crypto from 'node:crypto'
import { Router } from 'express'
import { z } from 'zod'
import { Domain, User } from '../models.js'
import { audit, authenticate, HttpError, parse } from '../util.js'

const r = Router()

// student IDs look like STU-2026-04127; retried on the rare clash
export async function assignStudentId(user) {
  for (let i = 0; i < 5; i++) {
    user.studentId = `STU-${new Date().getFullYear()}-${String(crypto.randomInt(0, 100000)).padStart(5, '0')}`
    try { return await user.save() } catch (e) { if (e.code !== 11000) throw e }
  }
  throw new HttpError(500, 'Could not assign a student ID, try again')
}

// who am I? Works for unverified / unregistered users too, so the client can show the right screen.
r.get('/me', authenticate, (req, res) => {
  res.json({ verified: req.verified, registered: !!req.user, user: req.user, email: req.fb.email })
})

// update my own profile: display name and profile picture (an image uploaded to Cloudinary, or null to remove)
const avatarUrl = z.string().url().max(500).refine((u) => {
  try { const x = new URL(u); return x.protocol === 'https:' && x.hostname === 'res.cloudinary.com' && x.pathname.includes('/image/upload/') } catch { return false }
}, 'Profile picture must be an uploaded image')
r.patch('/me', authenticate, async (req, res) => {
  if (!req.user) throw new HttpError(403, 'Complete your profile first')
  const body = parse(z.object({ name: z.string().trim().min(2).max(80).optional(), avatar: avatarUrl.nullable().optional() }), req.body)
  if (body.name !== undefined) req.user.name = body.name
  if (body.avatar !== undefined) req.user.avatar = body.avatar || undefined
  await req.user.save()
  await audit(req.user, 'user.profile', 'User', { name: body.name !== undefined, avatar: body.avatar !== undefined })
  res.json({ user: req.user })
})

// First login after email verification: create our user record.
// Role is decided on the SERVER: admin invitation > bootstrap admin > approved email domain.
r.post('/register', authenticate, async (req, res) => {
  if (!req.verified) throw new HttpError(403, 'Verify your email first', 'EMAIL_NOT_VERIFIED')
  if (req.user) return res.json({ user: req.user })

  const { name } = parse(z.object({ name: z.string().trim().min(2).max(80) }), req.body)
  const email = (req.fb.email || '').toLowerCase()
  if (!email) throw new HttpError(400, 'Your account has no email address')

  let user = await User.findOne({ email })
  if (user) {
    // pre-created / invited by an admin
    if (user.uid && user.uid !== req.fb.uid) throw new HttpError(409, 'This email is linked to another login')
    user.uid = req.fb.uid
    user.name = user.name || name
    if (user.status === 'invited') user.status = 'active'
    await user.save()
  } else {
    let role
    let status = 'active'
    if (email === (process.env.ADMIN_EMAIL || '').toLowerCase()) {
      role = 'admin'
    } else {
      const domain = await Domain.findOne({ domain: email.split('@')[1], enabled: true })
      if (!domain) throw new HttpError(403, 'Your email domain is not approved by the university', 'DOMAIN_NOT_APPROVED')
      role = domain.type
      if (role === 'faculty') status = 'pending' // faculty need admin approval unless invited
    }
    user = await User.create({ uid: req.fb.uid, email, name, role, status })
  }
  if (user.role === 'student' && !user.studentId) await assignStudentId(user)
  await audit(user, 'user.register', 'User', { role: user.role, status: user.status })
  res.status(201).json({ user })
})

export default r
