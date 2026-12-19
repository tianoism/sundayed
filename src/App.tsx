import { useEffect, useRef, useState, type FormEvent, type InputHTMLAttributes } from 'react'
import { Link, Navigate, Outlet, Route, Routes, useLocation, useNavigate, useParams } from 'react-router-dom'
import { acceptInvite, createChurch, requestPasswordReset, signIn, signInWithGoogle, signOut, signUp, updatePassword } from './lib/api'
import { errorMessage, useAuth } from './lib/AuthContext'
import LoadingIndicator from './components/LoadingIndicator'
import StructurePage from './components/StructurePage'
import TeamPage from './components/TeamPage'
import VolunteersPage from './components/VolunteersPage'
import SchedulePage from './components/SchedulePage'
import EventAssignmentsPage from './components/EventAssignmentsPage'
import ScheduleImagePage from './components/ScheduleImagePage'
import BackupPage from './components/BackupPage'
import { supabase } from './supabase'
import DisplayMenu from './components/DisplayMenu'
import { Badge, Button, DirectionalIcon, FormField, IconButton, StandardIcon } from './components/ui'

function App() {
  const { authLoading, user, membership, passwordRecovery } = useAuth()
  const location = useLocation()

  useEffect(() => {
    document.title = pageTitle(location.pathname, passwordRecovery, Boolean(user), Boolean(membership))
  }, [location.pathname, passwordRecovery, user, membership])

  if (authLoading) return <main className="center-screen"><LoadingIndicator label="Loading Sundayed" /></main>
  if (passwordRecovery) return <ResetPasswordPage />

  if (user) {
    const pendingInvite = takePendingInviteReturn()
    if (pendingInvite) return <Navigate to={pendingInvite} replace />
  }

  return (
    <Routes>
      <Route element={<PublicFrame />}>
        <Route path="/login" element={<AuthPage mode="login" enabled={Boolean(supabase)} />} />
        <Route path="/signup" element={<AuthPage mode="signup" enabled={Boolean(supabase)} />} />
        <Route path="/forgot-password" element={<ForgotPasswordPage enabled={Boolean(supabase)} />} />
        <Route path="/join/:token" element={<JoinPage />} />
      </Route>
      <Route path="/" element={<MemberArea />}>
        <Route index element={<Navigate to="/schedule" replace />} />
        <Route path="schedule" element={<SchedulePage />} />
        <Route path="schedule/event/:id" element={<EventAssignmentsPage />} />
        <Route path="schedule/image" element={<ScheduleImagePage />} />
        <Route path="backup" element={<BackupPage />} />
        <Route path="people" element={<VolunteersPage />} />
        <Route path="volunteers" element={<Navigate to="/people" replace />} />
        <Route path="structure" element={<StructurePage />} />
        <Route path="team" element={<TeamPage />} />
      </Route>
      <Route path="*" element={<Navigate to={user ? '/' : '/login'} replace />} />
    </Routes>
  )
}

function pageTitle(pathname: string, recovering: boolean, signedIn: boolean, hasMembership: boolean) {
  if (recovering) return 'Set a new password · Sundayed'
  if (pathname === '/' && signedIn && !hasMembership) return 'Get started · Sundayed'
  if (pathname === '/schedule') return 'Schedule · Sundayed'
  if (pathname.startsWith('/schedule/event/')) return 'Event assignments · Sundayed'
  if (pathname === '/schedule/image') return 'Schedule image · Sundayed'
  if (pathname === '/people' || pathname === '/volunteers') return 'People · Sundayed'
  if (pathname === '/structure') return 'Structure · Sundayed'
  if (pathname === '/team') return 'Team · Sundayed'
  if (pathname === '/backup') return 'Backup · Sundayed'
  if (pathname === '/signup') return 'Sign up · Sundayed'
  if (pathname === '/forgot-password') return 'Reset password · Sundayed'
  if (pathname.startsWith('/join/')) return 'Join your church · Sundayed'
  return 'Sign in · Sundayed'
}

