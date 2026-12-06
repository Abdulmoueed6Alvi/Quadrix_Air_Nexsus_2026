import { StrictMode } from 'react'
import { createRoot } from 'react-dom/client'
import { BrowserRouter } from 'react-router-dom'
import './index.css'
import App from './App.jsx'
import { AuthProvider } from '@/lib/auth'
import { PrefsProvider } from '@/lib/prefs'
import { Toaster } from '@/components/ui/sonner'
import { TooltipProvider } from '@/components/ui/tooltip'

createRoot(document.getElementById('root')).render(
  <StrictMode>
    <BrowserRouter>
      <PrefsProvider>
        <TooltipProvider delayDuration={300}>
          <AuthProvider>
            <App />
            <Toaster position="top-right" closeButton />
          </AuthProvider>
        </TooltipProvider>
      </PrefsProvider>
    </BrowserRouter>
  </StrictMode>,
)
