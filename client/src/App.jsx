import { lazy, Suspense } from 'react'
import { Navigate, Route, Routes, useLocation } from 'react-router-dom'
import { useAuth } from '@/lib/auth'
import { Spinner, ErrorBox } from '@/components/common'
import Layout from '@/components/Layout'
import Login from '@/pages/Login'
import { Blocked, Register, VerifyEmail } from '@/pages/Gate'

const Dashboard = lazy(() => import('@/pages/Dashboard'))
const Classes = lazy(() => import('@/pages/Classes'))
const ClassPage = lazy(() => import('@/pages/ClassPage'))
const SessionRoom = lazy(() => import('@/pages/SessionRoom'))
const Attend = lazy(() => import('@/pages/Attend'))
const Groups = lazy(() => import('@/pages/Groups'))
const MyReports = lazy(() => import('@/pages/MyReports'))
const AdminUsers = lazy(() => import('@/pages/admin/Users'))
const AdminDomains = lazy(() => import('@/pages/admin/Domains'))
const AdminReports = lazy(() => import('@/pages/admin/Reports'))
const AdminAudit = lazy(() => import('@/pages/admin/Audit'))

function Only({ roles, children }) {
  const { user } = useAuth()
  return roles.includes(user.role) ? children : <Navigate to="/" replace />
}

export default function App() {
  const { loading, fbUser, me, user, error, refresh } = useAuth()
  const loc = useLocation()

  if (loading) return <Spinner label="Loading Unified Virtual Campus" />
  if (!fbUser) {
    // keep the attendance link so the student lands on it after signing in
    if (loc.pathname.startsWith('/attend/')) sessionStorage.setItem('after-login', loc.pathname)
    return <Login />
  }
  if (!me) return <div className="mx-auto max-w-md p-10"><ErrorBox error={error || 'Cannot reach the server'} onRetry={refresh} /></div>
  if (!me.verified) return <VerifyEmail />
  if (!me.registered) return <Register />
  if (user.status !== 'active') return <Blocked status={user.status} />

  const after = sessionStorage.getItem('after-login')
  if (after) { sessionStorage.removeItem('after-login'); return <Navigate to={after} replace /> }

  return (
    <Suspense fallback={<Spinner />}>
      <Routes>
        <Route element={<Layout />}>
          <Route index element={<Dashboard />} />
          <Route path="classes" element={<Classes />} />
          <Route path="classes/:id" element={<ClassPage />} />
          <Route path="session/:id" element={<SessionRoom />} />
          <Route path="attend" element={<Only roles={['student']}><Attend /></Only>} />
          <Route path="attend/:token" element={<Only roles={['student']}><Attend /></Only>} />
          <Route path="groups" element={<Only roles={['admin', 'faculty']}><Groups /></Only>} />
          <Route path="my-reports" element={<Only roles={['faculty']}><MyReports /></Only>} />
          <Route path="admin/users" element={<Only roles={['admin']}><AdminUsers /></Only>} />
          <Route path="admin/domains" element={<Only roles={['admin']}><AdminDomains /></Only>} />
          <Route path="admin/reports" element={<Only roles={['admin']}><AdminReports /></Only>} />
          <Route path="admin/audit" element={<Only roles={['admin']}><AdminAudit /></Only>} />
          <Route path="*" element={<Navigate to="/" replace />} />
        </Route>
      </Routes>
    </Suspense>
  )
}
