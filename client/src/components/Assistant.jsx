import { useEffect, useRef, useState } from 'react'
import { useLocation, useNavigate } from 'react-router-dom'
import { Bot, Send, X } from 'lucide-react'
import { cn } from 'cn'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Input } from '@/components/ui/input'

// Frontend-only help widget: scripted answers matched by keywords. It never calls an AI service.
const ANSWERS = [
  { k: ['attendance', 'qr', 'scan', 'present', 'mark', 'hazri', 'haziri'], a: 'Open "Mark attendance" and scan the QR code your teacher shows (or paste the code). Scanning within 10 minutes of the start counts as Present, later counts as Late.', link: ['/attend', 'Mark attendance'], roles: ['student'] },
  { k: ['attendance', 'qr', 'start', 'late', 'rule'], a: 'Open a session and choose "Start QR attendance". The code refreshes every 60 seconds so screenshots cannot be shared. 0-10 minutes = Present, after 10 minutes = Late, no scan = Absent.', link: ['/classes', 'Go to classes'], roles: ['faculty', 'admin'] },
  { k: ['join', 'live', 'class', 'video', 'camera', 'mic'], a: 'When a class is live, its card shows a red "Live" pill. Press "Join class", then allow your camera and microphone. You can raise your hand or send a private question to the teacher.', link: ['/', 'See today\'s classes'] },
  { k: ['report', 'pdf', 'csv', 'export', 'download'], a: 'The Reports hub has daily, individual, low attendance, monthly and annual reports. Each one can be previewed and downloaded as PDF or CSV.', link: ['/reports', 'Open Reports hub'], roles: ['faculty', 'admin'] },
  { k: ['notes', 'pdf', 'resource', 'slides', 'material', 'download'], a: 'Open a class and choose the Resources tab. Click a file to read it inside the portal, or use the download button to save it.', link: ['/classes', 'Open my classes'] },
  { k: ['group', 'chat', 'message', 'file'], a: 'Groups are private spaces for a class. You can send messages and files there; messages are stored encrypted.', link: ['/groups', 'Open groups'] },
  { k: ['code', 'enroll', 'enrol'], a: 'Ask your teacher for the 6-character class code, then open "My classes" and choose "Join with code".', link: ['/classes', 'Join a class'], roles: ['student'] },
  { k: ['dark', 'theme', 'urdu', 'language', 'font', 'size', 'contrast'], a: 'Use the moon icon for dark mode, the language button for Urdu, and the accessibility icon for text size, high contrast and reduced motion.' },
]
const SUGGESTIONS = { student: ['How do I mark attendance?', 'How do I join a live class?', 'Where are my notes?'], faculty: ['How does the late rule work?', 'How do I export a report?', 'How do I share notes?'], admin: ['How do I export a report?', 'How does the late rule work?', 'How do groups work?'] }

export default function Assistant() {
  const { user } = useAuth()
  const { t } = usePrefs()
  const navigate = useNavigate()
  const [open, setOpen] = useState(false)
  const [text, setText] = useState('')
  const [log, setLog] = useState([{ from: 'bot', text: `Hi ${user.name?.split(' ')[0] || ''}, I can answer common questions about the campus. Pick one below or type your own.` }])
  const end = useRef(null)
  const { pathname } = useLocation()
  useEffect(() => { end.current?.scrollIntoView({ block: 'end' }) }, [log, open])

  function ask(q) {
    const words = q.toLowerCase()
    const pool = ANSWERS.filter((x) => !x.roles || x.roles.includes(user.role))
    const best = pool.map((x) => ({ x, score: x.k.filter((k) => words.includes(k)).length })).sort((a, b) => b.score - a.score)[0]
    const reply = best?.score ? best.x : { a: 'I am not sure about that one. Try asking about attendance, live classes, notes, groups or reports.' }
    setLog((l) => [...l, { from: 'me', text: q }, { from: 'bot', text: reply.a, link: reply.link }])
    setText('')
  }

  if (pathname.startsWith('/session/')) return null // keep the live room clear
  return (
    <div className="no-print fixed bottom-20 right-4 z-40 lg:bottom-6 lg:right-6">
      {open && (
        <div className="glass rise-in mb-3 flex h-[440px] w-[min(92vw,360px)] flex-col overflow-hidden rounded-xl border shadow-2xl" role="dialog" aria-label={t('assistant.title')}>
          <div className="flex items-center justify-between border-b bg-card/80 px-4 py-3">
            <div><p className="flex items-center gap-2 font-semibold"><Bot className="size-4 text-primary" /> {t('assistant.title')} <span className="rounded-full bg-warning-soft px-1.5 text-[10px] font-bold uppercase text-warning-ink">{t('new')}</span></p><p className="text-xs text-muted-foreground">{t('assistant.offline')}</p></div>
            <Button variant="ghost" size="icon-sm" aria-label="Close help assistant" onClick={() => setOpen(false)}><X /></Button>
          </div>
          <div className="scrollbar-slim flex-1 space-y-3 overflow-y-auto p-4 text-sm">
            {log.map((m, i) => (
              <div key={i} className={cn('flex', m.from === 'me' && 'justify-end')}>
                <div className={cn('max-w-[85%] rounded-xl px-3 py-2', m.from === 'me' ? 'bg-primary text-primary-foreground' : 'border bg-card')}>
                  <p>{m.text}</p>
                  {m.link && <button className="mt-1 text-xs font-semibold text-primary underline-offset-4 hover:underline" onClick={() => { navigate(m.link[0]); setOpen(false) }}>{m.link[1]}</button>}
                </div>
              </div>
            ))}
            {log.length < 3 && (
              <div className="flex flex-wrap gap-2 pt-1">
                {SUGGESTIONS[user.role].map((s) => <button key={s} onClick={() => ask(s)} className="rounded-full border bg-card px-3 py-1.5 text-xs font-medium hover:border-primary/50 hover:text-primary">{s}</button>)}
              </div>
            )}
            <div ref={end} />
          </div>
          <form onSubmit={(e) => { e.preventDefault(); if (text.trim()) ask(text.trim()) }} className="flex gap-2 border-t bg-card/80 p-3">
            <Input value={text} onChange={(e) => setText(e.target.value)} placeholder="Ask about attendance, notes..." aria-label="Your question" />
            <Button type="submit" size="icon" aria-label="Send question"><Send /></Button>
          </form>
        </div>
      )}
      <Button size="icon-lg" className="ml-auto flex size-14 rounded-full shadow-lg" aria-label={open ? 'Close help assistant' : 'Open help assistant'} aria-expanded={open} onClick={() => setOpen(!open)}>
        {open ? <X className="size-6" /> : <Bot className="size-6" />}
      </Button>
    </div>
  )
}
