import { Notification } from './models.js'

export const userRoom = (id) => 'user:' + id

// store a notification for each user and push it live to their open tabs
export async function notify(io, userIds, { kind, title, body, link }) {
  const ids = [...new Set(userIds.map(String))]
  if (!ids.length) return
  const short = body ? String(body).slice(0, 140) : undefined
  const docs = await Notification.insertMany(ids.map((user) => ({ user, kind, title, body: short, link })))
  if (!io) return
  for (const d of docs) io.to(userRoom(d.user)).emit('notify', d.toJSON())
}
