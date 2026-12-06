import { Link } from 'react-router-dom'
import { AlertTriangle, BookOpen, CalendarClock, Flag, GraduationCap, Radio, UserCheck, Users } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg, fmtDate } from '@/lib/api'
import { useApi } from '@/lib/hooks'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Card, CardContent, CardHeader, CardTitle } from '@/components/ui/card'
import { Empty, ErrorBox, Loading, PageHeader, StatCard, StatusBadge } from '@/components/common'
import { ClassGrid, JoinClassDialog } from './Classes'

function UpcomingSessions() {
  const { data, loading } = useApi('/sessions/upcoming')
  return (
    <Card>
      <CardHeader><CardTitle className="flex items-center gap-2 text-base"><CalendarClock className="size-4" /> Live and upcoming sessions</CardTitle></CardHeader>
      <CardContent>
        {loading ? <Loading rows={2} /> : !data?.length ? <p className="text-sm text-muted-foreground">No sessions scheduled.</p> : (
          <ul className="divide-y">
            {data.map((s) => (
              <li key={s._id} className="flex flex-wrap items-center justify-between gap-2 py-3">
                <div>
                  <p className="font-medium">{s.title}</p>
                  <p className="text-sm text-muted-foreground">{s.class?.title} · {fmtDate(s.startsAt)}</p>
                </div>
                <div className="flex items-center gap-2">
                  <StatusBadge status={s.status} />
                  <Button asChild size="sm" variant={s.status === 'live' ? 'default' : 'outline'}><Link to={`/session/${s._id}`}>{s.status === 'live' ? 'Join now' : 'Open'}</Link></Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </CardContent>
    </Card>
  )
}

function AdminDashboard() {
  const { data, loading, error, reload } = useApi('/admin/overview')
  const pending = useApi('/admin/users?status=pending')
  async function approve(id) {
    try { await api.patch(`/admin/users/${id}`, { status: 'active' }); toast.success('Faculty approved'); pending.reload(); reload() } catch (e) { toast.error(errMsg(e)) }
  }
  return (
    <div className="space-y-6">
      <PageHeader title="University overview" subtitle="Accounts, classes, attendance and moderation at a glance." />
      <ErrorBox error={error} onRetry={reload} />
      {loading ? <Loading /> : data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={GraduationCap} label="Students" value={data.students} />
          <StatCard icon={Users} label="Faculty" value={data.faculty} hint={data.pendingFaculty ? `${data.pendingFaculty} waiting for approval` : undefined} />
          <StatCard icon={BookOpen} label="Classes" value={data.classes} hint={`${data.enrollments} enrollments`} />
          <StatCard icon={UserCheck} label="Attendance" value={data.attendancePercent == null ? '-' : data.attendancePercent + '%'} hint={`${data.attendanceWindows} QR sessions`} />
          <StatCard icon={Radio} label="Sessions" value={data.sessions} />
          <StatCard icon={Flag} label="Open reports" value={data.openReports} hint={`${data.reports} total`} />
        </div>
      )}
      <Card>
        <CardHeader><CardTitle className="text-base">Faculty waiting for approval</CardTitle></CardHeader>
        <CardContent>
          {pending.loading ? <Loading rows={1} /> : !pending.data?.length ? <p className="text-sm text-muted-foreground">Nobody is waiting.</p> : (
            <ul className="divide-y">
              {pending.data.map((u) => (
                <li key={u._id} className="flex items-center justify-between py-2">
                  <div><p className="font-medium">{u.name}</p><p className="text-sm text-muted-foreground">{u.email}</p></div>
                  <Button size="sm" onClick={() => approve(u._id)}>Approve</Button>
                </li>
              ))}
            </ul>
          )}
        </CardContent>
      </Card>
    </div>
  )
}

function FacultyDashboard() {
  const stats = useApi('/overview')
  const classes = useApi('/classes')
  return (
    <div className="space-y-6">
      <PageHeader title="Faculty dashboard" subtitle="Your classes, sessions and students.">
        <Button asChild><Link to="/classes">Manage classes</Link></Button>
      </PageHeader>
      {stats.data && (
        <div className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4">
          <StatCard icon={BookOpen} label="My classes" value={stats.data.classes} />
          <StatCard icon={GraduationCap} label="Students" value={stats.data.students} />
          <StatCard icon={CalendarClock} label="Sessions" value={stats.data.sessions} />
          <StatCard icon={Radio} label="Live now" value={stats.data.live} />
        </div>
      )}
      <UpcomingSessions />
      <div>
        <h2 className="mb-3 text-lg font-semibold">My classes</h2>
        {classes.loading ? <Loading /> : classes.data?.length ? <ClassGrid classes={classes.data} /> : <Empty icon={BookOpen} title="No classes yet" text="Create a class from the Classes page." />}
      </div>
    </div>
  )
}

function StudentDashboard() {
  const { user } = useAuth()
  const classes = useApi('/classes')
  return (
    <div className="space-y-6">
      <PageHeader title={`Welcome, ${user.name?.split(' ')[0] || 'student'}`} subtitle="Your classes, live sessions and materials.">
        <JoinClassDialog onJoined={classes.reload} />
        <Button asChild variant="outline"><Link to="/attend">Mark attendance</Link></Button>
      </PageHeader>
      <UpcomingSessions />
      <div>
        <h2 className="mb-3 text-lg font-semibold">My classes</h2>
        {classes.loading ? <Loading /> : classes.data?.length ? <ClassGrid classes={classes.data} /> : (
          <Empty icon={AlertTriangle} title="You are not in any class yet" text="Ask your teacher for the class code, then press “Join a class”." />
        )}
      </div>
    </div>
  )
}

export default function Dashboard() {
  const { user } = useAuth()
  if (user.role === 'admin') return <AdminDashboard />
  if (user.role === 'faculty') return <FacultyDashboard />
  return <StudentDashboard />
}