function PublicFrame() {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="brand" to="/login" aria-label="Sundayed home">
          <span className="brand-mark" aria-hidden="true">s</span><span>sundayed</span>
        </Link>
        <div className="public-header-tools"><span className="topbar-note">A little more in sync</span><DisplayMenu /></div>
      </header>
      {!supabase && <div className="setup-alert" role="alert">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment, then restart the app.</div>}
      <Outlet />
  function PublicFrame() {
  return (
    <main className="page-shell">
      <header className="topbar">
        <Link className="brand" to="/login" aria-label="Sundayed home">
          <span className="brand-mark" aria-hidden="true">s</span><span>sundayed</span>
        </Link>
        <div className="public-header-tools"><span className="topbar-note">A little more in sync</span><DisplayMenu /></div>
      </header>
      {!supabase && <div className="setup-alert" role="alert">Add VITE_SUPABASE_URL and VITE_SUPABASE_ANON_KEY to your environment, then restart the app.</div>}
      <Outlet />
      <AppCredits />
    </main>
  )
}

function AuthPage({ mode, enabled }: { mode: 'login' | 'signup'; enabled: boolean }) {
  const { user } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const [email, setEmail] = useState('')
  const [password, setPassword] = useState('')
  const [error, setError] = useState(() => {
    const message = window.sessionStorage.getItem('sundayed:auth-callback-error') ?? ''
    window.sessionStorage.removeItem('sundayed:auth-callback-error')
    return message
  })
  const [notice, setNotice] = useState(() => {
    const confirmed = location.search.includes('confirmed=1') || window.sessionStorage.getItem('sundayed:email-confirmed') === 'true'
    window.sessionStorage.removeItem('sundayed:email-confirmed')
    return confirmed ? 'Email confirmed. You can now log in.' : ''
  })
  const [submitting, setSubmitting] = useState(false)
  const isSignup = mode === 'signup'
  const returnTo = getReturnPath(location.state) ?? '/'

  if (user) return <Navigate to={returnTo} replace />

  async function handleSubmit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setNotice('')
    setSubmitting(true)
    try {
      if (isSignup && returnTo.startsWith('/join/')) savePendingInviteReturn(returnTo)
      const result = isSignup ? await signUp(email, password) : await signIn(email, password)
      if (isSignup && !result.session) {
        setNotice('Check your email to confirm your account, then come back to sign in.')
      } else {
        navigate(returnTo, { replace: true })
      }
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setSubmitting(false)
    }
  }

  async function handleGoogleSignIn() {
    setError('')
    setNotice('')
    if (!enabled) {
      setError('Google sign-in is not available in demo mode.')
      return
    }
    setSubmitting(true)
    try {
      if (returnTo.startsWith('/join/')) savePendingInviteReturn(returnTo)
      await signInWithGoogle()
    } catch (submitError) {
      setError(errorMessage(submitError))
      setSubmitting(false)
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
          <FormField label="Email address" htmlFor={`${mode}-email`}><input id={`${mode}-email`} type="email" autoComplete="off" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required /></FormField>
          <FormField label="Password" htmlFor={`${mode}-password`} hint={isSignup ? 'Use at least 8 characters.' : undefined}><PasswordInput id={`${mode}-password`} autoComplete={isSignup ? 'new-password' : 'current-password'} placeholder={isSignup ? 'At least 8 characters' : 'Enter your password'} minLength={isSignup ? 8 : undefined} value={password} onChange={(event) => setPassword(event.target.value)} required /></FormField>
          {error && <p className="message error" role="alert">{error}</p>}
          {notice && <p className="message success" role="status">{notice}</p>}
          <Button className="primary-button" type="submit" disabled={!enabled || submitting}>
            {submitting ? 'Please wait…' : isSignup ? 'Create account' : 'Sign in'}<StandardIcon name="arrowRight" />
          </Button>
        </form>

        <div className="auth-divider" aria-hidden="true"><span>or</span></div>
        <Button
          className="secondary-button google-auth-button"
          type="button"
          onClick={handleGoogleSignIn}
          disabled={!enabled || submitting}
        >
          <svg width="18" height="18" viewBox="0 0 24 24" aria-hidden="true">
            <path fill="#4285F4" d="M22.56 12.25c0-.78-.07-1.53-.2-2.25H12v4.26h5.92c-.26 1.37-1.04 2.53-2.21 3.31v2.77h3.57c2.08-1.92 3.28-4.74 3.28-8.09z"/>
            <path fill="#34A853" d="M12 23c2.97 0 5.46-.98 7.28-2.66l-3.57-2.77c-.98.66-2.23 1.06-3.71 1.06-2.86 0-5.29-1.93-6.16-4.53H2.18v2.84C3.99 20.53 7.7 23 12 23z"/>
            <path fill="#FBBC05" d="M5.84 14.09c-.22-.66-.35-1.36-.35-2.09s.13-1.43.35-2.09V7.07H2.18C1.43 8.55 1 10.22 1 12s.43 3.45 1.18 4.93l3.66-2.84z"/>
            <path fill="#EA4335" d="M12 5.38c1.62 0 3.06.56 4.21 1.64l3.15-3.15C17.45 2.09 14.97 1 12 1 7.7 1 3.99 3.47 2.18 7.07l3.66 2.84c.87-2.6 3.3-4.53 6.16-4.53z"/>
          </svg>
          Continue with Google
        </Button>

        {!isSignup && <Link className="forgot-password-link" to="/forgot-password">Forgot password?</Link>}
        <p className="switch-mode">
          {isSignup ? 'Already have an account?' : 'New to Sundayed?'}{' '}
          <Link to={isSignup ? '/login' : '/signup'} state={location.state}>{isSignup ? 'Sign in' : 'Create an account'}</Link>
        </p>
        <div className="privacy-note"><StandardIcon name="sparkles" /> A quieter corner of the internet, just for your community.</div>
      </div>
    </section>
  )
}

function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false)
  const input = useRef<HTMLInputElement>(null)
  function toggle() {
    const field = input.current
    const start = field?.selectionStart ?? null
    const end = field?.selectionEnd ?? null
    setVisible((current) => !current)
    requestAnimationFrame(() => { if (field && start !== null && end !== null) { field.focus(); field.setSelectionRange(start, end) } })
  }
  return <span className="password-control"><input {...props} ref={input} type={visible ? 'text' : 'password'} /><button type="button" className="password-toggle" aria-pressed={visible} aria-label={visible ? 'Hide password' : 'Show password'} onClick={toggle}><span className="password-eye-icon" key={visible ? 'visible' : 'hidden'}><StandardIcon name={visible ? 'eyeOff' : 'eye'} /></span></button></span>
}

