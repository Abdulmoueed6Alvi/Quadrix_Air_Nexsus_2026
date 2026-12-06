import { useCallback, useEffect, useRef, useState } from 'react'
import { Link, useParams } from 'react-router-dom'
import { QRCodeSVG } from 'qrcode.react'
import { ArrowLeft, Check, Download, EyeOff, Flag, Hand, Loader2, Mic, MicOff, MonitorUp, PhoneOff, Play, QrCode, Send, Square, Users, Video, VideoOff } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg, fmtDate, fmtDuration } from '@/lib/api'
import { participationPdf } from '@/lib/pdf'
import { useApi } from '@/lib/hooks'
import { socket } from '@/lib/socket'
import { Classroom, getMedia } from '@/lib/webrtc'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Input } from '@/components/ui/input'
import { Badge } from '@/components/ui/badge'
import { Tabs, TabsContent, TabsList, TabsTrigger } from '@/components/ui/tabs'
import { Table, TableBody, TableCell, TableHead, TableHeader, TableRow } from '@/components/ui/table'
import { Empty, ErrorBox, Loading, StatusBadge } from '@/components/common'
import ReportDialog from '@/components/ReportDialog'

function VideoTile({ stream, name, role, muted, mirrored }) {
  const ref = useRef(null)
  useEffect(() => { if (ref.current && ref.current.srcObject !== stream) ref.current.srcObject = stream || null }, [stream])
  const hasVideo = stream?.getVideoTracks().some((t) => t.enabled && t.readyState === 'live')
  return (
    <div className="relative aspect-video overflow-hidden rounded-xl bg-slate-900">
      <video ref={ref} autoPlay playsInline muted={muted} className={`h-full w-full object-cover ${mirrored ? '-scale-x-100' : ''} ${hasVideo ? '' : 'opacity-0'}`} />
      {!hasVideo && <div className="absolute inset-0 flex items-center justify-center text-4xl font-semibold text-white/80">{(name || '?').slice(0, 1).toUpperCase()}</div>}
      <div className="absolute bottom-2 left-2 rounded-md bg-black/60 px-2 py-0.5 text-xs text-white">{name}{role === 'teacher' && ' · Teacher'}</div>
    </div>
  )
}

