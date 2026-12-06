import { io } from 'socket.io-client'
import { auth } from '@/firebase'

// One shared socket. Call socket.connect() after the user is logged in.
export const socket = io(import.meta.env.VITE_API_URL, {
  autoConnect: false,
  auth: async (cb) => cb({ token: await auth.currentUser?.getIdToken() }),
})
