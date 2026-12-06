// In-portal PDF viewer (pdf.js): page navigation, zoom, fit width and text search.
// Download is a separate, optional button.
import { useCallback, useEffect, useRef, useState } from 'react'
import * as pdfjs from 'pdfjs-dist'
import workerUrl from 'pdfjs-dist/build/pdf.worker.min.mjs?url'
import 'pdfjs-dist/web/pdf_viewer.css'
import { ChevronLeft, ChevronRight, Download, ExternalLink, Loader2, MoveHorizontal, Search, X, ZoomIn, ZoomOut } from 'lucide-react'
import { downloadFile } from '@/lib/api'
import { Button } from '@/components/ui/button'
import { Dialog, DialogContent, DialogDescription, DialogTitle } from '@/components/ui/dialog'
import { Input } from '@/components/ui/input'

pdfjs.GlobalWorkerOptions.workerSrc = workerUrl

export default function PdfViewer({ open, onOpenChange, url, data, title, filename, onDownload, extraActions }) {
  const [doc, setDoc] = useState(null)
  const [error, setError] = useState('')
  const [page, setPage] = useState(1)
  const [scale, setScale] = useState(1)
  const [fit, setFit] = useState(true)
  const [rendering, setRendering] = useState(false)
  const [q, setQ] = useState('')
  const [hits, setHits] = useState(null) // pages that contain the search text
  const wrap = useRef(null)
  const canvas = useRef(null)
  const textLayer = useRef(null)
  const texts = useRef({})

  // load the document
  useEffect(() => {
    if (!open || (!url && !data)) return
    let task, alive = true
    setDoc(null); setError(''); setPage(1); setHits(null); setQ(''); texts.current = {}
    task = pdfjs.getDocument(data ? { data: data.slice ? data.slice(0) : data } : { url })
    task.promise.then((d) => { if (alive) setDoc(d) }).catch(() => { if (alive) setError('This file could not be opened in the viewer.') })
    return () => { alive = false; task?.destroy() }
  }, [open, url, data])

  // render the current page
  const render = useCallback(async () => {
    if (!doc || !canvas.current || !wrap.current) return
    setRendering(true)
    const p = await doc.getPage(page)
    const base = p.getViewport({ scale: 1 })
    const s = fit ? Math.max(0.4, (wrap.current.clientWidth - (window.innerWidth < 640 ? 16 : 32)) / base.width) : scale
    const viewport = p.getViewport({ scale: s })
    const ratio = window.devicePixelRatio || 1
    const c = canvas.current
    c.width = Math.floor(viewport.width * ratio); c.height = Math.floor(viewport.height * ratio)
    c.style.width = viewport.width + 'px'; c.style.height = viewport.height + 'px'
    await p.render({ canvas: c, viewport, transform: ratio !== 1 ? [ratio, 0, 0, ratio, 0, 0] : undefined }).promise
    const tl = textLayer.current
    tl.innerHTML = ''
    tl.style.width = viewport.width + 'px'; tl.style.height = viewport.height + 'px'
    tl.style.setProperty('--scale-factor', s)
    tl.style.setProperty('--total-scale-factor', s)
    await new pdfjs.TextLayer({ textContentSource: p.streamTextContent(), container: tl, viewport }).render()
    highlight()
    if (fit) setScale(s)
    setRendering(false)
  }, [doc, page, scale, fit]) // eslint-disable-line react-hooks/exhaustive-deps
  useEffect(() => { render() }, [render])
  useEffect(() => {
    if (!open) return
    const onResize = () => fit && render()
    window.addEventListener('resize', onResize)
    return () => window.removeEventListener('resize', onResize)
  }, [open, fit, render])

  function highlight() {
    const term = q.trim().toLowerCase()
    textLayer.current?.querySelectorAll('span').forEach((s) => s.classList.toggle('pdf-hit', !!term && s.textContent.toLowerCase().includes(term)))
  }
  useEffect(highlight, [q]) // eslint-disable-line react-hooks/exhaustive-deps

  async function search(e) {
    e?.preventDefault()
    const term = q.trim().toLowerCase()
    if (!term || !doc) return setHits(null)
    const found = []
    for (let i = 1; i <= doc.numPages; i++) {
      if (!texts.current[i]) texts.current[i] = (await (await doc.getPage(i)).getTextContent()).items.map((x) => x.str).join(' ').toLowerCase()
      if (texts.current[i].includes(term)) found.push(i)
    }
    setHits(found)
    if (found.length) setPage(found.find((p) => p >= page) || found[0])
  }
  const nextHit = (dir) => {
    if (!hits?.length) return
    const i = hits.indexOf(page)
    setPage(hits[(i + dir + hits.length) % hits.length] ?? hits[0])
  }
  const zoom = (d) => { setFit(false); setScale((s) => Math.min(3, Math.max(0.4, +(s + d).toFixed(2)))) }
  const n = doc?.numPages || 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent showCloseButton={false} className="flex h-[100dvh] max-w-full flex-col gap-0 overflow-hidden rounded-none p-0 sm:h-[92vh] sm:max-w-[min(1100px,96vw)] sm:rounded-lg"
        onKeyDown={(e) => { if (e.target.tagName === 'INPUT') return; if (e.key === 'ArrowRight') setPage((p) => Math.min(n, p + 1)); if (e.key === 'ArrowLeft') setPage((p) => Math.max(1, p - 1)) }}>
        <div className="glass flex flex-wrap items-center gap-2 border-b px-3 py-2">
          <div className="min-w-0 flex-1">
            <DialogTitle className="truncate text-base">{title}</DialogTitle>
            <DialogDescription className="text-xs">{n ? `${n} page${n > 1 ? 's' : ''} · viewing in the portal` : 'Opening document'}</DialogDescription>
          </div>
          <form onSubmit={search} className="relative order-last w-full sm:order-none sm:w-60">
            <Search className="pointer-events-none absolute left-3 top-1/2 size-4 -translate-y-1/2 text-muted-foreground" />
            <Input value={q} onChange={(e) => { setQ(e.target.value); if (!e.target.value) setHits(null) }} placeholder="Search in document" className="h-9 pl-9 pr-16" aria-label="Search text in this document" />
            {hits && <span className="absolute right-2 top-1/2 -translate-y-1/2 text-xs text-muted-foreground">{hits.length ? `${hits.indexOf(page) + 1 || '-'}/${hits.length} pages` : 'No match'}</span>}
          </form>
          {hits?.length > 1 && <><Button variant="ghost" size="icon-sm" aria-label="Previous match" onClick={() => nextHit(-1)}><ChevronLeft /></Button><Button variant="ghost" size="icon-sm" aria-label="Next match" onClick={() => nextHit(1)}><ChevronRight /></Button></>}
          <div className="flex items-center gap-1">
            <Button variant="ghost" size="icon-sm" aria-label="Zoom out" onClick={() => zoom(-0.2)}><ZoomOut /></Button>
            <span className="w-12 text-center text-xs font-semibold tabular-nums">{Math.round(scale * 100)}%</span>
            <Button variant="ghost" size="icon-sm" aria-label="Zoom in" onClick={() => zoom(0.2)}><ZoomIn /></Button>
            <Button variant={fit ? 'secondary' : 'ghost'} size="sm" onClick={() => setFit(true)} aria-pressed={fit}><MoveHorizontal /> <span className="hidden sm:inline">Fit width</span></Button>
          </div>
          <Button variant="outline" size="sm" onClick={() => (onDownload ? onDownload() : downloadFile(url, filename || title))}><Download /> <span className="hidden sm:inline">Download</span><span className="sm:hidden">PDF</span></Button>
          {extraActions}
          <Button variant="ghost" size="icon-sm" aria-label="Close viewer" onClick={() => onOpenChange(false)}><X /></Button>
        </div>
        <div ref={wrap} className="scrollbar-slim relative flex-1 touch-pan-x touch-pan-y overflow-auto bg-muted p-2 sm:p-4">
          {error ? (
            <div className="mx-auto mt-16 max-w-sm rounded-xl border bg-card p-6 text-center">
              <p className="font-semibold">{error}</p>
              <p className="mt-1 text-sm text-muted-foreground">You can still open it in a new tab or download it.</p>
              {url && <Button asChild variant="outline" className="mt-4"><a href={url} target="_blank" rel="noreferrer"><ExternalLink /> Open in new tab</a></Button>}
            </div>
          ) : (
            <div className="relative mx-auto w-fit bg-white shadow-lg">
              {!doc && <div className="flex h-[60vh] w-[min(800px,80vw)] items-center justify-center"><Loader2 className="size-6 animate-spin text-muted-foreground" /></div>}
              <canvas ref={canvas} className={doc ? 'block' : 'hidden'} />
              <div ref={textLayer} className="textLayer" />
              {rendering && doc && <Loader2 className="absolute right-3 top-3 size-5 animate-spin text-muted-foreground" />}
            </div>
          )}
        </div>
        <div className="flex items-center justify-center gap-3 border-t bg-card px-3 py-2">
          <Button variant="outline" size="sm" aria-label="Previous page" disabled={page <= 1} onClick={() => setPage(page - 1)}><ChevronLeft /> <span className="hidden sm:inline">Previous</span></Button>
          <label className="flex items-center gap-2 text-sm">Page
            <Input type="number" min={1} max={n || 1} value={page} onChange={(e) => { const v = Number(e.target.value); if (v >= 1 && v <= n) setPage(v) }} className="h-9 w-16 text-center" aria-label="Current page" />
            of {n || '-'}
          </label>
          <Button variant="outline" size="sm" aria-label="Next page" disabled={page >= n} onClick={() => setPage(page + 1)}><span className="hidden sm:inline">Next</span> <ChevronRight /></Button>
        </div>
      </DialogContent>
    </Dialog>
  )
}
