import { useEffect, useState } from 'react'
import { NavLink, Outlet, useLocation } from 'react-router-dom'
import { BookOpen, ClipboardList, Flag, GraduationCap, LayoutDashboard, LogOut, Menu, Moon, ScrollText, Sun, Users, Globe, MessagesSquare } from 'lucide-react'
import { Button } from '@/components/ui/button'
import { Sheet, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { useAuth } from '@/lib/auth'
import NotificationBell from '@/components/Notifications'

const nav = {
  admin: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/admin/users', label: 'Users', icon: Users },
    { to: '/admin/domains', label: 'Email domains', icon: Globe },
    { to: '/classes', label: 'Classes', icon: BookOpen },
    { to: '/groups', label: 'Groups', icon: MessagesSquare },
    { to: '/admin/reports', label: 'Reports', icon: Flag },
    { to: '/admin/audit', label: 'Audit trail', icon: ScrollText },
  ],
  faculty: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/classes', label: 'My classes', icon: BookOpen },
    { to: '/groups', label: 'Groups', icon: MessagesSquare },
    { to: '/my-reports', label: 'My reports', icon: Flag },
  ],
  student: [
    { to: '/', label: 'Dashboard', icon: LayoutDashboard, end: true },
    { to: '/classes', label: 'My classes', icon: BookOpen },
    { to: '/groups', label: 'Class groups', icon: MessagesSquare },
    { to: '/attend', label: 'Mark attendance', icon: ClipboardList },
  ],
}

function NavItems({ role, onClick }) {
  return (
    <nav className="flex flex-col gap-1">
      {nav[role].map(({ to, label, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} onClick={onClick}
          className={({ isActive }) => `flex items-center gap-3 rounded-lg px-3 py-2 text-sm transition-colors ${isActive ? 'bg-primary text-primary-foreground' : 'hover:bg-muted'}`}>
          <Icon className="size-4" /> {label}
        </NavLink>
      ))}
    </nav>
  )
}

function useDesktop() {
  const q = '(min-width: 1024px)'
  const [m, setM] = useState(() => window.matchMedia(q).matches)
  useEffect(() => {
    const mq = window.matchMedia(q)
    const on = () => setM(mq.matches)
    mq.addEventListener('change', on)
    return () => mq.removeEventListener('change', on)
  }, [])
  return m
}

function useDark() {
  const [dark, setDark] = useState(() => localStorage.getItem('theme') === 'dark')
  useEffect(() => {
    document.documentElement.classList.toggle('dark', dark)
    localStorage.setItem('theme', dark ? 'dark' : 'light')
  }, [dark])
  return [dark, setDark]
}

export default function Layout() {
  const { user, logout } = useAuth()
  const [open, setOpen] = useState(false)
  const [dark, setDark] = useDark()
  const desktop = useDesktop()
  const loc = useLocation()
  const fullBleed = loc.pathname.startsWith('/session/')

  const brand = (
    <div className="flex items-center gap-2 px-2 py-1">
      <GraduationCap className="size-7 text-primary" />
      <div className="leading-tight">
        <p className="font-semibold">Unified Virtual Campus</p>
        <p className="text-xs capitalize text-muted-foreground">{user.role} portal</p>
      </div>
    </div>
  )
  const footer = (
    <div className="mt-auto space-y-2 border-t pt-4">
      <div className="px-2 text-sm">
        <p className="truncate font-medium">{user.name}</p>
        <p className="truncate text-xs text-muted-foreground">{user.email}</p>
      </div>
      <div className="flex gap-2">
        {desktop && <NotificationBell />}
        <Button variant="outline" size="icon" aria-label="Toggle dark mode" onClick={() => setDark(!dark)}>{dark ? <Sun /> : <Moon />}</Button>
        <Button variant="outline" className="flex-1" onClick={logout}><LogOut /> Sign out</Button>
      </div>
    </div>
  )

  return (
    <div className="min-h-screen bg-background">
      <aside className="fixed inset-y-0 left-0 hidden w-64 flex-col gap-6 border-r bg-card p-4 lg:flex">
        {brand}
        <NavItems role={user.role} />
        {footer}
      </aside>
      <header className="sticky top-0 z-20 flex items-center justify-between border-b bg-card/90 px-4 py-2 backdrop-blur lg:hidden">
        {brand}
        <div className="flex items-center gap-1">
        {!desktop && <NotificationBell />}
        <Sheet open={open} onOpenChange={setOpen}>
          <SheetTrigger asChild><Button variant="ghost" size="icon" aria-label="Open menu"><Menu /></Button></SheetTrigger>
          <SheetContent side="left" className="flex w-72 flex-col gap-6 p-4">
            <SheetTitle className="sr-only">Menu</SheetTitle>
            {brand}
            <NavItems role={user.role} onClick={() => setOpen(false)} />
            {footer}
          </SheetContent>
        </Sheet>
        </div>
      </header>
      <main className={`lg:pl-64 ${fullBleed ? '' : 'p-4 md:p-8'}`}>
        <div className={fullBleed ? '' : 'mx-auto max-w-6xl'}><Outlet /></div>
      </main>
    </div>
  )
}