function ForgotPasswordPage({ enabled }: { enabled: boolean }) {
  const [email, setEmail] = useState('')
  const [submitted, setSubmitted] = useState(false)
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setBusy(true)
    try {
      await requestPasswordReset(email)
    } catch {
    } finally {
      setSubmitted(true)
      setBusy(false)
    }
  }

  return <section className="auth-layout recovery-layout"><div className="form-panel recovery-panel">
    <div className="form-heading"><span className="mobile-brand"><span className="brand-mark">s</span> sundayed</span><h2>Reset your password</h2><p>We’ll send a recovery link if an account matches.</p></div>
    {submitted ? <p className="message success recovery-neutral-message" role="status">If an account exists, an email was sent</p> : <form className="auth-form" onSubmit={submit}>
      <label htmlFor="recovery-email">Email address</label><input id="recovery-email" type="email" autoComplete="off" placeholder="you@example.com" value={email} onChange={(event) => setEmail(event.target.value)} required />
      <button className="primary-button" type="submit" disabled={!enabled || busy}>{busy ? 'Sending…' : 'Send recovery link'}<DirectionalIcon /></button>
    </form>}
    <p className="switch-mode"><Link to="/login">Back to sign in</Link></p>
  </div></section>
}

function ResetPasswordPage() {
  const navigate = useNavigate()
  const { clearPasswordRecovery } = useAuth()
  const [password, setPassword] = useState('')
  const [confirmation, setConfirmation] = useState('')
  const [error, setError] = useState('')
  const [busy, setBusy] = useState(false)

  async function submit(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    if (password.length < 8) { setError('Your password must be at least 8 characters.'); return }
    if (password !== confirmation) { setError('The passwords do not match.'); return }
    setBusy(true)
    try {
      await updatePassword(password)
      clearPasswordRecovery()
      navigate('/schedule', { replace: true })
    } catch (updateError) {
      setError(errorMessage(updateError))
    } finally {
      setBusy(false)
    }
  }

  return <main className="page-shell"><section className="home-card password-reset-card">
    <div className="home-icon"><StandardIcon name="sparkles" size={22} /></div><p className="eyebrow">ACCOUNT SECURITY</p><h1>Set a new password</h1><p className="home-email">Choose a password with at least 8 characters.</p>
    <form className="auth-form" onSubmit={submit}>
      <label htmlFor="new-password">New password</label><PasswordInput id="new-password" autoComplete="new-password" minLength={8} value={password} onChange={(event) => setPassword(event.target.value)} required />
      <label htmlFor="confirm-password">Confirm new password</label><PasswordInput id="confirm-password" autoComplete="new-password" minLength={8} value={confirmation} onChange={(event) => setConfirmation(event.target.value)} required />
      {error && <p className="message error" role="alert">{error}</p>}
      <button className="primary-button centered-button" type="submit" disabled={busy}>{busy ? 'Updating…' : 'Update password'}<DirectionalIcon /></button>
    </form>
  </section></main>
}

