import { createContext, useCallback, useContext, useEffect, useState } from 'react'
import { onAuthStateChanged, signOut } from 'firebase/auth'
import { auth } from '@/firebase'
import { api } from './api'
import { socket } from './socket'

const AuthCtx = createContext(null)

export function AuthProvider({ children }) {
  const [state, setState] = useState({ loading: true, fbUser: null, me: null, error: null })

  // reload the Firebase user (to pick up "email verified") and ask our server who we are
  const refresh = useCallback(async () => {
    const u = auth.currentUser
    if (!u) return setState({ loading: false, fbUser: null, me: null, error: null })
    try {
      await u.reload()
      await u.getIdToken(true)
      const { data } = await api.get('/auth/me')
      setState({ loading: false, fbUser: auth.currentUser, me: data, error: null })
    } catch (e) {
      setState({ loading: false, fbUser: auth.currentUser, me: null, error: e?.response?.data?.error || e.message })
    }
  }, [])

  useEffect(() => onAuthStateChanged(auth, () => { refresh() }), [refresh])

  const logout = async () => {
    socket.disconnect()
    await signOut(auth)
  }

  const user = state.me?.user
  return <AuthCtx.Provider value={{ ...state, user, refresh, logout }}>{children}</AuthCtx.Provider>
}

export const useAuth = () => useContext(AuthCtx)
