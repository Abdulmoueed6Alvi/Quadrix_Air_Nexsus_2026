import { useEffect, useMemo, useState } from 'react'
import { useNavigate } from 'react-router-dom'
import { BookOpen, Clock, Languages, Moon, Sparkles, Sun, TrendingUp } from 'lucide-react'
import { api } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { usePrefs } from '@/lib/prefs'
import { CommandDialog, CommandEmpty, CommandGroup, CommandInput, CommandItem, CommandList, CommandSeparator, CommandShortcut } from '@/components/ui/command'
import { NAV } from '@/components/Layout'

const POPULAR = {
  admin: ['Users', 'Reports hub', 'Moderation'],
  faculty: ['My classes', 'Reports hub', 'Groups'],
  student: ['Mark attendance', 'My classes', 'Class groups'],
}

// Ctrl+K / Cmd+K: jump to any page, class or action
export default function CommandPalette({ open, onOpenChange }) {
  const { user } = useAuth()
  const { t, theme, setTheme, lang, setLang } = usePrefs()
  const navigate = useNavigate()
  const [classes, setClasses] = useState([])
  const [query, setQuery] = useState('')
  const [recentSearches, setRecentSearches] = useState(() => JSON.parse(localStorage.getItem('uvc-recent-search') || '[]'))

  useEffect(() => { if (open) api.get('/classes').then((r) => setClasses(r.data)).catch(() => {}) }, [open])

  const pages = useMemo(() => NAV[user.role].map((n) => ({ ...n, label: t(n.key) })), [user.role, t])
  function go(to, label) {
    if (query.trim()) {
      const next = [query.trim(), ...recentSearches.filter((x) => x !== query.trim())].slice(0, 5)
      setRecentSearches(next); localStorage.setItem('uvc-recent-search', JSON.stringify(next))
    }
    onOpenChange(false); setQuery('')
    if (to) navigate(to)
    return label
  }

  return (
    <CommandDialog open={open} onOpenChange={onOpenChange} title="Search" description="Jump to a page, class or action">
      <CommandInput placeholder={t('header.search')} value={query} onValueChange={setQuery} />
      <CommandList className="scrollbar-slim">
        <CommandEmpty>{t('search.none', { q: query })}</CommandEmpty>
        {!query && recentSearches.length > 0 && (
          <CommandGroup heading="Recent searches">
            {recentSearches.map((s) => <CommandItem key={s} value={'recent ' + s} onSelect={() => setQuery(s)}><Clock /> {s}</CommandItem>)}
          </CommandGroup>
        )}
        {!query && (
          <CommandGroup heading="Popular">
            {POPULAR[user.role].map((label) => {
              const p = pages.find((x) => x.label === label) || pages.find((x) => t(x.key) === label)
              return p ? <CommandItem key={label} value={'popular ' + label} onSelect={() => go(p.to)}><TrendingUp /> {p.label}</CommandItem> : null
            })}
          </CommandGroup>
        )}
        <CommandGroup heading="Pages">
          {pages.map(({ to, label, icon: Icon }) => <CommandItem key={to} value={'page ' + label} onSelect={() => go(to)}><Icon /> {label}</CommandItem>)}
        </CommandGroup>
        {classes.length > 0 && (
          <CommandGroup heading={`Classes (${classes.length})`}>
            {classes.map((c) => (
              <CommandItem key={c._id} value={`class ${c.title} ${c.course || ''} ${c.section || ''}`} onSelect={() => go(`/classes/${c._id}`)}>
                <BookOpen /> {c.title}<span className="text-muted-foreground">{c.course} {c.section && `· ${c.section}`}</span>
              </CommandItem>
            ))}
          </CommandGroup>
        )}
        <CommandSeparator />
        <CommandGroup heading="Actions">
          <CommandItem value="action theme dark light mode" onSelect={() => { setTheme(theme === 'dark' ? 'light' : 'dark'); onOpenChange(false) }}>
            {theme === 'dark' ? <Sun /> : <Moon />} Switch to {theme === 'dark' ? 'light' : 'dark'} mode
          </CommandItem>
          <CommandItem value="action language urdu english" onSelect={() => { setLang(lang === 'en' ? 'ur' : 'en'); onOpenChange(false) }}>
            <Languages /> Switch language to {lang === 'en' ? 'Urdu' : 'English'}
          </CommandItem>
          {user.role === 'student' && <CommandItem value="action mark attendance scan qr" onSelect={() => go('/attend')}><Sparkles /> {t('btn.markAttendance')}<CommandShortcut>QR</CommandShortcut></CommandItem>}
          {user.role !== 'student' && <CommandItem value="action export report pdf csv" onSelect={() => go('/reports')}><Sparkles /> {t('btn.exportReport')}</CommandItem>}
        </CommandGroup>
      </CommandList>
    </CommandDialog>
  )
}
