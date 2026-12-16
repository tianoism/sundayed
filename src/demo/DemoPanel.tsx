import { useState } from 'react'
import { demoSelectRole, demoSignInAsAdmin, demoSignOut } from './client'

export default function DemoPanel() {
  const [open, setOpen] = useState(false)
  function choose(role: 'admin' | 'leader' | 'none') {
    demoSelectRole(role)
    if (role === 'none') window.location.hash = '#/'
    else if (window.location.hash.includes('/login') || window.location.hash.includes('/signup')) window.location.hash = '#/schedule'
  }
  function signOut() {
    demoSignOut()
    window.location.hash = '#/login'
  }

  return <aside className="demo-float" aria-label="Demo controls">
    <button type="button" className="demo-banner" onClick={() => setOpen((value) => !value)} aria-expanded={open}>DEMO DATA <span aria-hidden="true">{open ? '−' : '+'}</span></button>
    {open && <div className="demo-controls">
      <strong>View the app as</strong>
      <button type="button" onClick={() => choose('admin')}>Admin</button>
      <button type="button" onClick={() => choose('leader')}>Head · Worship Team &gt; Singers</button>
      <button type="button" onClick={() => choose('none')}>No membership · onboarding</button>
      <button type="button" onClick={signOut}>Signed out · login</button>
      <button type="button" onClick={() => { demoSignInAsAdmin(); window.location.hash = '#/schedule' }}>Sign in as Admin</button>
    </div>}
  </aside>
}
