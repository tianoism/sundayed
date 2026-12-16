import React from 'react'
import ReactDOM from 'react-dom/client'
import { HashRouter } from 'react-router-dom'
import App from './App'
import { AuthProvider } from './lib/AuthContext'
import AppErrorBoundary from './components/AppErrorBoundary'
import { supabase } from './supabase'
import { applyDisplayPreferences } from './lib/display'
import { appHashUrl } from './lib/urls'
import { parseAuthCallback } from './lib/authCallback'
import './styles.css'
import '@fontsource-variable/dm-sans'
import '@fontsource-variable/playfair-display/wght.css'
import '@fontsource-variable/playfair-display/wght-italic.css'

// Apply saved display preferences before the first app render.
applyDisplayPreferences()

async function start() {
  // Consume Supabase callback parameters before HashRouter interprets the URL hash as a route.
  const url = new URL(window.location.href)
  const callback = parseAuthCallback(url.href)
  const { code, accessToken, refreshToken, recoveryReturn, confirmedReturn } = callback
  if (recoveryReturn) sessionStorage.setItem('sundayed:password-recovery', 'true')
  if (confirmedReturn) sessionStorage.setItem('sundayed:email-confirmed', 'true')
  try {
    if (supabase && code) {
      const { error } = await supabase.auth.exchangeCodeForSession(code)
      if (error) throw error
    } else if (supabase && accessToken && refreshToken) {
      const { error } = await supabase.auth.setSession({ access_token: accessToken, refresh_token: refreshToken })
      if (error) throw error
    }
  } catch {
    // Render the app even when a confirmation link is expired or malformed.
    sessionStorage.setItem('sundayed:auth-callback-error', 'The confirmation link may have expired. Please sign in or request a new link.')
  }
  if (callback.hasAuthResult) history.replaceState(null, '', appHashUrl(callback.destination))

  ReactDOM.createRoot(document.getElementById('root')!).render(
    <React.StrictMode><AppErrorBoundary><HashRouter><AuthProvider><App /></AuthProvider></HashRouter></AppErrorBoundary></React.StrictMode>,
  )
}

void start()
