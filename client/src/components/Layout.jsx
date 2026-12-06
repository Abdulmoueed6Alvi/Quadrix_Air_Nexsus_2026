import { useEffect, useRef, useState } from 'react'
import { NavLink, Outlet, useLocation, useNavigate } from 'react-router-dom'
import {
  BookOpen, ClipboardList, FileBarChart, Flag, Globe, LayoutDashboard, Languages, LogOut, Menu, MessagesSquare,
  GraduationCap, Moon, Presentation, ScrollText, Search, Settings, ShieldCheck, Sun, UserRound, Users, X,
} from 'lucide-react'
import { cn } from 'cn'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { DropdownMenu, DropdownMenuContent, DropdownMenuItem, DropdownMenuLabel, DropdownMenuSeparator, DropdownMenuTrigger } from '@/components/ui/dropdown-menu'
import { Sheet, SheetClose, SheetContent, SheetTitle, SheetTrigger } from '@/components/ui/sheet'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'
import NotificationBell from '@/components/Notifications'
import CommandPalette from '@/components/CommandPalette'
import A11yPanel from '@/components/A11yPanel'
import UniversitySettings from '@/components/UniversitySettings'
import ProfileDialog from '@/components/ProfileDialog'
import Assistant from '@/components/Assistant'
import { Logo, UserAvatar } from '@/components/common'

export const NAV = {
  admin: [
    { to: '/', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
    { to: '/classes', key: 'nav.classes', icon: BookOpen },
    { to: '/groups', key: 'nav.groups', icon: MessagesSquare },
    { to: '/reports', key: 'nav.reportsHub', icon: FileBarChart, isNew: true },
    { to: '/admin/users', key: 'nav.users', icon: Users, section: 'Administration' },
    { to: '/admin/domains', key: 'nav.domains', icon: Globe },
    { to: '/admin/reports', key: 'nav.moderation', icon: Flag },
    { to: '/admin/audit', key: 'nav.audit', icon: ScrollText },
  ],
  faculty: [
    { to: '/', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
    { to: '/classes', key: 'nav.myClasses', icon: BookOpen },
    { to: '/groups', key: 'nav.groups', icon: MessagesSquare },
    { to: '/reports', key: 'nav.reportsHub', icon: FileBarChart, isNew: true },
    { to: '/my-reports', key: 'nav.myReports', icon: Flag },
  ],
  student: [
    { to: '/', key: 'nav.dashboard', icon: LayoutDashboard, end: true },
    { to: '/classes', key: 'nav.myClasses', icon: BookOpen },
    { to: '/groups', key: 'nav.classGroups', icon: MessagesSquare },
    { to: '/attend', key: 'nav.attend', icon: ClipboardList },
  ],
}

// page context shown in the header
const TITLES = [
  [/^\/$/, 'nav.dashboard'], [/^\/classes/, 'nav.classes'], [/^\/groups/, 'nav.groups'], [/^\/reports/, 'nav.reportsHub'],
  [/^\/attend/, 'nav.attend'], [/^\/admin\/users/, 'nav.users'], [/^\/admin\/domains/, 'nav.domains'], [/^\/admin\/reports/, 'nav.moderation'],
  [/^\/admin\/audit/, 'nav.audit'], [/^\/my-reports/, 'nav.myReports'], [/^\/session/, 'btn.joinClass'],
]

/* ---------- desktop: icon rail that expands on hover-intent ---------- */
function useHoverIntent(openDelay = 120, closeDelay = 500) {
  const [open, setOpen] = useState(false)
  const t = useRef()
  const enter = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(true), openDelay) }
  const leave = () => { clearTimeout(t.current); t.current = setTimeout(() => setOpen(false), closeDelay) }
  useEffect(() => () => clearTimeout(t.current), [])
  return { open, enter, leave, close: () => { clearTimeout(t.current); setOpen(false) } }
}