function MemberArea() {
  const { user, membership, church, role, membershipLoading, membershipError, refreshMembership } = useAuth()
  const location = useLocation()

  if (!user) return <Navigate to="/login" state={{ returnTo: location.pathname }} replace />
  if (membershipLoading) return <main className="center-screen"><LoadingIndicator label="Loading your church" /></main>
  if (membershipError) {
    return <main className="page-shell"><section className="home-card">
      <div className="home-icon"><StandardIcon name="sparkles" size={22} /></div>
      <p className="eyebrow">YOUR CHURCH</p><h1>We couldn’t load your church.</h1>
      <p className="message error" role="alert">{membershipError}</p>
      <button className="primary-button centered-button" type="button" onClick={() => void refreshMembership().catch(() => {})}>Try again</button>
    </section></main>
  }
  if (!membership || !church || !role) return <Onboarding />

  return <AppShell churchName={church.name} email={user.email ?? membership.email} role={role}><Outlet /></AppShell>
}

function Onboarding() {
  const { user, refreshMembership } = useAuth()
  const navigate = useNavigate()
  const [churchName, setChurchName] = useState('')
  const [inviteText, setInviteText] = useState('')
  const [pending, setPending] = useState<'church' | 'invite' | null>(null)
  const [signingOut, setSigningOut] = useState(false)
  const [error, setError] = useState('')

  async function leaveOnboarding() {
    setSigningOut(true)
    setError('')
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (signOutError) {
      setError(errorMessage(signOutError))
    } finally {
      setSigningOut(false)
    }
  }

  async function setupChurch(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    setPending('church')
    try {
      await createChurch(churchName.trim())
      const result = await refreshMembership()
      if (!result) throw new Error('The church was created, but its membership is not available yet. Please try again.')
      navigate('/schedule', { replace: true })
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setPending(null)
    }
  }

  async function joinWithInvite(event: FormEvent<HTMLFormElement>) {
    event.preventDefault()
    setError('')
    const token = extractUuid(inviteText)
    if (!token) {
      setError('Paste an invite link or a valid invite token.')
      return
    }
    setPending('invite')
    try {
      await acceptInvite(token)
      const result = await refreshMembership()
      if (!result) throw new Error('The invite was accepted, but your membership is not available yet. Please try again.')
      navigate('/schedule', { replace: true })
    } catch (submitError) {
      setError(errorMessage(submitError))
    } finally {
      setPending(null)
    }
  }

  return (
    <main className="onboarding-page">
      <header className="topbar onboarding-topbar">
        <Link className="brand" to="/" aria-label="Sundayed home"><span className="brand-mark" aria-hidden="true">s</span><span>sundayed</span></Link>
        <div className="onboarding-account"><span>{user?.email}</span><button className="logout-button" type="button" onClick={leaveOnboarding} disabled={signingOut}>{signingOut ? 'Logging out…' : 'Log out'}</button></div>
      </header>
      <div className="onboarding-wrap">
        <div className="onboarding-intro">
          <p className="eyebrow"><span className="eyebrow-dot" /> GETTING STARTED</p>
          <h1>Let’s find your<br /><em>church home.</em></h1>
          <p>Set up a new church or join your community with an invite.</p>
        </div>
        {error && <p className="message error onboarding-error" role="alert">{error}</p>}
        <div className="onboarding-options">
          <section className="onboarding-card">
            <div className="option-number">01</div>
            <h2>Set up your church</h2>
            <p>Create a home for your church community.</p>
            <form className="auth-form" onSubmit={setupChurch}>
              <label htmlFor="church-name">Church name</label>
              <input id="church-name" type="text" autoComplete="off" placeholder="e.g. Grace Community Church" value={churchName} onChange={(event) => setChurchName(event.target.value)} maxLength={120} required />
              <button className="primary-button" type="submit" disabled={pending !== null}>
                {pending === 'church' ? 'Setting up…' : 'Set up your church'}<DirectionalIcon />
              </button>
            </form>
          </section>
          <section className="onboarding-card">
            <div className="option-number">02</div>
            <h2>I have an invite</h2>
            <p>Paste the invite link or its token to join.</p>
            <form className="auth-form" onSubmit={joinWithInvite}>
              <label htmlFor="invite-link">Invite link or token</label>
              <input id="invite-link" type="text" autoComplete="off" placeholder="Paste invite link or token" value={inviteText} onChange={(event) => setInviteText(event.target.value)} required />
              <button className="secondary-button invite-button" type="submit" disabled={pending !== null}>
                {pending === 'invite' ? 'Joining…' : 'Join with invite'}<DirectionalIcon />
              </button>
            </form>
          </section>
        </div>
      </div>
    </main>
  )
}

