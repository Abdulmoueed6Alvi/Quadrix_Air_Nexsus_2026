import { socket } from './socket'

// STUN is free and enough on the same network. Add a TURN server via env for strict NATs.
const iceServers = [{ urls: 'stun:stun.l.google.com:19302' }, { urls: 'stun:stun1.l.google.com:19302' }]
if (import.meta.env.VITE_TURN_URL) {
  iceServers.push({ urls: import.meta.env.VITE_TURN_URL, username: import.meta.env.VITE_TURN_USER, credential: import.meta.env.VITE_TURN_PASS })
}

// Star topology: the teacher connects to every student; students connect only to the teacher.
// This keeps a class with many students light for each student's laptop.
const shouldConnect = (a, b) => (a === 'teacher') !== (b === 'teacher')

export async function connectSocket() {
  if (socket.connected) return
  socket.connect()
  await new Promise((resolve, reject) => {
    const ok = () => { socket.off('connect_error', bad); resolve() }
    const bad = (e) => { socket.off('connect', ok); reject(new Error(e.message === 'unauthorized' ? 'Not authorized for live class' : 'Cannot connect to the server')) }
    socket.once('connect', ok)
    socket.once('connect_error', bad)
  })
}

export class Classroom {
  constructor(sessionId, onChange) {
    this.sessionId = sessionId
    this.onChange = onChange
    this.peers = new Map() // socketId -> { id, name, role, pc, stream, pending: [] }
    this.local = null
    this.self = null
    this.handlers = {
      'peer-joined': (p) => { this.peers.set(p.id, { ...p, pending: [] }); this.emit() },
      'peer-left': ({ id }) => { this.peers.get(id)?.pc?.close(); this.peers.delete(id); this.emit() },
      signal: (msg) => this.onSignal(msg).catch((e) => console.warn('signal error', e)),
    }
  }

  emit() { this.onChange?.([...this.peers.values()].map(({ pc, pending, ...rest }) => rest)) }

  async join(localStream) {
    this.local = localStream
    await connectSocket()
    Object.entries(this.handlers).forEach(([ev, fn]) => socket.on(ev, fn))
    const res = await socket.emitWithAck('class:join', { sessionId: this.sessionId })
    if (!res.ok) { this.leave(); throw new Error(res.error) }
    this.self = res.self
    for (const p of res.peers) {
      this.peers.set(p.id, { ...p, pending: [] })
      if (shouldConnect(this.self.role, p.role)) await this.call(p.id)
    }
    this.emit()
    return res
  }

  createPc(id) {
    const peer = this.peers.get(id) || { id, pending: [] }
    const pc = new RTCPeerConnection({ iceServers })
    if (this.local && this.local.getTracks().length) {
      this.local.getTracks().forEach((t) => pc.addTrack(t, this.local))
    } else {
      pc.addTransceiver('audio', { direction: 'recvonly' })
      pc.addTransceiver('video', { direction: 'recvonly' })
    }
    pc.onicecandidate = (e) => e.candidate && socket.emit('signal', { to: id, data: { candidate: e.candidate } })
    pc.ontrack = (e) => {
      peer.stream = e.streams[0] || new MediaStream([e.track])
      this.emit()
    }
    pc.onconnectionstatechange = () => { peer.state = pc.connectionState; this.emit() }
    peer.pc = pc
    this.peers.set(id, peer)
    return pc
  }

  async call(id) {
    const pc = this.createPc(id)
    await pc.setLocalDescription(await pc.createOffer())
    socket.emit('signal', { to: id, data: { sdp: pc.localDescription } })
  }

  async onSignal({ from, data }) {
    const peer = this.peers.get(from) || { id: from, pending: [] }
    this.peers.set(from, peer)
    const pc = peer.pc || this.createPc(from)
    if (data.sdp) {
      await pc.setRemoteDescription(data.sdp)
      for (const c of peer.pending.splice(0)) await pc.addIceCandidate(c).catch(() => {})
      if (data.sdp.type === 'offer') {
        await pc.setLocalDescription(await pc.createAnswer())
        socket.emit('signal', { to: from, data: { sdp: pc.localDescription } })
      }
    } else if (data.candidate) {
      if (pc.remoteDescription) await pc.addIceCandidate(data.candidate).catch(() => {})
      else peer.pending.push(data.candidate)
    }
  }

  // teacher: share screen instead of camera, then switch back
  async shareScreen(onEnd) {
    const screen = await navigator.mediaDevices.getDisplayMedia({ video: true })
    const track = screen.getVideoTracks()[0]
    const camTrack = this.local?.getVideoTracks()[0]
    const swap = (t) => this.peers.forEach((p) => p.pc?.getSenders().find((s) => s.track?.kind === 'video' || s.track === null)?.replaceTrack(t))
    swap(track)
    track.onended = () => { swap(camTrack || null); onEnd?.() }
    return { stream: screen, stop: () => { track.stop(); swap(camTrack || null); onEnd?.() } }
  }

  leave() {
    Object.entries(this.handlers).forEach(([ev, fn]) => socket.off(ev, fn))
    if (socket.connected) socket.emit('class:leave')
    this.peers.forEach((p) => p.pc?.close())
    this.peers.clear()
    this.local?.getTracks().forEach((t) => t.stop())
    this.local = null
  }
}

// camera + mic, falling back to mic only, then to nothing (receive only)
export async function getMedia() {
  try { return await navigator.mediaDevices.getUserMedia({ video: { width: 640, height: 360 }, audio: true }) } catch { /* no camera */ }
  try { return await navigator.mediaDevices.getUserMedia({ audio: true }) } catch { /* no mic */ }
  return null
}