function NavList({ role, expanded = true, onPick }) {
  const { tx } = usePrefs()
  return (
    <nav className="flex flex-col gap-1" aria-label="Main">
      {NAV[role].map(({ to, key, icon: Icon, end, section, isNew }) => (
        <div key={to}>
          {section && <p className={cn('mb-1 mt-4 h-4 overflow-hidden whitespace-nowrap px-3 text-[11px] font-semibold uppercase tracking-wider text-muted-foreground transition-opacity duration-200', expanded ? 'opacity-100' : 'opacity-0')}>{section}</p>}
          <NavLink to={to} end={end} onClick={onPick}
            className={({ isActive }) => cn(
              'group/nav relative flex h-11 items-center gap-3 rounded-lg px-3 text-[15px] font-medium transition-colors duration-200 outline-none focus-visible:ring-3 focus-visible:ring-ring/50',
              isActive ? 'bg-primary text-primary-foreground' : 'text-foreground hover:bg-muted',
            )}>
            <Icon className="size-5 shrink-0" aria-hidden="true" />
            <span className={cn('flex min-w-0 flex-1 items-center gap-2 whitespace-nowrap transition-[opacity,transform] duration-200 ease-out', expanded ? 'translate-x-0 opacity-100' : '-translate-x-1 opacity-0')}>
              <span className="truncate">{tx(key)}</span>
              {isNew && <span className="rounded-full bg-warning-soft px-1.5 text-[10px] font-bold uppercase text-warning-ink">New</span>}
            </span>
          </NavLink>
        </div>
      ))}
    </nav>
  )
}

function ProfileBlock({ expanded }) {
  const { user } = useAuth()
  const { t } = usePrefs()
  return (
    <div className="flex items-center gap-3 rounded-lg px-1.5 py-2">
      <UserAvatar user={user} size="lg" className="size-10" />
      <div className={cn('min-w-0 transition-opacity duration-200', expanded ? 'opacity-100' : 'opacity-0')}>
        <p className="profile-name truncate text-sm font-semibold">{user.name}</p>
        <p className="profile-meta truncate text-xs text-muted-foreground">{t('role.' + user.role)} · {user.email}</p>
      </div>
    </div>
  )
}

const PORTAL_ICON = { admin: ShieldCheck, faculty: Presentation, student: GraduationCap }
export function PortalPill({ role, className }) {
  const { t } = usePrefs()
  const Icon = PORTAL_ICON[role]
  return <span className={cn('inline-flex h-7 shrink-0 items-center gap-1.5 rounded-full bg-primary-soft px-2.5 text-xs font-semibold text-primary', className)}><Icon className="size-3.5" />{t('nav.portal', { role: t('role.' + role) })}</span>
}

function Brand({ expanded = true }) {
  const { user } = useAuth()
  const { university, t } = usePrefs()
  return (
    <div className="flex h-11 items-center gap-3 px-1">
      <Logo className="size-10" />
      <div className={cn('min-w-0 leading-tight transition-opacity duration-200', expanded ? 'opacity-100' : 'opacity-0')}>
        <p className="truncate text-[15px] font-bold" style={{ fontFamily: 'var(--font-heading)' }}>{t('app.name')}</p>
        <p className="truncate text-xs text-muted-foreground">{t('nav.portal', { role: t('role.' + user.role) })} · {university.name}</p>
      </div>
    </div>
  )
}

function Rail({ role }) {
  const { open, enter, leave, close } = useHoverIntent()
  const loc = useLocation()
  useEffect(() => { close() }, [loc.pathname]) // eslint-disable-line react-hooks/exhaustive-deps
  return (
    <aside
      onPointerEnter={enter} onPointerLeave={leave}
      onFocus={enter} onBlur={(e) => { if (!e.currentTarget.contains(e.relatedTarget)) leave() }}
      onKeyDown={(e) => { if (e.key === 'Escape') close() }}
      className={cn(
        'fixed inset-y-0 left-0 z-40 hidden flex-col gap-4 border-r bg-sidebar py-4 transition-[width,box-shadow] duration-250 ease-out lg:flex',
        open ? 'w-64 shadow-2xl' : 'w-[72px]',
      )}
      aria-label="Sidebar"
    >
      <div className="px-3"><Brand expanded={open} /></div>
      <div className={cn('min-h-0 flex-1 overscroll-contain px-3', open ? 'scrollbar-slim overflow-y-auto' : 'scrollbar-none overflow-hidden')}>
        <NavList role={role} expanded={open} />
      </div>
      <div className="border-t px-2.5 pt-3"><ProfileBlock expanded={open} /></div>
    </aside>
  )
}

