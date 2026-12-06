// Encryption at rest for chat and group messages (AES-256-GCM).
// Hashing is one-way and would make messages unreadable, so they are encrypted instead:
// the database only ever holds ciphertext, and only this server (which has MESSAGE_ENC_KEY) can read it.
import crypto from 'node:crypto'

const PREFIX = 'enc:v1:'
let key = null

function getKey() {
  if (key) return key
  const raw = process.env.MESSAGE_ENC_KEY
  if (raw) {
    key = Buffer.from(raw, 'base64')
    if (key.length !== 32) throw new Error('MESSAGE_ENC_KEY must be 32 bytes, base64 encoded')
  } else if (process.env.NODE_ENV === 'production') {
    throw new Error('MESSAGE_ENC_KEY is not set')
  } else {
    console.warn('MESSAGE_ENC_KEY not set: using a temporary key, messages will not survive a restart')
    key = crypto.randomBytes(32)
  }
  return key
}

export function encrypt(text) {
  if (text == null || text === '' || String(text).startsWith(PREFIX)) return text
  const iv = crypto.randomBytes(12)
  const cipher = crypto.createCipheriv('aes-256-gcm', getKey(), iv)
  const ct = Buffer.concat([cipher.update(String(text), 'utf8'), cipher.final()])
  return PREFIX + [iv, cipher.getAuthTag(), ct].map((b) => b.toString('base64url')).join('.')
}

export function decrypt(value) {
  if (typeof value !== 'string' || !value.startsWith(PREFIX)) return value
  try {
    const [iv, tag, ct] = value.slice(PREFIX.length).split('.').map((s) => Buffer.from(s, 'base64url'))
    const d = crypto.createDecipheriv('aes-256-gcm', getKey(), iv)
    d.setAuthTag(tag)
    return Buffer.concat([d.update(ct), d.final()]).toString('utf8')
  } catch {
    return '[unreadable message]'
  }
}

// mongoose field definition: stored encrypted, read back as plain text
export const encString = (extra = {}) => ({ type: String, set: encrypt, get: decrypt, ...extra })