function JoinPage() {
  const { token = '' } = useParams()
  const { user, refreshMembership } = useAuth()
  const location = useLocation()
  const navigate = useNavigate()
  const attempted = useRef(false)
  const [status, setStatus] = useState<'loading' | 'success' | 'error'>('loading')
  const [error, setError] = useState('')

  useEffect(() => {
    if (!user || attempted.current) return
    attempted.current = true
    takePendingInviteReturn()
    const inviteToken = extractUuid(token)
    if (!inviteToken) {
      setError('This invite link does not contain a valid token.')
      setStatus('error')
      return
    }

    acceptInvite(inviteToken)
      .then(async () => {
        await refreshMembership()
        setStatus('success')
      })
      .catch((acceptError: unknown) => {
        setError(errorMessage(acceptError))
        setStatus('error')
      })
  }, [user, token, refreshMembership])

  if (!user) return <Navigate to="/login" state={{ returnTo: location.pathname }} replace />

  return (
    <section className="home-card join-card">
      <div className="home-icon"><StandardIcon name="sparkles" size={22} /></div>
      {status === 'loading' && <><p className="eyebrow">JOINING YOUR COMMUNITY</p><h1>One moment…</h1><p className="home-email"><LoadingIndicator label="Checking your invite" /></p></>}
      {status === 'success' && <><p className="eyebrow">INVITE ACCEPTED</p><h1>Welcome in.</h1><p className="home-email">You’ve joined your church community.</p><button className="primary-button centered-button" onClick={() => navigate('/schedule', { replace: true })}>Go to your church<DirectionalIcon /></button></>}
      {status === 'error' && <><p className="eyebrow">INVITE NOT ACCEPTED</p><h1>We couldn’t join you.</h1><p className="message error" role="alert">{error}</p><Link className="text-link" to="/">Back to onboarding</Link></>}
    </section>
  )
}

