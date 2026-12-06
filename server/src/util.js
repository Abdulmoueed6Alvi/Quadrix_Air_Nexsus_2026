import { getAuth } from 'firebase-admin/auth'
import { Audit, User } from './models.js'

export class HttpError extends Error {
  constructor(status, message, code) {
    super(message)
    this.status = status
    this.code = code
  }
}

// validate a request body with a zod schema
export function parse(schema, data) {
  const r = schema.safeParse(data ?? {})
  if (!r.success) throw new HttpError(400, r.error.issues.map((i) => `${i.path.join('.')}: ${i.message}`).join('; '))
  return r.data
}

export async function audit(actor, action, entity, detail) {
  await Audit.create({ actor: actor?._id, actorEmail: actor?.email, action, entity, detail })
}

// Verifies the Firebase ID token and loads our own user record (role, status).
export async function verifyAndLoad(token) {
  const decoded = await getAuth().verifyIdToken(token || '')
  const user = await User.findOne({ uid: decoded.uid })
  const verified = !!decoded.email_verified || process.env.ALLOW_UNVERIFIED_TESTING === '1'
  return { decoded, user, verified }
}

export async function authenticate(req, res, next) {
  try {
    const { decoded, user, verified } = await verifyAndLoad((req.headers.authorization || '').replace('Bearer ', ''))
    req.fb = decoded
    req.user = user
    req.verified = verified
    next()
  } catch {
    res.status(401).json({ error: 'Invalid or missing token' })
  }
}

// must be a registered, verified, active user
export function needUser(req, res, next) {
  if (!req.verified) return res.status(403).json({ error: 'Verify your email first', code: 'EMAIL_NOT_VERIFIED' })
  if (!req.user) return res.status(403).json({ error: 'Not registered', code: 'NOT_REGISTERED' })
  if (req.user.status !== 'active') return res.status(403).json({ error: `Your account is ${req.user.status}`, code: 'ACCOUNT_' + req.user.status.toUpperCase() })
  next()
}

export const role = (...roles) => (req, res, next) =>
  roles.includes(req.user.role) ? next() : res.status(403).json({ error: 'Forbidden for your role' })

export function errorHandler(err, req, res, next) {
  if (res.headersSent) return next(err)
  if (err.name === 'CastError') return res.status(400).json({ error: 'Invalid id' })
  if (err.code === 11000) return res.status(409).json({ error: 'Already exists' })
  const status = err.status || 500
  if (status === 500) console.error(err)
  res.status(status).json({ error: status === 500 ? 'Server error' : err.message, code: err.code })
}
