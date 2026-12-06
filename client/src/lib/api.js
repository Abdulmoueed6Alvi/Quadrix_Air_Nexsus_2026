import axios from 'axios'
import { auth } from '@/firebase'

export const api = axios.create({ baseURL: (import.meta.env.VITE_API_URL || '') + '/api' })

api.interceptors.request.use(async (config) => {
  const token = await auth.currentUser?.getIdToken()
  if (token) config.headers.Authorization = `Bearer ${token}`
  return config
})

export const errMsg = (e) => e?.response?.data?.error || e?.message || 'Something went wrong'

// upload a file straight to Cloudinary (unsigned preset); returns the https URL
export async function uploadFile(file, maxMb = 10) {
  if (file.size > maxMb * 1024 * 1024) throw new Error(`File is larger than ${maxMb} MB`)
  const fd = new FormData()
  fd.append('file', file)
  fd.append('upload_preset', import.meta.env.VITE_CLOUDINARY_PRESET)
  const r = await fetch(`https://api.cloudinary.com/v1_1/${import.meta.env.VITE_CLOUDINARY_CLOUD}/auto/upload`, { method: 'POST', body: fd })
  const j = await r.json()
  if (!r.ok) throw new Error(j.error?.message || 'Upload failed')
  return j.secure_url
}

// save a file to the user's computer (falls back to opening it if the host blocks direct download)
export async function downloadFile(url, name) {
  const filename = (name || url.split('/').pop().split('?')[0] || 'download').replace(/[\\/:*?"<>|]/g, '_')
  try {
    const r = await fetch(url)
    if (!r.ok) throw new Error(String(r.status))
    const blob = await r.blob()
    const href = URL.createObjectURL(blob)
    const a = Object.assign(document.createElement('a'), { href, download: filename })
    document.body.appendChild(a); a.click(); a.remove()
    setTimeout(() => URL.revokeObjectURL(href), 10_000)
  } catch {
    // Cloudinary can force a download with the fl_attachment flag
    const forced = url.includes('res.cloudinary.com') ? url.replace('/upload/', '/upload/fl_attachment/') : url
    window.open(forced, '_blank', 'noopener')
  }
}

export const fmtDate = (d) => (d ? new Date(d).toLocaleString(undefined, { dateStyle: 'medium', timeStyle: 'short' }) : '-')
export const fmtDuration = (ms) => {
  const m = Math.round((ms || 0) / 60000)
  return m < 60 ? `${m} min` : `${Math.floor(m / 60)} h ${m % 60} min`
}