function AppShell({ children, churchName, email, role }: { children: React.ReactNode; churchName: string; email: string; role: 'admin' | 'leader' }) {
  const [menuOpen, setMenuOpen] = useState(false)
  const [error, setError] = useState('')
  const [signingOut, setSigningOut] = useState(false)
  const navigate = useNavigate()
  const location = useLocation()

  async function handleSignOut() {
    setError('')
    setSigningOut(true)
    try {
      await signOut()
      navigate('/login', { replace: true })
    } catch (signOutError) {
      setError(errorMessage(signOutError))
    } finally {
      setSigningOut(false)
    }
  }

  const navItems = [
    { to: '/schedule', label: 'Schedule', icon: <StandardIcon name="schedule" /> },
    { to: '/people', label: 'People', icon: <StandardIcon name="users" /> },
    { to: '/structure', label: 'Structure', icon: <StandardIcon name="structure" /> },
    { to: '/team', label: 'Team', icon: <StandardIcon name="person" /> },
    ...(role === 'admin' ? [{ to: '/backup', label: 'Backup', icon: <StandardIcon name="download" /> }] : []),
  ]

  return (
    <div className="app-shell">
      <header className="shell-topbar">
        <Link className="brand" to="/schedule" aria-label="Sundayed Schedule"><span className="brand-mark" aria-hidden="true">s</span><span>sundayed</span></Link>
        <div className="shell-church"><span className="church-dot" />{churchName}</div>
        <div className="account-tools">
          <span className="account-email">{email}</span>
          <Badge className={`role-badge role-${role}`} tone={role === 'admin' ? 'warning' : 'accent'}>{role === 'admin' ? 'Admin' : 'Head'}</Badge>
          <Button className="logout-button" variant="secondary" type="button" onClick={handleSignOut} disabled={signingOut}>{signingOut ? 'Logging out…' : 'Log out'}</Button>
          <DisplayMenu />
        </div>
        <IconButton className="menu-toggle" label={menuOpen ? 'Close navigation' : 'Open navigation'} tooltip={menuOpen ? 'Close navigation' : 'Open navigation'} aria-expanded={menuOpen} onClick={() => setMenuOpen((open) => !open)}><StandardIcon name={menuOpen ? 'close' : 'menu'} /></IconButton>
      </header>
      {error && <p className="message error shell-error" role="alert">{error}</p>}
      <div className="shell-body">
        <aside className={`sidebar ${menuOpen ? 'sidebar-open' : ''}`}>
          <p className="sidebar-label">YOUR CHURCH</p>
          <nav aria-label="Main navigation">
            {navItems.map((item) => <Link key={item.to} className={`nav-link ${location.pathname === item.to ? 'nav-active' : ''}`} to={item.to} onClick={() => setMenuOpen(false)}><span className="nav-icon" aria-hidden="true">{item.icon}</span>{item.label}</Link>)}
          </nav>
          <div className="sidebar-bottom"><span className="sidebar-spark"><StandardIcon name="sparkles" size={20} /></span><span>A little more<br />in sync.</span></div>
        </aside>
        <main className="shell-content">{children}</main>
      </div>
    </div>
  )
}

function extractUuid(value: string) {
  const match = value.match(/[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}/i)
  return match?.[0] ?? null
}

function getReturnPath(state: unknown) {
  if (!state || typeof state !== 'object' || !('returnTo' in state)) return null
  const returnTo = (state as { returnTo?: unknown }).returnTo
  return typeof returnTo === 'string' && returnTo.startsWith('/') ? returnTo : null
}

const inviteReturnStorageKey = 'sundayed:pending-invite-return'

function savePendingInviteReturn(path: string) {
  if (!extractUuid(path)) return
  try { window.sessionStorage.setItem(inviteReturnStorageKey, path) } catch { }
}

function takePendingInviteReturn() {
  try {
    const path = window.sessionStorage.getItem(inviteReturnStorageKey)
    if (!path) return null
    window.sessionStorage.removeItem(inviteReturnStorageKey)
    const token = path.startsWith('/join/') ? extractUuid(path.slice('/join/'.length)) : null
    return token ? `/join/${token}` : null
  } catch {
    return null
  }
}

export default App