/* ---------------- live class ---------------- */
function LiveClass({ session, onStatus }) {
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
  const room = useRef(null)
  const chatEnd = useRef(null)

  useEffect(() => { chatEnd.current?.scrollIntoView({ behavior: 'smooth' }) }, [messages])

  const setTrack = (kind, on) => local?.getTracks().filter((t) => t.kind === kind).forEach((t) => { t.enabled = on })

  async function join() {
    setJoining(true)
    try {
      const stream = await getMedia()
      if (!stream) toast.info('No camera or microphone found. You can still watch and chat.')
      // students start muted with camera off; teacher starts with both on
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
      setJoined(true)
    } catch (e) {
      toast.error(errMsg(e))
      room.current?.leave()
      room.current = null
    } finally {
      setJoining(false)
    }
  }

  const leave = useCallback(() => {
    screen?.stop()
    room.current?.leave()
    room.current = null
    setJoined(false)
    setPeers([])
    setLocal(null)
    setHandUp(false)
  }, [screen])

  // realtime events while in the room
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
    const r = await socket.emitWithAck('q:ask', { text: qText })
    if (!r.ok) toast.error(r.error); else { setQText(''); toast.success('Question sent to the teacher') }
  }
  async function toggleHand() {
    const r = await socket.emitWithAck(handUp ? 'hand:lower' : 'hand:raise')
    if (r.ok) setHandUp(!handUp)
  }
  async function hideMessage(id) {
    try { await api.delete('/messages/' + id); setMessages((l) => l.filter((m) => m._id !== id)); toast.success('Message hidden. Any report keeps its copy.') } catch (e) { toast.error(errMsg(e)) }
  }
  async function toggleScreen() {
    if (screen) return screen.stop()
    try { const s = await room.current.shareScreen(() => setScreen(null)); setScreen(s) } catch { /* cancelled */ }
  }

  if (!joined) {
    return (
      <Card className="mx-auto mt-6 max-w-lg text-center">
        <CardContent className="space-y-4 p-8">
          <Video className="mx-auto size-12 text-primary" />
          <div>
            <p className="text-lg font-semibold">{session.status === 'live' ? 'The class is live' : role === 'teacher' ? 'Ready to start the class?' : 'The class has not started yet'}</p>
            <p className="text-sm text-muted-foreground">
              {role === 'teacher' ? 'Joining starts the session for your students.' : role === 'observer' ? 'You will join as an observer.' : 'You join with microphone muted and camera off. Raise your hand to speak.'}
            </p>
          </div>
          <Button size="lg" onClick={join} disabled={joining || (role === 'student' && session.status !== 'live')}>
            {joining ? <Loader2 className="animate-spin" /> : <Play />} {role === 'teacher' && session.status !== 'live' ? 'Start & join class' : 'Join class'}
          </Button>
          {role === 'student' && session.status !== 'live' && <p className="text-xs text-muted-foreground">This page updates when the teacher starts the class.</p>}
        </CardContent>
      </Card>
    )
  }

  const teacher = peers.find((p) => p.role === 'teacher')
  const others = role === 'teacher' ? peers.filter((p) => p.role !== 'teacher') : teacher ? [teacher] : []
  const people = [{ name: 'You', role: room.current?.self?.role }, ...peers]

  return (
    <div className="grid gap-4 xl:grid-cols-[1fr_360px]">
      <div className="space-y-3">
        <div className={`grid gap-3 ${others.length > 1 ? 'sm:grid-cols-2 lg:grid-cols-3' : ''}`}>
          {others.length === 0 && (
            <div className="flex aspect-video items-center justify-center rounded-xl bg-slate-900 text-white/70">
              {role === 'teacher' ? 'Waiting for students to join…' : 'Waiting for the teacher…'}
            </div>
          )}
          {others.map((p) => <VideoTile key={p.id} stream={p.stream} name={p.name} role={p.role} />)}
        </div>
        <div className="flex flex-wrap items-center gap-3">
          <div className="w-48"><VideoTile stream={screen?.stream || local} name="You" muted mirrored={!screen} /></div>
          <div className="flex flex-wrap gap-2">
            <Button variant={mic ? 'default' : 'outline'} size="icon" aria-label="Microphone" disabled={!local?.getAudioTracks().length || (!canSpeak && !mic)}
              onClick={() => { setTrack('audio', !mic); setMic(!mic) }}>{mic ? <Mic /> : <MicOff />}</Button>
            <Button variant={cam ? 'default' : 'outline'} size="icon" aria-label="Camera" disabled={!local?.getVideoTracks().length}
              onClick={() => { setTrack('video', !cam); setCam(!cam) }}>{cam ? <Video /> : <VideoOff />}</Button>
            {role === 'teacher' && <Button variant={screen ? 'default' : 'outline'} onClick={toggleScreen}><MonitorUp /> {screen ? 'Stop sharing' : 'Share screen'}</Button>}
            {role === 'student' && <Button variant={handUp ? 'default' : 'outline'} onClick={toggleHand}><Hand /> {handUp ? 'Lower hand' : 'Raise hand'}</Button>}
            <Button variant="destructive" onClick={leave}><PhoneOff /> Leave</Button>
          </div>
          {role === 'student' && !canSpeak && <p className="text-xs text-muted-foreground">Microphone unlocks when the teacher accepts your raised hand.</p>}
        </div>
      </div>

      <Card className="flex h-[70vh] flex-col">
        <Tabs defaultValue="chat" className="flex min-h-0 flex-1 flex-col p-3">
          <TabsList className="w-full">
            <TabsTrigger value="chat">Chat</TabsTrigger>
            <TabsTrigger value="questions">Questions{role !== 'student' && questions.filter((q) => !q.answered).length ? ` (${questions.filter((q) => !q.answered).length})` : ''}</TabsTrigger>
            <TabsTrigger value="people">People{role === 'teacher' && hands.length ? ` ✋${hands.length}` : ''}</TabsTrigger>
          </TabsList>

          <TabsContent value="chat" className="flex min-h-0 flex-1 flex-col">
            <div className="flex-1 space-y-2 overflow-y-auto py-2" aria-live="polite">
              {messages.length === 0 && <p className="text-center text-sm text-muted-foreground">No messages yet.</p>}
              {messages.map((m) => (
                <div key={m._id} className="group rounded-lg bg-muted/60 px-3 py-2 text-sm">
                  <div className="flex items-center justify-between gap-2">
                    <span className="font-medium">{m.name}{m.role === 'teacher' && <Badge variant="secondary" className="ml-1">Teacher</Badge>}</span>
                    {role === 'teacher' && m.role !== 'teacher' && (
                      <span className="flex opacity-60 group-hover:opacity-100">
                        <ReportDialog classId={session.class} sessionId={session._id} student={{ id: m.senderId, name: m.name }} message={m}
                          trigger={<Button variant="ghost" size="icon" className="size-7" aria-label="Report message"><Flag className="size-3.5" /></Button>} />
                        <Button variant="ghost" size="icon" className="size-7" aria-label="Hide message" onClick={() => hideMessage(m._id)}><EyeOff className="size-3.5" /></Button>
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
                <Button type="submit" size="icon" aria-label="Send"><Send /></Button>
              </form>
            )}
          </TabsContent>

          <TabsContent value="questions" className="flex min-h-0 flex-1 flex-col">
            {role === 'student' ? (
              <form onSubmit={ask} className="space-y-2 py-2">
                <p className="text-sm text-muted-foreground">Your question goes privately to the teacher.</p>
                <Input value={qText} onChange={(e) => setQText(e.target.value)} placeholder="Type your question" maxLength={500} required aria-label="Question" />
                <Button type="submit" className="w-full">Ask the teacher</Button>
              </form>
            ) : (
              <div className="flex-1 space-y-2 overflow-y-auto py-2">
                {questions.length === 0 && <p className="text-center text-sm text-muted-foreground">No questions yet.</p>}
                {questions.map((q) => (
                  <div key={q._id} className={`rounded-lg border p-3 text-sm ${q.answered ? 'opacity-60' : ''}`}>
                    <p className="font-medium">{q.studentName}</p>
                    <p>{q.text}</p>
                    {role === 'teacher' && !q.answered && <Button size="sm" variant="outline" className="mt-2" onClick={() => socket.emit('q:answer', { id: q._id })}><Check /> Mark answered</Button>}
                    {q.answered && <p className="mt-1 text-xs text-emerald-600">Answered</p>}
                  </div>
                ))}
              </div>
            )}
          </TabsContent>

          <TabsContent value="people" className="flex-1 space-y-4 overflow-y-auto py-2">
            {role === 'teacher' && (
              <div>
                <p className="mb-2 text-sm font-semibold">Raised hands</p>
                {hands.length === 0 ? <p className="text-sm text-muted-foreground">No raised hands.</p> : hands.map((h) => (
                  <div key={h.uid} className="mb-2 flex items-center justify-between rounded-lg border p-2 text-sm">
                    <span>✋ {h.name}</span>
                    <Button size="sm" onClick={() => socket.emit('hand:ack', { uid: h.uid })}>Allow to speak</Button>
                  </div>
                ))}
              </div>
            )}
            <div>
              <p className="mb-2 text-sm font-semibold">In class ({people.length})</p>
              {people.map((p, i) => (
                <div key={p.id || i} className="flex items-center justify-between py-1 text-sm">
                  <span>{p.name}{p.role === 'teacher' && ' (Teacher)'}{p.role === 'observer' && ' (Observer)'}</span>
                  {role === 'teacher' && p.role === 'student' && p.uid && <Button variant="ghost" size="sm" onClick={() => socket.emit('hand:revoke', { uid: p.uid })}>Mute</Button>}
                </div>
              ))}
            </div>
          </TabsContent>
        </Tabs>
      </Card>
    </div>
  )
}

/* ---------------- QR attendance (teacher) ---------------- */
function AttendancePanel({ session }) {
  const win = useApi(`/sessions/${session._id}/attendance/window`)
  const list = useApi(`/sessions/${session._id}/attendance`)
  const [minutes, setMinutes] = useState(5)
  const [now, setNow] = useState(Date.now())
  useEffect(() => {
    const t = setInterval(() => { setNow(Date.now()); if (win.data) list.reload() }, 5000)
    return () => clearInterval(t)
  }, [win.data]) // eslint-disable-line react-hooks/exhaustive-deps
  async function start() {
    try { const { data } = await api.post(`/sessions/${session._id}/attendance/start`, { minutes: Number(minutes) }); win.setData(data); toast.success('Attendance is open') } catch (e) { toast.error(errMsg(e)) }
  }
  async function setStatus(sid, status) {
    try { await api.put(`/sessions/${session._id}/attendance/${sid}`, { status }); list.reload() } catch (e) { toast.error(errMsg(e)) }
  }
  const active = win.data && new Date(win.data.expiresAt).getTime() > now
  const left = active ? Math.max(0, Math.round((new Date(win.data.expiresAt).getTime() - now) / 1000)) : 0
  const url = active ? `${window.location.origin}/attend/${win.data.token}` : ''
  const present = list.data?.filter((x) => x.status !== 'absent').length || 0
  return (
    <div className="grid gap-4 lg:grid-cols-[340px_1fr]">
      <Card>
        <CardHeader><CardTitle className="flex items-center gap-2 text-base"><QrCode className="size-4" /> QR attendance</CardTitle></CardHeader>
        <CardContent className="space-y-4">
          {active ? (
            <div className="space-y-3 text-center">
              <div className="inline-block rounded-xl bg-white p-4"><QRCodeSVG value={url} size={220} /></div>
              <p className="font-mono text-sm">Code: <span className="select-all font-semibold">{win.data.token}</span></p>
              <p className="text-sm text-muted-foreground">Closes in {Math.floor(left / 60)}:{String(left % 60).padStart(2, '0')}</p>
            </div>
          ) : (
            <div className="space-y-3">
              <p className="text-sm text-muted-foreground">Open a time-limited window. Students scan the QR with their phone. Duplicates are blocked.</p>
              <div className="flex gap-2">
                <Input type="number" min={1} max={60} value={minutes} onChange={(e) => setMinutes(e.target.value)} className="w-24" aria-label="Minutes" />
                <Button onClick={start} className="flex-1"><QrCode /> Open for {minutes} min</Button>
              </div>
            </div>
          )}
        </CardContent>
      </Card>
      <Card>
        <CardHeader><CardTitle className="text-base">Attendance list · {present}/{list.data?.length || 0} present</CardTitle></CardHeader>
        <CardContent className="p-0">
          {list.loading ? <div className="p-4"><Loading /></div> : !list.data?.length ? <p className="p-4 text-sm text-muted-foreground">No enrolled students.</p> : (
            <Table>
              <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>Status</TableHead><TableHead>How</TableHead><TableHead>Correct</TableHead></TableRow></TableHeader>
              <TableBody>
                {list.data.map((r) => (
                  <TableRow key={r.student._id}>
                    <TableCell><p className="font-medium">{r.student.name}</p><p className="text-xs text-muted-foreground">{r.student.email}</p></TableCell>
                    <TableCell><StatusBadge status={r.status} /></TableCell>
                    <TableCell className="text-xs text-muted-foreground">{r.method ? `${r.method} · ${new Date(r.at).toLocaleTimeString()}` : '-'}</TableCell>
                    <TableCell>
                      <select className="rounded-md border bg-background px-2 py-1 text-sm" value={r.status} onChange={(e) => setStatus(r.student._id, e.target.value)} aria-label={`Status for ${r.student.name}`}>
                        <option value="present">present</option><option value="late">late</option><option value="absent">absent</option>
                      </select>
                    </TableCell>
                  </TableRow>
                ))}
              </TableBody>
            </Table>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

/* ---------------- participation history (teacher / admin) ---------------- */
function ParticipationPanel({ session }) {
  const { data, loading, reload } = useApi(`/sessions/${session._id}/participation`)
  const questions = useApi(`/sessions/${session._id}/questions`)
  useEffect(() => {
    if (session.status !== 'live') return
    const t = setInterval(reload, 10000)
    return () => clearInterval(t)
  }, [session.status, reload])
  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-2">
        <p className="text-sm text-muted-foreground">Session participation (connection history). It does not prove attention or physical presence.</p>
        <Button variant="outline" disabled={!data?.students.length} onClick={() => participationPdf(session, data.students, fmtDuration)}><Download /> Export PDF</Button>
      </div>
      {loading ? <Loading /> : !data?.students.length ? <Empty icon={Users} title="No student has joined yet" /> : (
        <Card><CardContent className="p-0">
          <Table>
            <TableHeader><TableRow><TableHead>Student</TableHead><TableHead>First join</TableHead><TableHead>Joins</TableHead><TableHead>Connected</TableHead><TableHead>Join / leave times</TableHead></TableRow></TableHeader>
            <TableBody>
              {data.students.map((r) => (
                <TableRow key={r.student._id}>
                  <TableCell><p className="font-medium">{r.student.name}</p>{r.connected && <Badge className="mt-1 bg-emerald-600 text-white">connected now</Badge>}</TableCell>
                  <TableCell>{new Date(r.firstJoin).toLocaleTimeString()}</TableCell>
                  <TableCell>{r.joins}{r.joins > 1 && <span className="text-xs text-muted-foreground"> (rejoined {r.joins - 1}x)</span>}</TableCell>
                  <TableCell>{fmtDuration(r.totalMs)}</TableCell>
                  <TableCell className="text-xs">
                    {r.intervals.map((i, k) => <div key={k}>{new Date(i.joinedAt).toLocaleTimeString()} → {i.leftAt ? new Date(i.leftAt).toLocaleTimeString() : 'now'} ({fmtDuration(i.ms)})</div>)}
                  </TableCell>
                </TableRow>
              ))}
            </TableBody>
          </Table>
        </CardContent></Card>
      )}
      <Card>
        <CardHeader><CardTitle className="text-base">Questions asked ({questions.data?.length || 0})</CardTitle></CardHeader>
        <CardContent className="space-y-2">
          {!questions.data?.length ? <p className="text-sm text-muted-foreground">No questions.</p> : questions.data.map((q) => (
            <div key={q._id} className="flex items-start justify-between gap-2 border-b pb-2 text-sm last:border-0">
              <p><span className="font-medium">{q.studentName}:</span> {q.text}</p>
              <span className="shrink-0 text-xs text-muted-foreground">{q.answered ? 'answered' : 'open'} · {new Date(q.createdAt).toLocaleTimeString()}</span>
            </div>
          ))}
        </CardContent>
      </Card>
    </div>
  )
}

export default function SessionRoom() {
  const { id } = useParams()
  const { data: session, setData, loading, error, reload } = useApi(`/sessions/${id}`)
  const setStatus = useCallback((status) => setData((s) => (s ? { ...s, status } : s)), [setData])

  // students waiting on the page get the "started" update without refreshing
  useEffect(() => {
    if (!session || session.status !== 'upcoming' || session.role !== 'student') return
    const t = setInterval(reload, 8000)
    return () => clearInterval(t)
  }, [session, reload])

  async function control(action) {
    try { const { data } = await api.post(`/sessions/${id}/${action}`); setStatus(data.status); toast.success(action === 'end' ? 'Session ended' : 'Session is live') } catch (e) { toast.error(errMsg(e)) }
  }

  if (loading && !session) return <div className="p-6"><Loading /></div>
  if (error) return <div className="p-6"><ErrorBox error={error} onRetry={reload} /></div>
  const staff = session.role === 'teacher' || session.role === 'observer'

  return (
    <div className="space-y-4 p-4 md:p-6">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div className="flex items-center gap-3">
          <Button asChild variant="ghost" size="icon" aria-label="Back to class"><Link to={`/classes/${session.class}`}><ArrowLeft /></Link></Button>
          <div>
            <h1 className="text-xl font-semibold">{session.title}</h1>
            <p className="text-sm text-muted-foreground">{session.className} · {fmtDate(session.startsAt)}</p>
          </div>
          <StatusBadge status={session.status} />
        </div>
        {session.role === 'teacher' && session.status !== 'ended' && (
          <div className="flex gap-2">
            {session.status === 'upcoming' && <Button variant="outline" onClick={() => control('start')}><Play /> Mark live</Button>}
            <Button variant="destructive" onClick={() => { if (window.confirm('End this session for everyone?')) control('end') }}><Square /> End session</Button>
          </div>
        )}
      </div>

      {session.status === 'ended' && !staff ? (
        <Empty icon={Video} title="This session has ended" text="Check the class resources for any shared material." />
      ) : staff ? (
        <Tabs defaultValue={session.status === 'ended' ? 'participation' : 'live'}>
          <TabsList className="mb-2 flex-wrap">
            {session.status !== 'ended' && <TabsTrigger value="live">Live class</TabsTrigger>}
            {session.role === 'teacher' && <TabsTrigger value="attendance">QR attendance</TabsTrigger>}
            <TabsTrigger value="participation">Participation log</TabsTrigger>
          </TabsList>
          {session.status !== 'ended' && <TabsContent value="live" forceMount className="data-[state=inactive]:hidden"><LiveClass session={session} onStatus={setStatus} /></TabsContent>}
          {session.role === 'teacher' && <TabsContent value="attendance"><AttendancePanel session={session} /></TabsContent>}
          <TabsContent value="participation"><ParticipationPanel session={session} /></TabsContent>
        </Tabs>
      ) : (
        <LiveClass session={session} onStatus={setStatus} />
      )}
    </div>
  )
}
