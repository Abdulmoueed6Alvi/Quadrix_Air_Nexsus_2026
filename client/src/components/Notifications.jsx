import { useCallback, useEffect, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { Bell, BellRing, CheckCheck } from 'lucide-react'
import { toast } from 'sonner'
import { api, fmtDate } from '@/lib/api'
import { socket } from '@/lib/socket'
import { connectSocket } from '@/lib/webrtc'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'

// Bell with unread count. New notifications arrive live over the socket, show a toast,
// and a desktop notification when the tab is in the background (if the user allowed it).
export default function NotificationBell() {
  const [data, setData] = useState({ unread: 0, list: [] })
  const [perm, setPerm] = useState(() => (typeof Notification === 'undefined' ? 'unsupported' : Notification.permission))
  const navigate = useNavigate()

  const load = useCallback(() => api.get('/notifications').then((r) => setData(r.data)).catch(() => {}), [])

  useEffect(() => {
    load()
    const onNotify = (n) => {
      setData((d) => ({ unread: d.unread + 1, list: [n, ...d.list].slice(0, 30) }))
      if (location.pathname + location.search === n.link) return
      toast(n.title, { description: n.body, action: n.link ? { label: 'Open', onClick: () => navigate(n.link) } : undefined })
      if (document.hidden && typeof Notification !== 'undefined' && Notification.permission === 'granted') {
        const sys = new Notification(n.title, { body: n.body, tag: n._id })
        sys.onclick = () => { window.focus(); if (n.link) navigate(n.link) }
      }
    }
    socket.on('notify', onNotify)
    socket.on('connect', load) // catch up after a reconnect
    connectSocket().catch(() => {})
    return () => { socket.off('notify', onNotify); socket.off('connect', load) }
  }, [load, navigate])

  async function markAll() {
    await api.post('/notifications/read', {}).catch(() => {})
    setData((d) => ({ unread: 0, list: d.list.map((n) => ({ ...n, read: true })) }))
  }
  async function open(n) {
    if (!n.read) {
      api.post('/notifications/read', { ids: [n._id] }).catch(() => {})
      setData((d) => ({ unread: Math.max(0, d.unread - 1), list: d.list.map((x) => (x._id === n._id ? { ...x, read: true } : x)) }))
    }
    if (n.link) navigate(n.link)
  }
  async function enableDesktop() {
    setPerm(await Notification.requestPermission())
  }

  return (
    <DropdownMenu>
      <DropdownMenuTrigger asChild>
        <Button variant="outline" size="icon" className="relative" aria-label={`Notifications, ${data.unread} unread`}>
          {data.unread ? <BellRing /> : <Bell />}
          {data.unread > 0 && <span className="absolute -right-1.5 -top-1.5 min-w-5 rounded-full bg-destructive px-1 text-center text-[11px] font-semibold leading-5 text-white">{data.unread > 99 ? '99+' : data.unread}</span>}
        </Button>
      </DropdownMenuTrigger>
      <DropdownMenuContent align="end" className="w-80 p-0">
        <div className="flex items-center justify-between border-b px-3 py-2">
          <p className="text-sm font-semibold">Notifications</p>
          {data.unread > 0 && <Button variant="ghost" size="sm" onClick={markAll}><CheckCheck /> Mark all read</Button>}
        </div>
        {perm === 'default' && (
          <button onClick={enableDesktop} className="w-full border-b bg-muted/50 px-3 py-2 text-left text-xs text-primary hover:underline">Turn on desktop notifications</button>
        )}
        <div className="max-h-96 overflow-y-auto">
          {data.list.length === 0 ? <p className="p-6 text-center text-sm text-muted-foreground">You are all caught up.</p> : data.list.map((n) => (
            <button key={n._id} onClick={() => open(n)} className={`block w-full border-b px-3 py-2 text-left text-sm last:border-0 hover:bg-muted ${n.read ? 'text-muted-foreground' : ''}`}>
              <span className="flex items-start gap-2">
                {!n.read && <span className="mt-1.5 size-2 shrink-0 rounded-full bg-primary" aria-label="unread" />}
                <span className="min-w-0">
                  <span className="block font-medium">{n.title}</span>
                  {n.body && <span className="block truncate text-xs">{n.body}</span>}
                  <span className="block text-[11px] text-muted-foreground">{fmtDate(n.createdAt)}</span>
                </span>
              </span>
            </button>
          ))}
        </div>
      </DropdownMenuContent>
    </DropdownMenu>
  )
}
