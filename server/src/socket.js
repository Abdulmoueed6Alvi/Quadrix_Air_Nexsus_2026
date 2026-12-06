// Realtime: live classroom (chat, questions, hand raise, join/leave log, WebRTC signaling) and faculty groups.
import { Server } from 'socket.io'
import { Class, Enrollment, Message, Participation, Question, Session } from './models.js'
import { notify, userRoom } from './notify.js'
import { groupFor } from './routes/groups.js'
import { verifyAndLoad } from './util.js'

// tell enrolled students that a class has gone live
export async function notifyLive(io, session, cls) {
  const students = await Enrollment.distinct('student', { class: cls._id, status: 'enrolled' })
  await notify(io, students, { kind: 'session-live', title: `${cls.title} is live now`, body: session.title, link: `/session/${session._id}` })
}

const hands = new Map() // sessionId -> Map(uid -> { uid, name, at })
const roomOf = (id) => 'session:' + id
const handList = (sessionId) => [...(hands.get(String(sessionId))?.values() || [])]

export function attachSocket(httpServer, allowedOrigins) {
  const io = new Server(httpServer, { cors: { origin: allowedOrigins, methods: ['GET', 'POST'] } })

  io.use(async (socket, next) => {
    try {
      const { user, verified } = await verifyAndLoad(socket.handshake.auth?.token)
      if (!user || !verified || user.status !== 'active') throw new Error('unauthorized')
      socket.data.user = user
      next()
    } catch {
      next(new Error('unauthorized'))
    }
  })

  async function closeParticipation(socket) {
    if (socket.data.participation) {
      await Participation.updateOne({ _id: socket.data.participation, leftAt: null }, { leftAt: new Date() })
      socket.data.participation = null
    }
  }

  async function leaveSession(socket) {
    const { sessionId, user, role } = socket.data
    if (!sessionId) return
    await closeParticipation(socket)
    if (role === 'student') {
      hands.get(String(sessionId))?.delete(user.uid)
      io.to(roomOf(sessionId)).emit('hands:update', handList(sessionId))
    }
    socket.to(roomOf(sessionId)).emit('peer-left', { id: socket.id })
    socket.leave(roomOf(sessionId))
    socket.data.sessionId = null
    socket.data.role = null
  }

  io.on('connection', (socket) => {
    const user = socket.data.user
    socket.join(userRoom(user._id)) // personal room for notifications
    const ok = (ack, extra = {}) => ack?.({ ok: true, ...extra })
    const fail = (ack, e) => ack?.({ ok: false, error: e.message || String(e) })

    /* ---------- live class ---------- */
    socket.on('class:join', async ({ sessionId } = {}, ack) => {
      try {
        const session = await Session.findById(sessionId)
        if (!session) throw new Error('Session not found')
        const cls = await Class.findById(session.class)
        let role
        if (String(cls.faculty) === String(user._id)) role = 'teacher'
        else if (user.role === 'admin') role = 'observer'
        else {
          const en = await Enrollment.findOne({ class: cls._id, student: user._id, status: 'enrolled' })
          if (!en) throw new Error('You are not enrolled in this class')
          role = 'student'
        }
        if (session.status === 'ended') throw new Error('This session has ended')
        if (role === 'student' && session.status !== 'live') throw new Error('The class has not started yet')
        if (role === 'teacher' && session.status === 'upcoming') {
          session.status = 'live'
          session.startedAt = new Date()
          await session.save()
          notifyLive(io, session, cls).catch(() => {})
        }

        await leaveSession(socket)
        socket.join(roomOf(session._id))
        socket.data.sessionId = String(session._id)
        socket.data.classId = String(cls._id)
        socket.data.role = role
        if (role === 'student') {
          const p = await Participation.create({ session: session._id, class: cls._id, student: user._id, joinedAt: new Date() })
          socket.data.participation = p._id
        }

        const sockets = await io.in(roomOf(session._id)).fetchSockets()
        const peers = sockets.filter((s) => s.id !== socket.id).map((s) => ({ id: s.id, uid: s.data.user.uid, name: s.data.user.name, avatar: s.data.user.avatar, role: s.data.role }))
        socket.to(roomOf(session._id)).emit('peer-joined', { id: socket.id, uid: user.uid, name: user.name, avatar: user.avatar, role })
        const questions = role === 'student' ? [] : await Question.find({ session: session._id }).sort({ createdAt: 1 })
        ok(ack, { self: { id: socket.id, role, name: user.name, avatar: user.avatar }, peers, hands: handList(session._id), questions, status: session.status })
      } catch (e) { fail(ack, e) }
    })

    socket.on('class:leave', async (_, ack) => { await leaveSession(socket); ok(ack) })

    // WebRTC signaling (offer / answer / ICE). Only between people in the same session.
    socket.on('signal', ({ to, data } = {}) => {
      const target = io.sockets.sockets.get(to)
      if (target && target.data.sessionId && target.data.sessionId === socket.data.sessionId) target.emit('signal', { from: socket.id, data })
    })

    socket.on('chat:send', async ({ text } = {}, ack) => {
      try {
        const { sessionId, classId, role } = socket.data
        const clean = String(text || '').trim().slice(0, 1000)
        if (!sessionId || role === 'observer') throw new Error('You cannot chat here')
        if (!clean) throw new Error('Empty message')
        const m = await Message.create({ class: classId, session: sessionId, sender: user._id, senderName: user.name || user.email, text: clean })
        io.to(roomOf(sessionId)).emit('chat:message', { _id: m._id, senderId: user._id, name: m.senderName, role, text: m.text, at: m.createdAt })
        ok(ack)
      } catch (e) { fail(ack, e) }
    })

    socket.on('q:ask', async ({ text } = {}, ack) => {
      try {
        const { sessionId, classId, role } = socket.data
        if (role !== 'student') throw new Error('Only students ask questions')
        const clean = String(text || '').trim().slice(0, 500)
        if (!clean) throw new Error('Empty question')
        const q = await Question.create({ session: sessionId, class: classId, student: user._id, studentName: user.name || user.email, text: clean })
        io.to(roomOf(sessionId)).emit('q:new', q)
        ok(ack)
      } catch (e) { fail(ack, e) }
    })

    socket.on('q:answer', async ({ id } = {}, ack) => {
      try {
        if (socket.data.role !== 'teacher') throw new Error('Only the teacher can do this')
        const q = await Question.findOneAndUpdate({ _id: id, session: socket.data.sessionId }, { answered: true }, { returnDocument: 'after' })
        if (q) io.to(roomOf(socket.data.sessionId)).emit('q:updated', q)
        ok(ack)
      } catch (e) { fail(ack, e) }
    })

    socket.on('hand:raise', (_, ack) => {
      if (socket.data.role !== 'student') return fail(ack, new Error('Only students raise hands'))
      const sid = socket.data.sessionId
      if (!hands.has(sid)) hands.set(sid, new Map())
      hands.get(sid).set(user.uid, { uid: user.uid, name: user.name || user.email, at: Date.now() })
      io.to(roomOf(sid)).emit('hands:update', handList(sid))
      ok(ack)
    })
    socket.on('hand:lower', (_, ack) => {
      const sid = socket.data.sessionId
      hands.get(sid)?.delete(user.uid)
      io.to(roomOf(sid)).emit('hands:update', handList(sid))
      ok(ack)
    })
    // teacher lets a student speak
    socket.on('hand:ack', async ({ uid } = {}, ack) => {
      if (socket.data.role !== 'teacher') return fail(ack, new Error('Only the teacher can do this'))
      const sid = socket.data.sessionId
      hands.get(sid)?.delete(uid)
      io.to(roomOf(sid)).emit('hands:update', handList(sid))
      const room = await io.in(roomOf(sid)).fetchSockets()
      room.filter((s) => s.data.user.uid === uid).forEach((s) => s.emit('hand:acked'))
      ok(ack)
    })
    socket.on('hand:revoke', async ({ uid } = {}, ack) => {
      if (socket.data.role !== 'teacher') return fail(ack, new Error('Only the teacher can do this'))
      const room = await io.in(roomOf(socket.data.sessionId)).fetchSockets()
      room.filter((s) => s.data.user.uid === uid).forEach((s) => s.emit('hand:revoked'))
      ok(ack)
    })

    /* ---------- groups (faculty and class) ---------- */
    socket.on('group:join', async ({ groupId } = {}, ack) => {
      try {
        await groupFor(user, groupId)
        socket.join('group:' + groupId)
        ok(ack)
      } catch (e) { fail(ack, e) }
    })

    socket.on('disconnect', () => { leaveSession(socket).catch(() => {}) })
  })

  return io
}
