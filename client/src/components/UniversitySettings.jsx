import { useEffect, useState } from 'react'
import { ImageUp, Loader2, Trash2 } from 'lucide-react'
import { toast } from 'sonner'
import { uploadFile } from '@/lib/api'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogFooter, DialogHeader, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'
import { Label } from '@/components/ui/label'
import { Logo } from '@/components/common'

// Admin branding: university name and logo (shown in the sidebar, header and PDF reports)
export default function UniversitySettings({ open, onOpenChange }) {
  const { university, setUniversity, t } = usePrefs()
  const [name, setName] = useState(university.name)
  const [logo, setLogo] = useState(university.logo)
  const [busy, setBusy] = useState(false)
  const [error, setError] = useState('')
  useEffect(() => { if (open) { setName(university.name); setLogo(university.logo); setError('') } }, [open, university])

  async function pick(e) {
    const file = e.target.files?.[0]
    if (!file) return
    if (!file.type.startsWith('image/')) return setError('Choose an image file (PNG, JPG or SVG).')
    setBusy(true); setError('')
    try { setLogo(await uploadFile(file, 2)) } catch (err) { setError(err.message) } finally { setBusy(false); e.target.value = '' }
  }
  function save(e) {
    e.preventDefault()
    if (name.trim().length < 2) return setError('Enter the university name (at least 2 characters).')
    setUniversity({ name: name.trim(), logo })
    toast.success('University settings saved')
    onOpenChange(false)
  }
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="glass">
        <DialogHeader><DialogTitle>{t('settings.title')}</DialogTitle><DialogDescription>Shown in the sidebar, the header and on exported PDF reports.</DialogDescription></DialogHeader>
        <form onSubmit={save} className="space-y-5" noValidate>
          <div className="space-y-2">
            <Label htmlFor="uni-name">{t('settings.name')} <span className="text-danger-ink">*</span></Label>
            <Input id="uni-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. City Institute of Technology" aria-invalid={!!error && name.trim().length < 2} />
          </div>
          <div className="space-y-2">
            <p className="text-sm font-medium">{t('settings.logo')}</p>
            <div className="flex items-center gap-3">
              {logo ? <img src={logo} alt="University logo preview" className="size-14 rounded-lg border bg-white object-contain p-1" /> : <Logo className="size-14" />}
              <label className="inline-flex h-11 cursor-pointer items-center gap-2 rounded-md border bg-card px-4 text-sm font-medium hover:bg-muted">
                {busy ? <Loader2 className="size-4 animate-spin" /> : <ImageUp className="size-4" />} Upload logo
                <input type="file" accept="image/*" className="sr-only" onChange={pick} />
              </label>
              {logo && <Button type="button" variant="ghost" onClick={() => setLogo('')}><Trash2 /> Use generic mark</Button>}
            </div>
            <p className="text-xs text-muted-foreground">PNG or SVG with a transparent background works best. Up to 2 MB.</p>
          </div>
          {error && <p role="alert" className="rounded-md bg-danger-soft p-2 text-sm text-danger-ink">{error}</p>}
          <DialogFooter><Button type="button" variant="outline" onClick={() => onOpenChange(false)}>{t('btn.cancel')}</Button><Button type="submit" disabled={busy}>{t('btn.save')}</Button></DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}