/* ---------- header ---------- */
function Header({ onSearch, mobileNav }) {
  const { user, logout } = useAuth()
  const { theme, setTheme, lang, setLang, t, tx } = usePrefs()
  const loc = useLocation()
  const [settings, setSettings] = useState(false)
  const [profile, setProfile] = useState(false)
  const key = TITLES.find(([re]) => re.test(loc.pathname))?.[1] || 'nav.dashboard'
  return (
    <header className="glass sticky top-0 z-30 flex h-16 items-center gap-2 border-b px-3 md:px-6">
      {mobileNav}
      <div className="hidden min-w-0 items-center gap-2 md:flex md:w-56">
        <PortalPill role={user.role} />
        <p className="truncate text-sm font-semibold text-muted-foreground">{tx(key)}</p>
      </div>
      <button onClick={onSearch}
        className="mx-auto flex h-11 w-full max-w-md items-center gap-2 rounded-full border bg-card px-4 text-left text-sm text-muted-foreground transition-colors hover:border-primary/50 focus-visible:ring-3 focus-visible:ring-ring/50 focus-visible:outline-none">
        <Search className="size-4 shrink-0" />
        <span className="flex-1 truncate"><span className="hidden sm:inline">{t('header.search')}</span><span className="sm:hidden">{t('header.searchShort')}</span></span>
        <kbd className="hidden rounded border bg-muted px-1.5 font-mono text-[11px] sm:inline">Ctrl K</kbd>
      </button>
      <div className="flex items-center gap-1">
        <Tooltip><TooltipTrigger asChild>
          <Button variant="ghost" aria-label="Switch language between English and Urdu" onClick={() => setLang(lang === 'en' ? 'ur' : 'en')} className="hidden px-3 sm:inline-flex">
            <Languages /> <span className={lang === 'en' ? 'font-urdu text-sm leading-none' : 'text-sm'}>{t('header.lang')}</span>
          </Button>
        </TooltipTrigger><TooltipContent>English / اردو</TooltipContent></Tooltip>
        <Tooltip><TooltipTrigger asChild>
          <Button variant="ghost" size="icon" aria-label={t('header.theme')} onClick={() => setTheme(theme === 'dark' ? 'light' : 'dark')}>{theme === 'dark' ? <Sun /> : <Moon />}</Button>
        </TooltipTrigger><TooltipContent>{theme === 'dark' ? 'Light mode' : 'Dark mode'}</TooltipContent></Tooltip>
        <span className="hidden sm:inline-flex"><A11yPanel /></span>
        <NotificationBell />
        <DropdownMenu>
          <DropdownMenuTrigger asChild>
            <Button variant="ghost" size="icon" aria-label={t('header.account')} className="rounded-full">
              <UserAvatar user={user} size="lg" className="size-10" />
            </Button>
          </DropdownMenuTrigger>
          <DropdownMenuContent align="end" className="w-64">
            <DropdownMenuLabel className="font-normal">
              <p className="truncate text-sm font-semibold">{user.name}</p>
              <p className="truncate text-xs text-muted-foreground">{user.email}</p>
            </DropdownMenuLabel>
            <DropdownMenuSeparator />
            <DropdownMenuItem onSelect={() => setProfile(true)}><UserRound /> My profile</DropdownMenuItem>
            <DropdownMenuItem className="sm:hidden" onSelect={() => setLang(lang === 'en' ? 'ur' : 'en')}><Languages /> {t('header.lang')}</DropdownMenuItem>
            {user.role === 'admin' && <DropdownMenuItem onSelect={() => setSettings(true)}><Settings /> {t('header.settings')}</DropdownMenuItem>}
            <DropdownMenuItem variant="destructive" onSelect={logout}><LogOut /> {t('header.signOut')}</DropdownMenuItem>
          </DropdownMenuContent>
        </DropdownMenu>
      </div>
      {user.role === 'admin' && <UniversitySettings open={settings} onOpenChange={setSettings} />}
      <ProfileDialog open={profile} onOpenChange={setProfile} />
    </header>
  )
}

