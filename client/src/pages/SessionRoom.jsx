import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowLeft, Check, CircleCheck, CircleX, Clock, Download, EyeOff, FileSpreadsheet, Flag, Hand, Loader2, MessageCircleQuestion,
  Maximize, Maximize2, MessageSquare, Mic, MicOff, Minimize2, MonitorUp, PhoneOff, Pin, PinOff, Play, QrCode, RefreshCw, Search, Send, Square, Users, Video, VideoOff, X,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, errMsg, fmtDate, fmtDuration } from '@/lib/api'
import { participationPdf, buildReport } from '@/lib/pdf'
import { byClass, CSV_COLUMNS, pct, STATUS_LABEL, useRecords, ymd } from '@/lib/attendance'
import { useApi } from '@/lib/hooks'
import { usePrefs } from '@/lib/prefs'
import { socket } from '@/lib/socket'
import { Classroom, getMedia } from '@/lib/webrtc'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Switch } from '@/components/ui/switch'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { downloadCsv, Empty, ErrorBox, Loading, NoResults, StatusBadge, UserAvatar } from '@/components/common'
import { useAuth } from '@/lib/auth'
import ReportDialog from '@/components/ReportDialog'

const time = (d) => (d ? new Date(d).toLocaleTimeString([], { hour: '2-digit', minute: '2-digit' }) : '-')

function VideoTile({ stream, name, label, avatar, role, muted, mirrored, small, hand, main, pinned, onPin, screenShare }) {
  const ref = useRef(null)
  const box = useRef(null)
  const [dark, setDark] = useState(false)
  const [fs, setFs] = useState(false)
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null }, [stream])
  // a camera turned off on the other side still sends black frames: sample a tiny frame every second
  useEffect(() => {
    const c = document.createElement('canvas'); c.width = 8; c.height = 8
    const g = c.getContext('2d', { willReadFrequently: true })
    const i = setInterval(() => {
      const v = ref.current
      if (!v || !v.videoWidth) return setDark(true)
      try { g.drawImage(v, 0, 0, 8, 8); const d = g.getImageData(0, 0, 8, 8).data; let sum = 0; for (let k = 0; k < d.length; k += 4) sum += d[k] + d[k + 1] + d[k + 2]; setDark(sum / 192 < 6) } catch { setDark(false) }
    }, 1000)
    return () => clearInterval(i)
  }, [])
  useEffect(() => { const on = () => setFs(document.fullscreenElement === box.current); document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on) }, [])
  const full = () => (document.fullscreenElement ? document.exitFullscreen() : box.current?.requestFullscreen?.().catch(() => toast.error('Full screen is not available in this browser')))
  const hasVideo = stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live') && !dark
  const big = main || fs
  return (
    <div ref={box} className={cn('group relative overflow-hidden rounded-xl bg-[#12293F] ring-1 ring-white/10', main ? 'h-full w-full' : 'aspect-video', fs && 'rounded-none', hand && 'ring-2 ring-highlight')}>
      <video ref={ref} autoPlay playsInline muted={muted} onDoubleClick={full} className={cn('h-full w-full', big || screenShare ? 'object-contain' : 'object-cover', mirrored && '-scale-x-100', !hasVideo && 'opacity-0')} />
      <div className="absolute top-2 right-2 flex gap-1 opacity-0 transition-opacity group-hover:opacity-100 focus-within:opacity-100 [@media(hover:none)]:opacity-100">
        {onPin && !fs && <button type="button" onClick={onPin} aria-label={pinned ? `Unpin ${label || name}` : `Pin ${label || name} to the main view`} title={pinned ? 'Unpin' : 'Pin to main view'} className="flex size-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">{pinned ? <PinOff className="size-4" /> : <Pin className="size-4" />}</button>}
        <button type="button" onClick={full} aria-label={fs ? 'Exit full screen' : `Show ${label || name} full screen`} title={fs ? 'Exit full screen' : 'Full screen'} className="flex size-8 items-center justify-center rounded-full bg-black/60 text-white hover:bg-black/80">{fs ? <Minimize2 className="size-4" /> : <Maximize2 className="size-4" />}</button>
      </div>
      {!hasVideo && <div className="pointer-events-none absolute inset-0 flex items-center justify-center"><UserAvatar name={name} src={avatar} className={small ? 'size-10' : 'size-20'} fallbackClassName={cn('bg-primary text-primary-foreground', small ? 'text-sm' : 'text-2xl')} /></div>}
      <div className="absolute bottom-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-white">{label || name}{role === 'teacher' && ' · Teacher'}</div>
      {hand && <div className="absolute top-2 left-2 flex items-center gap-1 rounded-full bg-highlight px-2 py-0.5 text-xs font-semibold text-[#0B1A2B]"><Hand className="size-3.5" /> Hand raised</div>}
    </div>
  )
}

