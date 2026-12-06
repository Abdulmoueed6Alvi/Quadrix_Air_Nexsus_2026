import { Accessibility, RotateCcw } from 'lucide-react'
import { cn } from 'cn'
import { usePrefs } from '@/lib/prefs'
import { Button } from '@/components/ui/button'
import { Popover, PopoverContent, PopoverTrigger } from '@/components/ui/popover'
import { Switch } from '@/components/ui/switch'
import { Tooltip, TooltipContent, TooltipTrigger } from '@/components/ui/tooltip'

const SIZES = [[90, 'A-', 'Smaller text'], [100, 'A', 'Default text size'], [112.5, 'A+', 'Larger text'], [125, 'A++', 'Largest text']]

// small settings popover: text size, high contrast, reduce motion (neumorphic controls)
export default function A11yPanel() {
  const { t, fontScale, setFontScale, highContrast, setHighContrast, reduceMotion, setReduceMotion } = usePrefs()
  return (
    <Popover>
      <Tooltip><TooltipTrigger asChild>
        <PopoverTrigger asChild><Button variant="ghost" size="icon" aria-label={t('header.a11y')}><Accessibility /></Button></PopoverTrigger>
      </TooltipTrigger><TooltipContent>{t('header.a11y')}</TooltipContent></Tooltip>
      <PopoverContent align="end" className="w-72 space-y-4 p-4">
        <div className="flex items-center justify-between">
          <p className="font-semibold">{t('a11y.title')}</p>
          <Button variant="ghost" size="sm" onClick={() => { setFontScale(100); setHighContrast(false); setReduceMotion(false) }}><RotateCcw /> {t('a11y.reset')}</Button>
        </div>
        <div>
          <p className="mb-2 text-sm font-medium">{t('a11y.text')}</p>
          <div className="neu-in flex gap-1 p-1" role="radiogroup" aria-label={t('a11y.text')}>
            {SIZES.map(([v, label, aria]) => (
              <button key={v} role="radio" aria-checked={fontScale === v} aria-label={aria} onClick={() => setFontScale(v)}
                className={cn('h-10 flex-1 rounded-full text-sm font-semibold transition-all duration-200', fontScale === v ? 'neu text-primary' : 'text-muted-foreground hover:text-foreground')}>
                {label}
              </button>
            ))}
          </div>
        </div>
        <label className="neu flex items-center justify-between gap-3 p-3 text-sm font-medium">{t('a11y.contrast')}<Switch checked={highContrast} onCheckedChange={setHighContrast} /></label>
        <label className="neu flex items-center justify-between gap-3 p-3 text-sm font-medium">{t('a11y.motion')}<Switch checked={reduceMotion} onCheckedChange={setReduceMotion} /></label>
        <p className="text-xs text-muted-foreground">Saved on this device.</p>
      </PopoverContent>
    </Popover>
  )
}
