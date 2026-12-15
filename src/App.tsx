import { useEffect, useState, type FormEvent } from 'react'
import { Link, Navigate, Route, Routes, useNavigate } from 'react-router-dom'
import type { Session } from '@supabase/supabase-js'
import { supabase } from './supabase'

function App() {
  const [session, setSession] = useState<Session | null>(null)
  const [loading, setLoading] = useState(true)
  const configured = Boolean(supabase)

  useEffect(() => {
    if (!supabase) {
      setLoading(false)
      return
    }

    let active = true
    supabase.auth.getSession().then(({ data }) => {
      if (active) {
        setSession(data.session)
        setLoading(false)
      }
    })

    const { data: listener } = supabase.auth.onAuthStateChange((_event, nextSession) => {
      setSession(nextSession)
      setLoading(false)
    })

    return () => {
      active = false
      listener.subscription.unsubscribe()
    }
  }, [])

  if (loading) {
    return <main className="center-screen"><p className="muted">Loading Sundayed…</p></main>
  }

  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="brand" to={session ? '/' : '/login'} aria-label="Sundayed home">
          <span className="brand-mark" aria-hidden="true">s</span>
          <span>sundayed</span>
        </Link>
        <span className="topbar-note">A little more in sync</span>
      </header>

      {!configured && <div className="setup-alert" role="alert">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment, then restart the app.</div>}

      <Routes>
        <Route path="/login" element={session ? <Navigate to="/" replace /> : <AuthPage mode="login" enabled={configured} />} />
        <Route path="/signup" element={session ? <Navigate to="/" replace /> : <AuthPage mode="signup" enabled={configured} />} />
        <Route path="/" element={session ? <HomePage email={session.user.email ?? 'No email on account'} /> : <Navigate to="/login" replace />} />
        <Route path="*" element={<Navigate to={session ? '/' : '/login'} replace />} />
      </Routes>
    </main>
  )
}

function AuthPage({ mode, enabled }: { mode: 'login' | 'signup'; enabled: boolean }) {
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState('')
  const [notice, setNotice] = useState('')
  const [submitting, setSubmitting] = useState(false)
  const isSignup = mode === 'signup'

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    if (!supabase) return

    setSubmitting(true)
    const result = isSignup
      ? await supabase.auth.signUp({ email, password })
      : await supabase.auth.signInWithPassword({ email, password })
    setSubmitting(false)

    if (result.error) {
      setError(result.error.message)
      return
    }
    if (isSignup && !result.data.session) {
      setNotice('Check your email to confirm your account, then come back to log in.')
    }
  }

  return (
    <section className="auth-layout">
      <div className="welcome-panel">
        <div className="eyebrow"><span className="eyebrow-dot" /> YOUR SUNDAY, IN SYNC</div>
        <h1>Make room for<br /><em>what matters.</em></h1>
        <p className="welcome-copy">A calmer way to stay connected with your church community.</p>
        <div className="sun-doodle" aria-hidden="true">
          <span className="sun-core" />
          <span className="sun-ray ray-one" /><span className="sun-ray ray-two" />
          <span className="sun-ray ray-three" /><span className="sun-ray ray-four" />
          <span className="sun-ray ray-five" /><span className="sun-ray ray-six" />
        </div>
        <span className="panel-caption">A little more in sync, every Sunday.</span>
      </div>

      <div className="form-panel">
        <div className="form-heading">
          <span className="mobile-brand"><span className="brand-mark">s</span> sundayed</span>
          <h2>{isSignup ? 'Create your account' : 'Welcome back'}</h2>
          <p>{isSignup ? 'Start with your email and a password.' : 'Sign in to pick up where you left off.'}</p>
        </div>

        <form className="auth-form" onSubmit={handleSubmit}>
          <label htmlFor={`${mode}-email`}>Email address</label>
          <input id={`${mode}-email`} type="email" autoComplete="email" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />

          <label htmlFor={`${mode}-password`}>Password</label>
          <input id={`${mode}-password`} type="password" autoComplete={isSignup ? 'new-password' : 'current-password'} placeholder="At least 6 characters" minLength={6} value={password} onChange={(event) => setPassword(event.target.value)} required />

          {error && <p className="message error" role="alert">{error}</p>}
          {notice && <p className="message success" role="status">{notice}</p>}

          <button className="primary-button" type="submit" disabled={!enabled || submitting}>
            {submitting ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}
            <span aria-hidden="true">→</span>
          </button>
        </form>

        <p className="switch-mode">
          {isSignup ? 'Already have an account?' : 'New to Sundayed?'}{' '}
          <Link to={isSignup ? '/login' : '/signup'}>{isSignup ? 'Sign in' : 'Create an account'}</Link>
        </p>
        <div className="privacy-note"><span aria-hidden="true">✳</span> A quieter corner of the internet, just for your community.</div>
      </div>
    </section>
  )
}

function HomePage({ email }: { email: string }) {
  const navigate = useNavigate()
  const [error, setError] = useState('')
  const [submitting, setSubmitting] = useState(false)

  async function logOut() {
    if (!supabase) return
    setSubmitting(true)
    const { error: signOutError } = await supabase.auth.signOut()
    setSubmitting(false)
    if (signOutError) {
      setError(signOutError.message)
      return
    }
    navigate('/login', { replace: true })
  }

  return (
    <section className="home-card">
      <div className="home-icon" aria-hidden="true">✳</div>
      <p className="eyebrow">YOU’RE SIGNED IN</p>
      <h1>Good to see you.</h1>
      <p className="home-email">{email}</p>
      {error && <p className="message error" role="alert">{error}</p>}
      <button className="secondary-button" type="button" onClick={logOut} disabled={submitting}>
        {submitting ? 'Signing out…' : 'Log out'}
      </button>
    </section>
  )
}

export default App