/* ---------------- live class ---------------- */
function LiveClass({ session, onStatus }) {
  const { user } = useAuth()
  const role = session.role
  const [joined, setJoined] = useState(false)
  const [joining, setJoining] = useState(false)
  const [peers, setPeers] = useState([])
  const [local, setLocal] = useState(null)
  const [mic, setMic] = useState(false)
  const [cam, setCam] = useState(false)
  const [canSpeak, setCanSpeak] = useState(role === 'teacher')
  const [handUp, setHandUp] = useState(false)
  const [hands, setHands] = useState([])
  const [messages, setMessages] = useState([])
  const [questions, setQuestions] = useState([])
  const [text, setText] = useState('')
  const [qText, setQText] = useState('')
  const [screen, setScreen] = useState(null)
  const [joinedAt, setJoinedAt] = useState(null)
  const [panel, setPanel] = useState(null) // 'chat' | 'people' | 'questions'
  const [pin, setPin] = useState(null) // tile id, 'none' = grid, null = automatic
  const roomRef = useRef(null)
  const [roomFs, setRoomFs] = useState(false)
  useEffect(() => { const on = () => setRoomFs(document.fullscreenElement === roomRef.current); document.addEventListener('fullscreenchange', on); return () => document.removeEventListener('fullscreenchange', on) }, [])
  const toggleRoomFs = () => (document.fullscreenElement ? document.exitFullscreen() : roomRef.current?.requestFullscreen?.().catch(() => toast.error('Full screen is not available in this browser')))
  const [unread, setUnread] = useState(0)
  const [clock, setClock] = useState(() => time(new Date()))
  const panelRef = useRef(null)
  useEffect(() => { panelRef.current = panel }, [panel])
  useEffect(() => { const i = setInterval(() => setClock(time(new Date())), 15000); return () => clearInterval(i) }, [])
  const seen = useRef(new Map()) // peer id -> first time we saw them (participant join time)
  const room = useRef(null)
  const chatEnd = useRef(null)

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [messages])
  useEffect(() => { peers.forEach((p) => { if (!seen.current.has(p.id)) seen.current.set(p.id, new Date()) }) }, [peers])

  const setTrack = (kind, on) => local?.getTracks().filter((t) => t.kind === kind).forEach((t) => { t.enabled = on })

  async function join() {
    setJoining(true)
    try {
      const stream = await getMedia()
      if (!stream) toast.info('No camera or microphone found. You can still watch and chat.')
      stream?.getAudioTracks().forEach((t) => { t.enabled = role === 'teacher' })
      stream?.getVideoTracks().forEach((t) => { t.enabled = role === 'teacher' })
      setMic(role === 'teacher' && !!stream?.getAudioTracks().length)
      setCam(role === 'teacher' && !!stream?.getVideoTracks().length)
      setLocal(stream)
      const c = new Classroom(session._id, setPeers)
      room.current = c
      const res = await c.join(stream)
      setHands(res.hands || [])
      setQuestions(res.questions || [])
      const hist = await api.get(`/classes/${session.class}/messages?session=${session._id}`)
      setMessages(hist.data.filter((m) => !m.deleted).map((m) => ({ _id: m._id, senderId: m.sender, name: m.senderName, text: m.text, at: m.createdAt })))
      setJoinedAt(new Date())
      setJoined(true)
      if (role === 'teacher') onStatus('live')
      setTimeout(() => roomRef.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }), 200)
      toast.success(role === 'teacher' ? 'You are live. Students can join now.' : 'You joined the class')
    } catch (e) {
      toast.error(errMsg(e))
      room.current?.leave()
      room.current = null
    } finally { setJoining(false) }
  }

  const leave = useCallback(() => {
    screen?.stop()
    room.current?.leave()
    room.current = null
    setJoined(false); setPeers([]); setLocal(null); setHandUp(false)
  }, [screen])

  useEffect(() => {
    if (!joined) return
    const on = {
      'chat:message': (m) => { setMessages((list) => [...list, m]); if (panelRef.current !== 'chat') setUnread((u) => u + 1) },
      'q:new': (q) => setQuestions((list) => [...list, q]),
      'q:updated': (q) => setQuestions((list) => list.map((x) => (x._id === q._id ? q : x))),
      'hands:update': (h) => { setHands(h); if (role === 'teacher' && h.length) toast(`${h.at(-1).name} raised a hand`, { id: 'hand-' + h.at(-1).uid }) },
      'hand:acked': () => { setCanSpeak(true); setHandUp(false); toast.success('The teacher allowed you to speak. Turn on your microphone.') },
      'hand:revoked': () => { setCanSpeak(false); setMic(false); setTrack('audio', false); toast.info('Speaking permission ended.') },
      'session:status': ({ status }) => { onStatus(status); if (status === 'ended') { toast.info('The class has ended'); leave() } },
    }
    Object.entries(on).forEach(([ev, fn]) => socket.on(ev, fn))
    return () => Object.entries(on).forEach(([ev, fn]) => socket.off(ev, fn))
  }, [joined, leave, onStatus]) // eslint-disable-line react-hooks/exhaustive-deps

  useEffect(() => () => room.current?.leave(), [])

  async function send(e) {
    e.preventDefault()
    if (!text.trim()) return
    const r = await socket.emitWithAck('chat:send', { text })
    if (!r.ok) toast.error(r.error); else setText('')
  }
  async function ask(e) {
    e.preventDefault()
    if (!qText.trim()) return
    const r = await socket.emitWithAck('q:ask', { text: qText })
    if (!r.ok) toast.error(r.error); else { setQText(''); toast.success('Question sent privately to the teacher') }
  }
  async function toggleHand() {
    const r = await socket.emitWithAck(handUp ? 'hand:lower' : 'hand:raise', {})
    if (!r?.ok) return toast.error(r?.error || 'Could not reach the class. Check your connection.')
    setHandUp(!handUp); if (!handUp) toast('Hand raised. The teacher can see it.')
  }
  async function hideMessage(id) {
    try { await api.delete('/messages/' + id); setMessages((l) => l.filter((m) => m._id !== id)); toast.success('Message hidden. Any report keeps its copy.') } catch (e) { toast.error(errMsg(e)) }
  }
  async function toggleScreen() {
    if (screen) return screen.stop()
    try { const s = await room.current.shareScreen(() => setScreen(null)); setScreen(s) } catch { /* cancelled */ }
  }

  if (!joined) {
    const waiting = role === 'student' && session.status !== 'live'
    return (
      <div className="clay mx-auto mt-6 max-w-lg p-8 text-center">
        <span className="mx-auto mb-4 flex size-16 items-center justify-center rounded-2xl bg-card text-primary shadow-sm"><Video className="size-8" /></span>
        <p className="text-xl font-semibold" style={{ fontFamily: 'var(--font-heading)' }}>{session.status === 'live' ? 'The class is live' : role === 'teacher' ? 'Ready to start the class?' : 'The class has not started yet'}</p>
        <p className="mx-auto mt-1 max-w-sm text-[15px] text-muted-foreground">
          {role === 'teacher' ? 'Joining starts the session and notifies your students.' : role === 'observer' ? 'You will join as an observer.' : 'You join with the microphone muted and camera off. Raise your hand to speak.'}
        </p>
        <Button size="lg" className="mt-6 w-full sm:w-auto" onClick={join} disabled={joining || waiting}>
          {joining ? <Loader2 className="animate-spin" /> : <Play />} {role === 'teacher' && session.status !== 'live' ? 'Start and join class' : 'Join class'}
        </Button>
        {waiting && <p className="mt-3 flex items-center justify-center gap-1.5 text-sm text-muted-foreground"><Loader2 className="size-3.5 animate-spin" /> Checking every few seconds. You will be able to join as soon as the teacher starts.</p>}
      </div>
    )
  }

  const teacher = peers.find((p) => p.role === 'teacher')
  const people = [{ id: 'me', name: user.name || 'You', label: 'You', avatar: user.avatar, role: room.current?.self?.role, at: joinedAt }, ...peers.map((p) => ({ ...p, at: seen.current.get(p.id) }))]
  const openQs = questions.filter((q) => !q.answered).length
  // stage: everyone's tile incl. mine (Meet style); a shared screen takes the big spot
  const tiles = [
    ...(screen ? [{ id: 'screen', stream: screen.stream, name: 'Your screen', label: 'You are presenting', screen: true }] : []),
    ...(role === 'teacher' ? peers : teacher ? [teacher, ...peers.filter((p) => p !== teacher)] : peers).map((p) => ({ ...p, hand: hands.some((h) => h.uid === p.uid) })),
    { id: 'me', stream: local, name: user.name || 'You', label: 'You', avatar: user.avatar, self: true, hand: handUp },
  ]
  const n = tiles.length
  const cols = n <= 1 ? 'grid-cols-1' : n <= 4 ? 'grid-cols-1 sm:grid-cols-2' : n <= 9 ? 'grid-cols-2 lg:grid-cols-3' : 'grid-cols-2 md:grid-cols-3 xl:grid-cols-4'
  const toggle = (p) => { setPanel(panel === p ? null : p); if (p === 'chat') setUnread(0) }
  // spotlight: a shared screen, or the teacher for students; teachers see a grid until they pin someone
  const autoPin = screen ? 'screen' : role !== 'teacher' && teacher ? teacher.id : null
  const pinnedId = pin === 'none' ? null : pin && tiles.some((t) => t.id === pin) ? pin : autoPin
  const main = tiles.find((t) => t.id === pinnedId)
  const rest = tiles.filter((t) => t !== main)
  const pinTo = (id) => setPin(pinnedId === id ? 'none' : id)
  const tile = (p, extra = {}) => <VideoTile key={p.id} stream={p.stream} name={p.name} label={p.label} avatar={p.avatar} role={p.role} hand={p.hand} muted={p.self || p.screen} mirrored={p.self && !screen} screenShare={p.screen} pinned={p.id === pinnedId} onPin={() => pinTo(p.id)} {...extra} />

  return (
    <div ref={roomRef} className={cn('flex h-[calc(100dvh-140px)] min-h-[420px] flex-col overflow-hidden rounded-xl bg-[#0B1A2B] text-white ring-1 ring-black/10', roomFs && 'h-screen rounded-none')}>
      <div className="relative flex min-h-0 flex-1">
        {/* video stage */}
        <div className="relative flex min-w-0 flex-1 flex-col p-3">
          {n === 1 && <p className="mb-3 rounded-lg bg-white/5 px-3 py-2 text-center text-sm text-white/75">{role === 'teacher' ? 'Waiting for students to join…' : 'Waiting for the teacher…'}</p>}
          {main ? (
            <div className="flex min-h-0 flex-1 flex-col gap-3 lg:flex-row">
              <div className="min-h-0 min-w-0 flex-1">{tile(main, { main: true })}</div>
              {rest.length > 0 && (
                <div className="scrollbar-slim flex h-28 shrink-0 gap-3 overflow-x-auto lg:h-auto lg:w-56 lg:flex-col lg:overflow-x-hidden lg:overflow-y-auto" aria-label="Other participants">
                  {rest.map((p) => <div key={p.id} className="w-44 shrink-0 lg:w-full">{tile(p, { small: true })}</div>)}
                </div>
              )}
            </div>
          ) : (
            <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto">
              <div className={cn('mx-auto grid min-h-full content-center gap-3', cols, n <= 2 && 'max-w-5xl')}>{tiles.map((p) => tile(p))}</div>
            </div>
          )}
          {/* raised-hand list, always visible to the teacher */}
          {role === 'teacher' && hands.length > 0 && (
            <div className="absolute top-3 left-3 z-10 w-64 rounded-xl bg-card p-3 text-foreground shadow-xl" role="region" aria-label="Raised hands">
              <p className="mb-2 flex items-center gap-1.5 text-sm font-semibold"><Hand className="size-4 text-warning-ink" /> Raised hands ({hands.length})</p>
              <ul className="space-y-1.5">
                {hands.map((h) => (
                  <li key={h.uid} className="flex items-center justify-between gap-2 rounded-lg bg-warning-soft px-2 py-1.5 text-sm">
                    <span className="truncate font-medium text-warning-ink">{h.name}</span>
                    <Button size="xs" className="h-7 px-2 text-xs" onClick={() => socket.emit('hand:ack', { uid: h.uid })}>Allow</Button>
                  </li>
                ))}
              </ul>
            </div>
          )}
        </div>

        {/* right side panel: chat / people / questions */}
        {panel && (
          <aside className="absolute inset-2 z-20 flex flex-col overflow-hidden rounded-xl bg-card text-foreground shadow-xl sm:static sm:inset-auto sm:my-3 sm:mr-3 sm:w-[360px] sm:shrink-0" aria-label="Side panel">
            <div className="flex items-center gap-1 border-b p-2">
              {[['chat', 'Chat'], ['people', `People (${people.length})`], ['questions', role === 'student' ? 'Ask' : `Questions${openQs ? ` (${openQs})` : ''}`]].map(([k, l]) => (
                <button key={k} type="button" onClick={() => toggle(k)} aria-pressed={panel === k} className={cn('h-9 rounded-md px-3 text-sm font-medium', panel === k ? 'bg-primary-soft text-primary' : 'text-muted-foreground hover:bg-muted')}>{l}</button>
              ))}
              <Button variant="ghost" size="icon-sm" className="ml-auto" aria-label="Close panel" onClick={() => setPanel(null)}><X /></Button>
            </div>

            {panel === 'chat' && (
              <div className="flex min-h-0 flex-1 flex-col p-3">
                <div className="scrollbar-slim flex-1 space-y-2 overflow-y-auto" aria-live="polite">
                  {messages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No messages yet. Say hello to the class.</p>}
                  {messages.map((m) => (
                    <div key={m._id} className="group text-sm">
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold">{m.name}{m.role === 'teacher' && <span className="ml-1 rounded-full bg-primary-soft px-1.5 text-[11px] font-semibold text-primary">Teacher</span>} <span className="font-normal text-xs text-muted-foreground">{time(m.at)}</span></span>
                        {role === 'teacher' && m.role !== 'teacher' && (
                          <span className="flex opacity-70 group-hover:opacity-100">
                            <ReportDialog classId={session.class} sessionId={session._id} student={{ id: m.senderId, name: m.name }} message={m}
                              trigger={<Button variant="ghost" size="icon-sm" aria-label="Report message"><Flag className="size-3.5" /></Button>} />
                            <Button variant="ghost" size="icon-sm" aria-label="Hide message" onClick={() => hideMessage(m._id)}><EyeOff className="size-3.5" /></Button>
                          </span>
                        )}
                      </div>
                      <p className="break-words text-foreground/90">{m.text}</p>
                    </div>
                  ))}
                  <div ref={chatEnd} />
                </div>
                {role !== 'observer' && (
                  <form onSubmit={send} className="flex gap-2 pt-2">
                    <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Send a message to everyone" maxLength={1000} aria-label="Chat message" className="rounded-full" />
                    <Button type="submit" size="icon" className="rounded-full" aria-label="Send message" disabled={!text.trim()}><Send /></Button>
                  </form>
                )}
              </div>
            )}

            {panel === 'questions' && (
              <div className="flex min-h-0 flex-1 flex-col p-3">
                {role === 'student' ? (
                  <form onSubmit={ask} className="space-y-3">
                    <label htmlFor="q-text" className="text-sm font-medium">Ask the teacher privately</label>
                    <Input id="q-text" value={qText} onChange={(e) => setQText(e.target.value)} placeholder="What does slow start mean?" maxLength={500} />
                    <Button type="submit" className="w-full" disabled={!qText.trim()}><MessageCircleQuestion /> Send question</Button>
                    <p className="text-xs text-muted-foreground">Only the teacher sees your question.</p>
                  </form>
                ) : (
                  <div className="scrollbar-slim flex-1 space-y-2 overflow-y-auto">
                    {questions.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No questions yet.</p>}
                    {questions.map((q) => (
                      <div key={q._id} className={cn('rounded-lg border p-3 text-sm', q.answered && 'opacity-70')}>
                        <div className="flex items-center justify-between gap-2"><p className="font-semibold">{q.studentName}</p><span className="text-xs text-muted-foreground">{time(q.createdAt)}</span></div>
                        <p>{q.text}</p>
                        {role === 'teacher' && !q.answered && <Button size="sm" variant="outline" className="mt-2" onClick={() => socket.emit('q:answer', { id: q._id })}><Check /> Mark answered</Button>}
                        {q.answered && <p className="mt-1 flex items-center gap-1 text-xs font-medium text-success-ink"><CircleCheck className="size-3.5" /> Answered</p>}
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {panel === 'people' && (
              <div className="scrollbar-slim flex-1 space-y-4 overflow-y-auto p-3">
                {role === 'teacher' && (
                  <div>
                    <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">Raised hands ({hands.length})</p>
                    {hands.length === 0 ? <p className="text-sm text-muted-foreground">No raised hands.</p> : hands.map((h) => (
                      <div key={h.uid} className="mb-2 flex items-center justify-between rounded-lg border border-warning/40 bg-warning-soft p-2 pl-3 text-sm">
                        <span className="flex items-center gap-2 font-medium text-warning-ink"><Hand className="size-4" /> {h.name}</span>
                        <Button size="sm" onClick={() => socket.emit('hand:ack', { uid: h.uid })}>Allow to speak</Button>
                      </div>
                    ))}
                  </div>
                )}
                <div>
                  <p className="mb-2 text-xs font-semibold uppercase tracking-wide text-muted-foreground">In the class ({people.length})</p>
                  <ul className="space-y-1">
                    {people.map((p) => (
                      <li key={p.id} className="flex items-center gap-3 rounded-md px-1 py-1.5 text-sm">
                        <UserAvatar name={p.name} src={p.avatar} className="size-10 shrink-0" fallbackClassName="text-sm" />
                        <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.label || p.name}{p.role === 'teacher' && ' (Teacher)'}{p.role === 'observer' && ' (Observer)'}</span><span className="block text-xs text-muted-foreground">Joined {time(p.at)}</span></span>
                        {(p.id === 'me' ? handUp : hands.some((h) => h.uid === p.uid)) && <Hand className="size-4 text-warning-ink" aria-label="Hand raised" />}
                        {role === 'teacher' && p.role === 'student' && p.uid && <Button variant="ghost" size="sm" onClick={() => socket.emit('hand:revoke', { uid: p.uid })}><MicOff /> Mute</Button>}
                      </li>
                    ))}
                  </ul>
                </div>
              </div>
            )}
          </aside>
        )}
      </div>

      {/* bottom control bar */}
      <div className="flex items-center gap-3 px-3 py-3 sm:px-5">
        <div className="hidden min-w-0 flex-1 items-center overflow-hidden text-sm whitespace-nowrap xl:flex"><span className="shrink-0 font-semibold tabular-nums">{clock}</span><span className="mx-2 shrink-0 text-white/40">|</span><span className="min-w-0 truncate text-white/80">{session.title}</span></div>
        <div className="flex flex-1 items-center justify-center gap-2 sm:gap-3 xl:flex-none">
          <Ctl label={mic ? 'Turn microphone off' : !canSpeak ? 'Raise your hand to unlock the microphone' : 'Turn microphone on'} off={!mic} pressed={mic}
            disabled={!local?.getAudioTracks().length || (!canSpeak && !mic)} onClick={() => { setTrack('audio', !mic); setMic(!mic) }}>{mic ? <Mic /> : <MicOff />}</Ctl>
          <Ctl label={cam ? 'Turn camera off' : 'Turn camera on'} off={!cam} pressed={cam} disabled={!local?.getVideoTracks().length} onClick={() => { setTrack('video', !cam); setCam(!cam) }}>{cam ? <Video /> : <VideoOff />}</Ctl>
          {role === 'student' && <Ctl label={handUp ? 'Lower hand' : 'Raise hand'} active={handUp} pressed={handUp} onClick={toggleHand}><Hand /></Ctl>}
          {role === 'teacher' && <Ctl label={`Raised hands (${hands.length})`} active={panel === 'people'} onClick={() => toggle('people')} badge={hands.length || null}><Hand /></Ctl>}
          {role === 'teacher' && <Ctl label={screen ? 'Stop presenting' : 'Present your screen'} active={!!screen} pressed={!!screen} onClick={toggleScreen} className="hidden sm:flex"><MonitorUp /></Ctl>}
          <Ctl label="Chat with everyone" active={panel === 'chat'} onClick={() => toggle('chat')} badge={unread || null}><MessageSquare /></Ctl>
          <Ctl label="People" active={panel === 'people'} onClick={() => toggle('people')} badge={people.length}><Users /></Ctl>
          <Ctl label={role === 'student' ? 'Ask the teacher privately' : 'Questions'} active={panel === 'questions'} onClick={() => toggle('questions')} badge={role !== 'student' && openQs ? openQs : null} className="hidden sm:flex"><MessageCircleQuestion /></Ctl>
          <Ctl label={roomFs ? 'Exit full screen' : 'Full screen'} active={roomFs} pressed={roomFs} onClick={toggleRoomFs} className="hidden sm:flex">{roomFs ? <Minimize2 /> : <Maximize />}</Ctl>
          <button type="button" onClick={leave} aria-label="Leave the class" title="Leave the class"
            className="ml-1 flex h-12 items-center gap-2 rounded-full bg-[#B42318] px-5 font-semibold text-white transition-colors hover:bg-[#9A1D14] focus-visible:ring-3 focus-visible:ring-white/60 focus-visible:outline-none">
            <PhoneOff className="size-5" /><span className="hidden sm:inline">Leave</span>
          </button>
        </div>
        <div className="hidden flex-1 xl:block" />
      </div>
      {role === 'student' && !canSpeak && <p className="-mt-1 pb-2 text-center text-xs text-white/60">Your microphone unlocks when the teacher accepts your raised hand.</p>}
    </div>
  )
}

/* round Meet-style control: red when a device is off, light when a panel/toggle is on */
function Ctl({ label, off, active, pressed, badge, disabled, onClick, children, className }) {
  return (
    <button type="button" onClick={onClick} disabled={disabled} aria-label={label} title={label} aria-pressed={pressed ?? (active || undefined)}
      className={cn('relative flex size-12 shrink-0 items-center justify-center rounded-full transition-colors focus-visible:ring-3 focus-visible:ring-white/60 focus-visible:outline-none disabled:cursor-not-allowed disabled:opacity-45 [&_svg]:size-5',
        off ? 'bg-[#B42318] text-white hover:bg-[#9A1D14]' : active ? 'bg-[#D6E4F2] text-[#0F2D4D] hover:bg-white' : 'bg-white/12 text-white hover:bg-white/20', className)}>
      {children}
      {badge != null && <span className="absolute -top-0.5 -right-0.5 flex h-5 min-w-5 items-center justify-center rounded-full bg-highlight px-1 text-[11px] font-bold text-[#0B1A2B]">{badge}</span>}
    </button>
  )
}

/* ---------------- QR attendance (teacher): rotating 60-second code ---------------- */
function Countdown({ left, total = 60 }) {
  const r = 26, c = 2 * Math.PI * r
  return (
    <div className="relative size-16" role="timer" aria-label={`${left} seconds left`}>
      <svg viewBox="0 0 64 64" className="size-16 -rotate-90"><circle cx="32" cy="32" r={r} className="fill-none stroke-muted" strokeWidth="6" /><circle cx="32" cy="32" r={r} className={cn('fill-none transition-[stroke-dashoffset] duration-1000 ease-linear', left <= 10 ? 'stroke-warning' : 'stroke-primary')} strokeWidth="6" strokeLinecap="round" strokeDasharray={c} strokeDashoffset={c * (1 - left / total)} /></svg>
      <span className="absolute inset-0 flex items-center justify-center text-base font-bold tabular-nums">{left}s</span>
    </div>
  )
}

function AttendancePanel({ session }) {
  const { t } = usePrefs()
  const win = useApi(`/sessions/${session._id}/attendance/window`)
  const list = useApi(`/sessions/${session._id}/attendance`)
  const log = useApi(`/sessions/${session._id}/participation`)
  const [rotate, setRotate] = useState(true)
  const [opening, setOpening] = useState(false)
  const [now, setNow] = useState(Date.now())
  const [q, setQ] = useState('')
  const [filter, setFilter] = useState('')
  const [fix, setFix] = useState(null) // pending correction { sid, name, from, to }
  const [reason, setReason] = useState('')
  const live = session.status !== 'ended'
  const classRec = useRecords({ class: session.class })
  const pctOf = useMemo(() => new Map(classRec.rows.map((r) => [String(r.student._id), r.percentage])), [classRec.rows])

  // the device clock can be off by minutes, so all countdowns use server time (skew = server - device)
  const skew = useRef(0)
  useEffect(() => { if (win.data?.serverNow) skew.current = new Date(win.data.serverNow).getTime() - Date.now() }, [win.data])
  const lastAuto = useRef(0)
  const open = useCallback(async (quiet) => {
    setOpening(true)
    try {
      const { data } = await api.post(`/sessions/${session._id}/attendance/start`, { minutes: 1 })
      // older servers send no serverNow: the window was created just now and lasts 60 s
      skew.current = data.serverNow ? new Date(data.serverNow).getTime() - Date.now() : new Date(data.expiresAt).getTime() - 60_000 - Date.now()
      setNow(Date.now() + skew.current)
      win.setData(data)
      if (!quiet) toast.success('QR attendance is open. The code changes every 60 seconds.')
    } catch (e) { toast.error(errMsg(e)) } finally { setOpening(false) }
  }, [session._id]) // eslint-disable-line react-hooks/exhaustive-deps

  const active = win.data && new Date(win.data.expiresAt).getTime() > now
  const left = active ? Math.max(0, Math.round((new Date(win.data.expiresAt).getTime() - now) / 1000)) : 0
  useEffect(() => {
    const i = setInterval(() => setNow(Date.now() + skew.current), 1000)
    return () => clearInterval(i)
  }, [])
  // refresh the list while the window is open, and rotate the code when it expires (at most once every 15 s)
  useEffect(() => { if (active && left % 5 === 0) list.reload() }, [left]) // eslint-disable-line react-hooks/exhaustive-deps
  const rotated = useRef(null)
  useEffect(() => {
    if (win.data && !active && rotate && live && rotated.current !== win.data.token && Date.now() - lastAuto.current > 15_000) {
      rotated.current = win.data.token; lastAuto.current = Date.now(); open(true)
    }
  }, [active, rotate, live, win.data, open])

  const url = active ? `${window.location.origin}/attend/${win.data.token}` : ''
  const byStudent = useMemo(() => new Map((log.data?.students || []).map((s) => [s.student._id, s])), [log.data])
  const rows = (list.data || []).map((r) => {
    const p = byStudent.get(r.student._id)
    return { ...r, join: p?.firstJoin, leave: p?.intervals.at(-1)?.leftAt, minutes: p ? Math.round(p.totalMs / 60000) : 0, connected: p?.connected }
  })
  const count = (s) => rows.filter((r) => r.status === s).length
  const shown = rows.filter((r) => (!filter || r.status === filter) && (!q || `${r.student.name} ${r.student.email} ${r.student.studentId || ''}`.toLowerCase().includes(q.toLowerCase())))

  async function setStatus(sid, status, name, why) {
    const prev = rows.find((r) => r.student._id === sid)?.status
    try {
      await api.put(`/sessions/${session._id}/attendance/${sid}`, { status, reason: why || undefined }); list.reload(); classRec.reload()
      toast.success(`${name}: ${STATUS_LABEL[prev]} changed to ${STATUS_LABEL[status]}`, { description: 'The correction is recorded.', action: { label: 'Undo', onClick: async () => { await api.put(`/sessions/${session._id}/attendance/${sid}`, { status: prev, reason: 'Undo' }); list.reload() } } })
    } catch (e) { toast.error(errMsg(e)) }
  }
  const tableRows = () => shown.map((r) => [r.student.name, r.student.studentId || '-', STATUS_LABEL[r.status], time(r.join), r.leave ? time(r.leave) : r.connected ? 'connected' : '-', r.minutes, r.corrections?.length ? `${STATUS_LABEL[r.corrections.at(-1).from]} to ${STATUS_LABEL[r.corrections.at(-1).to]} by ${r.corrections.at(-1).byName || 'teacher'}` : ''])
  const columns = ['Student Name', 'Student ID', 'Status', 'Join Time', 'Leave Time', 'Total Minutes', 'Correction']
  const csv = () => downloadCsv(`attendance-${session.title}.csv`, [CSV_COLUMNS, ...shown.map((r) => [r.student.name || r.student.email, r.student.studentId || '', session.className, ymd(session.startsAt), STATUS_LABEL[r.status], r.join ? time(r.join) : '', r.leave ? time(r.leave) : '', r.minutes, pctOf.has(String(r.student._id)) ? pctOf.get(String(r.student._id)) + '%' : ''])])
  const att = pct(count('present') + count('late'), rows.length)
  const pdf = () => {
    const shownRows = shown.map((r) => ({ ...r, class: { _id: session.class, title: session.className, course: '' } }))
    buildReport({
      title: 'Session attendance', prefix: 'SES', filename: `attendance-${session.title}`, subtitle: `${session.className} · ${session.title}`,
      meta: [['Date', new Date(session.startsAt).toLocaleDateString()], ['Started', session.startedAt ? time(session.startedAt) : '-'], ['Students', rows.length], ...(filter ? [['Status filter', STATUS_LABEL[filter]]] : []), ...(q ? [['Search', q]] : [])],
      summary: [['Present', count('present')], ['Late', `${count('late')} (${pct(count('late'), rows.length)}%)`], ['Absent', count('absent')], ['Attendance', att + '%']], columns, rows: tableRows(),
      charts: { bars: byClass(shownRows) },
      note: '0-10 min after start = Present, later = Late, no scan = Absent. Attendance % = (Present + Late) / total.',
    }).save()
  }

  return (
    <div className="space-y-4">
      <p className="rounded-lg border bg-card p-3 text-sm text-muted-foreground"><b className="text-foreground">Rule:</b> {t('rule.late')}</p>
      <div className="grid gap-4 lg:grid-cols-[360px_1fr]">
        {/* printed token (skeuomorphic) */}
        <div className="token-paper overflow-hidden">
          <div className="flex items-center justify-between px-5 pt-5">
            <div><p className="text-[11px] font-bold uppercase tracking-widest text-muted-foreground">Attendance token</p><p className="font-semibold">{session.className}</p></div>
            {active && <Countdown left={left} />}
          </div>
          <div className="px-5 pb-4 pt-3 text-center">
            {active ? (
              <>
                <div className="inline-block rounded-lg border bg-white p-3"><QRCodeSVG value={url} size={208} /></div>
                <p className="mt-3 text-[11px] font-semibold uppercase tracking-widest text-muted-foreground">Token number</p>
                <p className="select-all font-mono text-2xl font-bold tracking-[0.2em]">{win.data.token.slice(0, 6).toUpperCase()}</p>
                <p className="mt-1 break-all font-mono text-[11px] text-muted-foreground">Full code: {win.data.token}</p>
              </>
            ) : (
              <div className="py-6">
                <QrCode className="mx-auto mb-3 size-12 text-muted-foreground" />
                <p className="text-sm text-muted-foreground">{live ? 'Show this token on the screen. Students scan it with their phone camera.' : 'This session has ended.'}</p>
              </div>
            )}
          </div>
          <div className="token-perf" />
          <div className="space-y-3 px-5 pb-5 pt-2">
            {live && (
              <>
                {!active && <Button className="w-full" onClick={() => open(false)} disabled={opening}>{opening ? <Loader2 className="animate-spin" /> : <QrCode />} {t('btn.startAttendance')}</Button>}
                {active && <Button variant="outline" className="w-full" onClick={() => open(true)} disabled={opening}><RefreshCw /> New code now</Button>}
                <label className="flex items-center justify-between gap-2 text-sm"><span>Refresh the code every 60 seconds<span className="block text-xs text-muted-foreground">Stops screenshots being shared</span></span><Switch checked={rotate} onCheckedChange={setRotate} /></label>
              </>
            )}
            <p className="text-xs text-muted-foreground">Show this token on the class screen. Duplicate scans and students not in the class are rejected.</p>
          </div>
        </div>

        <Card className="gap-0 py-0">
          <CardHeader className="space-y-3 border-b p-4">
            <div className="flex flex-wrap items-center gap-2">
              <CardTitle className="mr-auto text-base">Attendance · {fmtDate(session.startsAt)} <span className="ml-1 text-sm font-normal text-muted-foreground">{att}% attended · Late {pct(count('late'), rows.length)}%</span></CardTitle>
              <Button variant="outline" size="sm" disabled={!rows.length} onClick={pdf}><Download /> PDF</Button>
              <Button variant="outline" size="sm" disabled={!shown.length} onClick={csv}><FileSpreadsheet /> CSV</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[['', 'All', rows.length, null], ['present', t('status.present'), count('present'), CircleCheck], ['late', t('status.late'), count('late'), Clock], ['absent', t('status.absent'), count('absent'), CircleX]].map(([k, l, n, I]) => (
                <button key={k || 'all'} onClick={() => setFilter(k)} aria-pressed={filter === k}
                  className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors',
                    filter === k ? (k === 'present' ? 'border-success bg-success-soft text-success-ink' : k === 'late' ? 'border-warning bg-warning-soft text-warning-ink' : k === 'absent' ? 'border-danger bg-danger-soft text-danger-ink' : 'border-primary bg-primary text-primary-foreground') : 'bg-card hover:border-primary/40')}>
                  {I && <I className="size-4" />}{l} <span className="tabular-nums">{n}</span>
                </button>
              ))}
              <div className="relative ml-auto w-full sm:w-56"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Name, email or student ID" className="h-9 pl-9" aria-label="Search students" /></div>
            </div>
          </CardHeader>
          <CardContent className="p-0">
            {list.loading ? <div className="p-4"><Loading /></div> : !rows.length ? <p className="p-6 text-center text-sm text-muted-foreground">No students are enrolled in this class.</p> : !shown.length ? <div className="p-4"><NoResults query={q} onClear={() => { setQ(''); setFilter('') }} /></div> : (
              <div className="overflow-x-auto">
                <Table>
                  <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Status</TableHead><TableHead>Join</TableHead><TableHead>Leave</TableHead><TableHead>Minutes</TableHead><TableHead>Correct</TableHead></TableRow></TableHeader>
                  <TableBody>
                    {shown.map((r) => (
                      <TableRow key={r.student._id}>
                        <TableCell>
                          <p className="font-semibold">{r.student.name}{r.student.studentId && <span className="ml-1.5 text-xs font-normal text-muted-foreground">{r.student.studentId}</span>}</p>
                          <p className="text-xs text-muted-foreground">{r.method ? `${r.method === 'qr' ? 'QR scan' : 'Marked by teacher'} at ${time(r.at)}` : 'No scan'}</p>
                          {r.corrections?.length > 0 && (
                            <details className="mt-1 text-xs">
                              <summary className="cursor-pointer font-medium text-primary">Corrected {r.corrections.length > 1 ? `${r.corrections.length} times` : ''}: {STATUS_LABEL[r.corrections.at(-1).from]} to {STATUS_LABEL[r.corrections.at(-1).to]}</summary>
                              <ul className="mt-1 space-y-0.5 text-muted-foreground">{r.corrections.map((c, i) => <li key={i}>{STATUS_LABEL[c.from]} to {STATUS_LABEL[c.to]} by {c.byName || 'teacher'}, {new Date(c.at).toLocaleString([], { dateStyle: 'short', timeStyle: 'short' })}{c.reason ? ` · "${c.reason}"` : ''}</li>)}</ul>
                            </details>
                          )}
                        </TableCell>
                        <TableCell><StatusBadge status={r.status} /></TableCell>
                        <TableCell className="tabular-nums">{time(r.join)}</TableCell>
                        <TableCell className="tabular-nums">{r.leave ? time(r.leave) : r.connected ? <span className="text-success-ink">connected</span> : '-'}</TableCell>
                        <TableCell className="tabular-nums">{r.minutes}</TableCell>
                        <TableCell>
                          <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={r.status} onChange={(e) => { setReason(''); setFix({ sid: r.student._id, name: r.student.name, from: r.status, to: e.target.value }) }} aria-label={`Correct status for ${r.student.name}`}>
                            <option value="present">{t('status.present')}</option><option value="late">{t('status.late')}</option><option value="absent">{t('status.absent')}</option>
                          </select>
                        </TableCell>
                      </TableRow>
                    ))}
                  </TableBody>
                </Table>
              </div>
            )}
          </CardContent>
        </Card>
      </div>
      <Dialog open={!!fix} onOpenChange={(o) => !o && setFix(null)}>
        <DialogContent>
          <DialogHeader><DialogTitle>Change {fix?.name} from {STATUS_LABEL[fix?.from]} to {STATUS_LABEL[fix?.to]}?</DialogTitle><DialogDescription>The change is saved with your name and the time, and appears in the correction history.</DialogDescription></DialogHeader>
          <label htmlFor="fix-reason" className="text-sm font-medium">Reason <span className="font-normal text-muted-foreground">(optional)</span></label>
          <Input id="fix-reason" value={reason} onChange={(e) => setReason(e.target.value)} maxLength={200} placeholder="Network problem, joined on time" />
          <DialogFooter><Button variant="outline" onClick={() => setFix(null)}>Cancel</Button><Button onClick={() => { const f = fix; setFix(null); setStatus(f.sid, f.to, f.name, reason.trim()) }}><Check /> Save correction</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}

/* ---------------- participation history (teacher / admin) ---------------- */
function ParticipationPanel({ session }) {
  const { data, loading, error, reload } = useApi(`/sessions/${session._id}/participation`)
  const questions = useApi(`/sessions/${session._id}/questions`)
  const att = useApi(session.role === 'teacher' ? `/sessions/${session._id}/attendance` : null, { skip: session.role !== 'teacher' })
  const statusOf = useMemo(() => new Map((att.data || []).map((a) => [a.student._id, a])), [att.data])
  const [q, setQ] = useState('')
  useEffect(() => {
    if (session.status !== 'live') return
    const i = setInterval(reload, 10000)
    return () => clearInterval(i)
  }, [session.status, reload])
  const rows = (data?.students || []).filter((r) => !q || `${r.student.name} ${r.student.email}`.toLowerCase().includes(q.toLowerCase()))
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center gap-2">
        <p className="mr-auto max-w-[65ch] text-sm text-muted-foreground">Join and leave history for this session. It shows connection time, not attention or physical presence.</p>
        <div className="relative w-full sm:w-56"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search student" className="h-9 pl-9" aria-label="Search students" /></div>
        <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => participationPdf(session, rows, fmtDuration).save()}><Download /> PDF</Button>
        <Button variant="outline" size="sm" disabled={!data?.students.length} onClick={() => downloadCsv(`join-leave-${session.title}.csv`, [CSV_COLUMNS, ...rows.map((r) => { const a = statusOf.get(r.student._id); return [r.student.name || r.student.email, a?.student.studentId || r.student.studentId || '', session.className, ymd(session.startsAt), a ? STATUS_LABEL[a.status] : '', time(r.firstJoin), r.intervals.at(-1)?.leftAt ? time(r.intervals.at(-1).leftAt) : 'connected', Math.round(r.totalMs / 60000), ''] })])}><FileSpreadsheet /> CSV</Button>
      </div>
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : !data?.students.length ? <Empty icon={Users} title="No student has joined yet" text="Join times appear here as soon as students connect." /> : !rows.length ? <NoResults query={q} onClear={() => setQ('')} /> : (
        <Card className="py-0"><CardContent className="overflow-x-auto p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Join time</TableHead><TableHead>Leave time</TableHead><TableHead>Total</TableHead><TableHead>Intervals</TableHead></TableRow></TableHeader>
            <TableBody>
              {rows.map((r) => (
                <TableRow key={r.student._id}>
                  <TableCell><p className="font-semibold">{r.student.name}</p>{r.connected ? <StatusBadge status="live" className="mt-1" /> : r.joins > 1 && <p className="text-xs text-muted-foreground">Rejoined {r.joins - 1} time{r.joins > 2 ? 's' : ''}</p>}</TableCell>
                  <TableCell className="tabular-nums">{time(r.firstJoin)}</TableCell>
                  <TableCell className="tabular-nums">{r.intervals.at(-1)?.leftAt ? time(r.intervals.at(-1).leftAt) : 'connected'}</TableCell>
                  <TableCell className="font-semibold tabular-nums">{Math.round(r.totalMs / 60000)} min</TableCell>
                  <TableCell className="text-xs tabular-nums text-muted-foreground">{r.intervals.map((i, k) => <div key={k}>{time(i.joinedAt)} to {i.leftAt ? time(i.leftAt) : 'now'} ({fmtDuration(i.ms)})</div>)}</TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
      <Card className="gap-0 py-0">
        <CardHeader className="border-b px-5 py-4"><CardTitle className="text-base">Questions asked ({questions.data?.length || 0})</CardTitle></CardHeader>
        <CardContent className="space-y-2 p-5">
          {!questions.data?.length ? <p className="text-sm text-muted-foreground">No questions in this session.</p> : questions.data.map((x) => (
            <div key={x._id} className="flex items-start justify-between gap-2 border-b pb-2 text-sm last:border-0">
              <p><span className="font-semibold">{x.studentName}:</span> {x.text}</p>
              <span className="shrink-0"><StatusBadge status={x.answered ? 'resolved' : 'pending'} className="normal-case" /></span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

export default function SessionRoom() {
  const { id } = useParams()
  const [params] = useSearchParams()
  const { data: session, setData, loading, error, reload } = useApi(`/sessions/${id}`)
  const setStatus = useCallback((status) => setData((s) => (s ? { ...s, status } : s)), [setData])
  const [confirmEnd, setConfirmEnd] = useState(false)

  useEffect(() => {
    if (!session || session.status !== 'upcoming' || session.role !== 'student') return
    const i = setInterval(reload, 8000)
    return () => clearInterval(i)
  }, [session, reload])

  async function control(action) {
    try { const { data } = await api.post(`/sessions/${id}/${action}`); setStatus(data.status); toast.success(action === 'end' ? 'Session ended. Join and leave times are saved.' : 'Session is live. Students were notified.') } catch (e) { toast.error(errMsg(e)) }
  }

  if (loading && !session) return <div className="p-6"><Loading rows={4} /></div>
  if (error) return <div className="p-6"><ErrorBox error={error} onRetry={reload} /></div>
  const staff = session.role === 'teacher' || session.role === 'observer'
  const startTab = params.get('panel') === 'attendance' && session.role === 'teacher' ? 'attendance' : session.status === 'ended' ? 'participation' : 'live'

  return (
    <div className="space-y-4 p-4 pb-28 md:p-6 lg:pb-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex min-w-0 items-center gap-3">
          <Button asChild variant="ghost" size="icon" aria-label="Back to class"><Link to={`/classes/${session.class}`}><ArrowLeft /></Link></Button>
          <div className="min-w-0">
            <h1 className="truncate text-[22px] font-bold md:text-[26px]">{session.title}</h1>
            <p className="text-sm text-muted-foreground">{session.className} · {fmtDate(session.startsAt)}</p>
          </div>
          <StatusBadge status={session.status} />
        </div>
        {session.role === 'teacher' && session.status !== 'ended' && (
          <div className="flex gap-2">
            {session.status === 'upcoming' && <Button variant="outline" onClick={() => control('start')}><Play /> Mark as live</Button>}
            <Button variant="destructive" onClick={() => setConfirmEnd(true)}><Square /> End session</Button>
          </div>
        )}
      </div>

      {session.status === 'ended' && !staff ? (
        <Empty icon={Video} title="This session has ended" text="Your attendance is saved. Notes from this lecture are in the class resources.">
          <Button asChild><Link to={`/classes/${session.class}?tab=resources`}>Open class resources</Link></Button>
        </Empty>
      ) : staff ? (
        <Tabs defaultValue={startTab}>
          <TabsList className="mb-2 h-auto">
            {session.status !== 'ended' && <TabsTrigger value="live" className="h-10 px-4"><Video /> Live class</TabsTrigger>}
            {session.role === 'teacher' && <TabsTrigger value="attendance" className="h-10 px-4"><QrCode /> Attendance</TabsTrigger>}
            <TabsTrigger value="participation" className="h-10 px-4"><Users /> Join and leave log</TabsTrigger>
          </TabsList>
          {session.status !== 'ended' && <TabsContent value="live" forceMount className="data-[state=inactive]:hidden"><LiveClass session={session} onStatus={setStatus} /></TabsContent>}
          {session.role === 'teacher' && <TabsContent value="attendance"><AttendancePanel session={session} /></TabsContent>}
          <TabsContent value="participation"><ParticipationPanel session={session} /></TabsContent>
        </Tabs>
      ) : (
        <LiveClass session={session} onStatus={setStatus} />
      )}

      <Dialog open={confirmEnd} onOpenChange={setConfirmEnd}>
        <DialogContent className="glass">
          <DialogHeader><DialogTitle>End this session for everyone?</DialogTitle><DialogDescription>All students are disconnected and their leave times are recorded. You cannot restart an ended session.</DialogDescription></DialogHeader>
          <DialogFooter><Button variant="outline" onClick={() => setConfirmEnd(false)}>Keep teaching</Button><Button variant="destructive" onClick={() => { setConfirmEnd(false); control('end') }}><Square /> End session</Button></DialogFooter>
        </DialogContent>
      </Dialog>
    </div>
  )
}
