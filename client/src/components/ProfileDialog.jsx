// "My profile": every role (student, teacher, admin) can set a display name and a profile picture.
import { useEffect, useRef, useState } from 'react'
import { Camera, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { api, errMsg, uploadFile } from '@/lib/api'
import { useAuth } from '@/lib/auth'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { UserAvatar } from '@/components/common'
import { PortalPill } from '@/components/Layout'
import { Field } from '@/pages/Classes'

const TYPES = ['image/jpeg', 'image/png', 'image/webp']
const MAX_MB = 2

export default function ProfileDialog({ open, onOpenChange }) {
  const { user, refresh } = useAuth()
  const [name, setName] = useState(user.name || '')
  const [avatar, setAvatar] = useState(user.avatar || null)
  const [preview, setPreview] = useState(null)
  const [busy, setBusy] = useState('')
  const [error, setError] = useState('')
  const input = useRef(null)

  useEffect(() => { if (open) { setName(user.name || ''); setAvatar(user.avatar || null); setPreview(null); setError('') } }, [open, user])
  useEffect(() => () => preview && URL.revokeObjectURL(preview), [preview])

  async function pick(file) {
    if (!file) return
    setError('')
    if (!TYPES.includes(file.type)) return setError('Use a JPG, PNG or WebP image.')
    if (file.size > MAX_MB * 1024 * 1024) return setError(`The image is larger than ${MAX_MB} MB. Choose a smaller one.`)
    setPreview(URL.createObjectURL(file))
    setBusy('upload')
    try { setAvatar(await uploadFile(file, MAX_MB)) } catch (e) { setPreview(null); setError(e.message || 'Upload failed. Try again.') } finally { setBusy('') }
  }

  async function save(e) {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Your name needs at least 2 characters.')
    setBusy('save')
    try {
      await api.patch('/auth/me', { name: name.trim(), avatar: avatar || null })
      await refresh()
      toast.success('Profile updated')
      onOpenChange(false)
    } catch (err) { setError(errMsg(err)) } finally { setBusy('') }
  }

  const shown = preview || avatar
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>My profile</DialogTitle>
          <DialogDescription>Your picture appears in class groups, live classes and member lists.</DialogDescription>
        </DialogHeader>
        <form onSubmit={save} className="space-y-5" noValidate>
          <div className="flex items-center gap-4">
            <div className="relative">
              <UserAvatar name={name || user.email} src={shown?.startsWith('blob:') ? undefined : shown} className="size-20" fallbackClassName="text-xl" />
              {shown?.startsWith('blob:') && <img src={shown} alt="" className="absolute inset-0 size-20 rounded-full object-cover" />}
              {busy === 'upload' && <span className="absolute inset-0 flex items-center justify-center rounded-full bg-black/45"><Loader2 className="size-6 animate-spin text-white" /></span>}
            </div>
            <div className="min-w-0 space-y-2">
              <PortalPill role={user.role} />
              <div className="flex flex-wrap gap-2">
                <input ref={input} type="file" accept={TYPES.join(',')} className="hidden" onChange={(e) => { pick(e.target.files[0]); e.target.value = '' }} />
                <Button type="button" variant="outline" size="sm" onClick={() => input.current?.click()} disabled={!!busy}><Camera /> {avatar ? 'Change photo' : 'Upload photo'}</Button>
                {avatar && <Button type="button" variant="ghost" size="sm" onClick={() => { setAvatar(null); setPreview(null) }} disabled={!!busy}><Trash2 /> Remove</Button>}
              </div>
              <p className="text-xs text-muted-foreground">JPG, PNG or WebP, up to {MAX_MB} MB.</p>
            </div>
          </div>
          <Field id="p-name" label="Display name" required>
            <Input id="p-name" value={name} onChange={(e) => setName(e.target.value)} maxLength={80} autoComplete="name" />
          </Field>
          <Field id="p-email" label="Email" hint="Your email is linked to your login and cannot be changed here.">
            <Input id="p-email" value={user.email} readOnly disabled />
          </Field>
          {error && <p role="alert" className="rounded-md bg-danger-soft p-2.5 text-sm text-danger-ink">{error}</p>}
          <DialogFooter>
            <Button type="button" variant="ghost" onClick={() => onOpenChange(false)}>Cancel</Button>
            <Button type="submit" disabled={!!busy}>{busy === 'save' && <Loader2 className="animate-spin" />} Save profile</Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
