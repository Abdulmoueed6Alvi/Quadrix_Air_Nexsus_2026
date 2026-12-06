import { useCallback, useEffect, useMemo, useRef, useState } from 'react'
import { Link, useParams, useSearchParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import {
  ArrowLeft, Check, CircleCheck, CircleX, Clock, Download, EyeOff, FileSpreadsheet, Flag, Hand, Loader2, MessageCircleQuestion,
  Mic, MicOff, MonitorUp, PhoneOff, Play, QrCode, RefreshCw, Search, Send, Square, Users, Video, VideoOff,
} from 'lucide-react'
import { toast } from 'sonner'
import { cn } from 'cn'
import { api, errMsg, fmtDate, fmtDuration } from '@/lib/api'
import { participationPdf, buildReport } from '@/lib/pdf'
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

function VideoTile({ stream, name, label, avatar, role, muted, mirrored, small }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null }, [stream])
  const hasVideo = stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live')
  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-black/90 ring-1 ring-border">
      <video ref={ref} autoPlay playsInline muted={muted} className={cn('h-full w-full object-cover', mirrored && '-scale-x-100', !hasVideo && 'opacity-0')} />
      {!hasVideo && <div className="absolute inset-0 flex items-center justify-center"><UserAvatar name={name} src={avatar} className={small ? 'size-10' : 'size-20'} fallbackClassName={cn('bg-primary text-primary-foreground', small ? 'text-sm' : 'text-2xl')} /></div>}
      <div className="absolute bottom-2 left-2 rounded-md bg-black/65 px-2 py-0.5 text-xs font-medium text-white">{label || name}{role === 'teacher' && ' · Teacher'}</div>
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
      'chat:message': (m) => setMessages((list) => [...list, m]),
      'q:new': (q) => setQuestions((list) => [...list, q]),
      'q:updated': (q) => setQuestions((list) => list.map((x) => (x._id === q._id ? q : x))),
      'hands:update': setHands,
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
  const others = role === 'teacher' ? peers.filter((p) => p.role !== 'teacher') : teacher ? [teacher] : []
  const people = [{ id: 'me', name: user.name || 'You', label: 'You', avatar: user.avatar, role: room.current?.self?.role, at: joinedAt }, ...peers.map((p) => ({ ...p, at: seen.current.get(p.id) }))]
  const openQs = questions.filter((q) => !q.answered).length

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_380px]">
      <div className="space-y-3">
        <div className={cn('grid gap-3', others.length > 1 && 'sm:grid-cols-2 lg:grid-cols-3')}>
          {others.length === 0 && <div className="flex aspect-video items-center justify-center rounded-xl bg-black/90 text-white/75">{role === 'teacher' ? 'Waiting for students to join…' : 'Waiting for the teacher…'}</div>}
          {others.map((p) => <VideoTile key={p.id} stream={p.stream} name={p.name} avatar={p.avatar} role={p.role} />)}
        </div>
        <div className="flex flex-wrap items-center gap-3 rounded-xl border bg-card p-3">
          <div className="w-40"><VideoTile small stream={screen?.stream || local} name={user.name || 'You'} label="You" avatar={user.avatar} muted mirrored={!screen} /></div>
          <div className="flex flex-wrap gap-2">
            <Button variant={mic ? 'default' : 'outline'} size="icon" aria-label={mic ? 'Turn microphone off' : 'Turn microphone on'} aria-pressed={mic} disabled={!local?.getAudioTracks().length || (!canSpeak && !mic)} onClick={() => { setTrack('audio', !mic); setMic(!mic) }}>{mic ? <Mic /> : <MicOff />}</Button>
            <Button variant={cam ? 'default' : 'outline'} size="icon" aria-label={cam ? 'Turn camera off' : 'Turn camera on'} aria-pressed={cam} disabled={!local?.getVideoTracks().length} onClick={() => { setTrack('video', !cam); setCam(!cam) }}>{cam ? <Video /> : <VideoOff />}</Button>
            {role === 'teacher' && <Button variant={screen ? 'default' : 'outline'} onClick={toggleScreen}><MonitorUp /> {screen ? 'Stop sharing' : 'Share screen'}</Button>}
            {role === 'student' && <Button variant={handUp ? 'default' : 'outline'} onClick={toggleHand} aria-pressed={handUp}><Hand /> {handUp ? 'Lower hand' : 'Raise hand'}</Button>}
            <Button variant="destructive" onClick={leave}><PhoneOff /> Leave</Button>
          </div>
          {role === 'student' && !canSpeak && <p className="text-[13px] text-muted-foreground">Your microphone unlocks when the teacher accepts your raised hand.</p>}
        </div>
      </div>

      <Card className="flex h-[72vh] flex-col py-0">
        <Tabs defaultValue="chat" className="flex min-h-0 flex-1 flex-col p-3">
          <TabsList className="w-full">
            <TabsTrigger value="chat">Chat</TabsTrigger>
            <TabsTrigger value="questions">Questions{role !== 'student' && openQs ? ` (${openQs})` : ''}</TabsTrigger>
            <TabsTrigger value="people" className="gap-1">People{role === 'teacher' && hands.length > 0 && <span className="inline-flex items-center gap-0.5 rounded-full bg-warning-soft px-1.5 text-[11px] font-bold text-warning-ink"><Hand className="size-3" />{hands.length}</span>}</TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="flex min-h-0 flex-1 flex-col">
            <div className="scrollbar-slim flex-1 space-y-2 overflow-y-auto py-2" aria-live="polite">
              {messages.length === 0 && <p className="py-6 text-center text-sm text-muted-foreground">No messages yet. Say hello to the class.</p>}
              {messages.map((m) => (
                <div key={m._id} className="group rounded-lg bg-muted px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-semibold">{m.name}{m.role === 'teacher' && <span className="ml-1 rounded-full bg-primary-soft px-1.5 text-[11px] font-semibold text-primary">Teacher</span>}</span>
                    {role === 'teacher' && m.role !== 'teacher' && (
                      <span className="flex opacity-70 group-hover:opacity-100">
                        <ReportDialog classId={session.class} sessionId={session._id} student={{ id: m.senderId, name: m.name }} message={m}
                          trigger={<Button variant="ghost" size="icon-sm" aria-label="Report message"><Flag className="size-3.5" /></Button>} />
                        <Button variant="ghost" size="icon-sm" aria-label="Hide message" onClick={() => hideMessage(m._id)}><EyeOff className="size-3.5" /></Button>
                      </span>
                    )}
                  </div>
                  <p className="break-words">{m.text}</p>
                </div>
              ))}
              <div ref={chatEnd} />
            </div>
            {role !== 'observer' && (
              <form onSubmit={send} className="flex gap-2 pt-2">
                <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Message the class" maxLength={1000} aria-label="Chat message" />
                <Button type="submit" size="icon" aria-label="Send message"><Send /></Button>
              </form>
            )}
          </TabsContent>

          <TabsContent value="questions" className="flex min-h-0 flex-1 flex-col">
            {role === 'student' ? (
              <form onSubmit={ask} className="space-y-3 py-2">
                <label htmlFor="q-text" className="text-sm font-medium">Ask the teacher privately</label>
                <Input id="q-text" value={qText} onChange={(e) => setQText(e.target.value)} placeholder="What does slow start mean?" maxLength={500} />
                <Button type="submit" className="w-full" disabled={!qText.trim()}><MessageCircleQuestion /> Send question</Button>
                <p className="text-xs text-muted-foreground">Only the teacher sees your question.</p>
              </form>
            ) : (
              <div className="scrollbar-slim flex-1 space-y-2 overflow-y-auto py-2">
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
          </TabsContent>

          <TabsContent value="people" className="scrollbar-slim flex-1 space-y-4 overflow-y-auto py-2">
            {role === 'teacher' && (
              <div>
                <p className="mb-2 text-sm font-semibold">Raised hands ({hands.length})</p>
                {hands.length === 0 ? <p className="text-sm text-muted-foreground">No raised hands.</p> : hands.map((h) => (
                  <div key={h.uid} className="mb-2 flex items-center justify-between rounded-lg border border-warning/40 bg-warning-soft p-2 pl-3 text-sm">
                    <span className="flex items-center gap-2 font-medium text-warning-ink"><Hand className="size-4" /> {h.name}</span>
                    <Button size="sm" onClick={() => socket.emit('hand:ack', { uid: h.uid })}>Allow to speak</Button>
                  </div>
                ))}
              </div>
            )}
            <div>
              <p className="mb-2 text-sm font-semibold">In class ({people.length})</p>
              <ul className="space-y-1">
                {people.map((p) => (
                  <li key={p.id} className="flex items-center gap-3 rounded-md px-1 py-1.5 text-sm">
                    <UserAvatar name={p.name} src={p.avatar} className="size-8 shrink-0" fallbackClassName="text-xs" />
                    <span className="min-w-0 flex-1"><span className="block truncate font-medium">{p.label || p.name}{p.role === 'teacher' && ' (Teacher)'}{p.role === 'observer' && ' (Observer)'}</span><span className="block text-xs text-muted-foreground">Joined {time(p.at)}</span></span>
                    {role === 'teacher' && p.role === 'student' && p.uid && <Button variant="ghost" size="sm" onClick={() => socket.emit('hand:revoke', { uid: p.uid })}><MicOff /> Mute</Button>}
                  </li>
                ))}
              </ul>
            </div>
          </TabsContent>
        </Tabs>
      </Card>
    </div>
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
  const live = session.status !== 'ended'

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
  const shown = rows.filter((r) => (!filter || r.status === filter) && (!q || `${r.student.name} ${r.student.email}`.toLowerCase().includes(q.toLowerCase())))

  async function setStatus(sid, status, name) {
    const prev = rows.find((r) => r.student._id === sid)?.status
    try {
      await api.put(`/sessions/${session._id}/attendance/${sid}`, { status }); list.reload()
      toast.success(`${name} marked ${status}`, { action: { label: 'Undo', onClick: async () => { await api.put(`/sessions/${session._id}/attendance/${sid}`, { status: prev }); list.reload() } } })
    } catch (e) { toast.error(errMsg(e)) }
  }
  const tableRows = () => shown.map((r) => [r.student.name, r.student.email, r.status, time(r.join), r.leave ? time(r.leave) : r.connected ? 'connected' : '-', r.minutes, r.method || '-'])
  const columns = ['Student', 'Email', 'Status', 'Join time', 'Leave time', 'Total minutes', 'Method']
  const pdf = () => buildReport({
    title: 'Session attendance', prefix: 'SES', filename: `attendance-${session.title}`, subtitle: `${session.className} · ${session.title}`,
    meta: [['Date', new Date(session.startsAt).toLocaleDateString()], ['Started', session.startedAt ? time(session.startedAt) : '-'], ['Students', rows.length]],
    summary: [['Present', count('present')], ['Late', count('late')], ['Absent', count('absent')]], columns, rows: tableRows(),
    note: '0-10 min after start = present, later = late, no scan = absent.',
  }).save()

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
              <CardTitle className="mr-auto text-base">Attendance · {fmtDate(session.startsAt)}</CardTitle>
              <Button variant="outline" size="sm" disabled={!rows.length} onClick={pdf}><Download /> PDF</Button>
              <Button variant="outline" size="sm" disabled={!rows.length} onClick={() => downloadCsv(`attendance-${session.title}.csv`, [columns, ...tableRows()])}><FileSpreadsheet /> CSV</Button>
            </div>
            <div className="flex flex-wrap items-center gap-2">
              {[['', 'All', rows.length, null], ['present', t('status.present'), count('present'), CircleCheck], ['late', t('status.late'), count('late'), Clock], ['absent', t('status.absent'), count('absent'), CircleX]].map(([k, l, n, I]) => (
                <button key={k || 'all'} onClick={() => setFilter(k)} aria-pressed={filter === k}
                  className={cn('inline-flex h-9 items-center gap-1.5 rounded-full border px-3 text-sm font-semibold transition-colors',
                    filter === k ? (k === 'present' ? 'border-success bg-success-soft text-success-ink' : k === 'late' ? 'border-warning bg-warning-soft text-warning-ink' : k === 'absent' ? 'border-danger bg-danger-soft text-danger-ink' : 'border-primary bg-primary text-primary-foreground') : 'bg-card hover:border-primary/40')}>
                  {I && <I className="size-4" />}{l} <span className="tabular-nums">{n}</span>
                </button>
              ))}
              <div className="relative ml-auto w-full sm:w-56"><Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" /><Input value={q} onChange={(e) => setQ(e.target.value)} placeholder="Search name or email" className="h-9 pl-9" aria-label="Search students" /></div>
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
                        <TableCell><p className="font-semibold">{r.student.name}</p><p className="text-xs text-muted-foreground">{r.method ? `${r.method === 'qr' ? 'QR scan' : 'Marked by teacher'} at ${time(r.at)}` : 'No scan'}</p></TableCell>
                        <TableCell><StatusBadge status={r.status} /></TableCell>
                        <TableCell className="tabular-nums">{time(r.join)}</TableCell>
                        <TableCell className="tabular-nums">{r.leave ? time(r.leave) : r.connected ? <span className="text-success-ink">connected</span> : '-'}</TableCell>
                        <TableCell className="tabular-nums">{r.minutes}</TableCell>
                        <TableCell>
                          <select className="h-9 rounded-md border border-input bg-card px-2 text-sm" value={r.status} onChange={(e) => setStatus(r.student._id, e.target.value, r.student.name)} aria-label={`Correct status for ${r.student.name}`}>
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
    </div>
  )
}

/* ---------------- participation history (teacher / admin) ---------------- */
function ParticipationPanel({ session }) {
  const { data, loading, error, reload } = useApi(`/sessions/${session._id}/participation`)
  const questions = useApi(`/sessions/${session._id}/questions`)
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
        <Button variant="outline" size="sm" disabled={!data?.students.length} onClick={() => participationPdf(session, data.students, fmtDuration).save()}><Download /> PDF</Button>
        <Button variant="outline" size="sm" disabled={!data?.students.length} onClick={() => downloadCsv(`join-leave-${session.title}.csv`, [['Student', 'Email', 'First join', 'Last leave', 'Joins', 'Total minutes'], ...data.students.map((r) => [r.student.name, r.student.email, time(r.firstJoin), r.intervals.at(-1)?.leftAt ? time(r.intervals.at(-1).leftAt) : 'connected', r.joins, Math.round(r.totalMs / 60000)])])}><FileSpreadsheet /> CSV</Button>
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