/* ---------- mobile: drawer + bottom navigation ---------- */
function MobileDrawer({ role }) {
  const [open, setOpen] = useState(false)
  return (
    <Sheet open={open} onOpenChange={setOpen}>
      <SheetTrigger asChild><Button variant="ghost" size="icon" className="lg:hidden" aria-label="Open menu"><Menu /></Button></SheetTrigger>
      <SheetContent side="left" className="flex w-[280px] flex-col gap-4 p-4" showCloseButton={false}>
        <SheetTitle className="sr-only">Menu</SheetTitle>
        <div className="flex items-center justify-between"><Brand /><SheetClose asChild><Button variant="ghost" size="icon" aria-label="Close menu"><X /></Button></SheetClose></div>
        <div className="scrollbar-slim min-h-0 flex-1 overflow-y-auto"><NavList role={role} onPick={() => setOpen(false)} /></div>
        <div className="border-t pt-3"><ProfileBlock expanded /></div>
      </SheetContent>
    </Sheet>
  )
}

function BottomNav({ role }) {
  const { tx } = usePrefs()
  return (
    <nav className="glass fixed inset-x-0 bottom-0 z-30 grid grid-cols-4 border-t pb-[env(safe-area-inset-bottom)] lg:hidden" aria-label="Quick navigation">
      {NAV[role].slice(0, 4).map(({ to, key, icon: Icon, end }) => (
        <NavLink key={to} to={to} end={end} className={({ isActive }) => cn('flex h-16 flex-col items-center justify-center gap-1 text-[11px] font-medium', isActive ? 'text-primary' : 'text-muted-foreground')}>
          {({ isActive }) => (<><span className={cn('flex h-7 w-12 items-center justify-center rounded-full transition-colors', isActive && 'bg-primary-soft')}><Icon className="size-5" /></span><span className="max-w-full truncate px-1">{tx(key)}</span></>)}
        </NavLink>
      ))}
    </nav>
  )
}

export default function Layout() {
  const { user } = useAuth()
  const loc = useLocation()
  const navigate = useNavigate()
  const [palette, setPalette] = useState(false)
  const fullBleed = loc.pathname.startsWith('/session/')

  useEffect(() => {
    const onKey = (e) => { if ((e.ctrlKey || e.metaKey) && e.key.toLowerCase() === 'k') { e.preventDefault(); setPalette((p) => !p) } }
    window.addEventListener('keydown', onKey)
    return () => window.removeEventListener('keydown', onKey)
  }, [])

  return (
    <div className="min-h-screen bg-background">
      <a href="#main" className="sr-only z-50 rounded-md bg-primary px-3 py-2 text-primary-foreground focus:not-sr-only focus:fixed focus:left-3 focus:top-3">Skip to content</a>
      <Rail role={user.role} />
      <div className="lg:pl-[72px]">
        <Header onSearch={() => setPalette(true)} mobileNav={<><MobileDrawer role={user.role} /><span className="lg:hidden"><Logo className="size-9" /></span></>} />
        <main id="main" className={cn('fade-in', fullBleed ? '' : 'px-4 pb-28 pt-6 md:px-8 lg:pb-12')} key={loc.pathname}>
          <div className={fullBleed ? '' : 'mx-auto max-w-6xl'}><Outlet /></div>
        </main>
        {!fullBleed && (
          <footer className="mx-auto hidden max-w-6xl items-center justify-between border-t px-8 py-5 text-[13px] text-muted-foreground lg:flex">
            <span>Unified Virtual Campus · join and leave logs show connection history, not attention.</span>
            <button className="underline-offset-4 hover:underline" onClick={() => navigate('/')}>Back to dashboard</button>
          </footer>
        )}
      </div>
      <BottomNav role={user.role} />
      <CommandPalette open={palette} onOpenChange={setPalette} />
      <Assistant />
    </div>
  )
}
