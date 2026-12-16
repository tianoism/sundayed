import { useEffect, useState } from 'react'
import { displayPreferences, saveDisplayPreferences, type DisplaySize, type DisplayTheme } from '../lib/display'

export default function DisplayMenu() {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(displayPreferences)
  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = () => { if (settings.theme === 'system') saveDisplayPreferences('system', settings.size) }
    media.addEventListener('change', updateSystemTheme)
    return () => media.removeEventListener('change', updateSystemTheme)
  }, [settings.theme, settings.size])
  function update(theme: DisplayTheme, size: DisplaySize) { setSettings({ theme, size }); saveDisplayPreferences(theme, size) }
  function reset() { update('system', 'standard') }
  return <div className="display-menu">
    <button className="display-trigger" type="button" aria-expanded={open} onClick={() => setOpen(!open)}>Display</button>
    {open && <section className="display-popover" aria-label="Display preferences">
      <label>Theme<select value={settings.theme} onChange={(e) => update(e.target.value as DisplayTheme, settings.size)}><option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option></select></label>
      <label>Text size<select value={settings.size} onChange={(e) => update(settings.theme, e.target.value as DisplaySize)}><option value="standard">Standard</option><option value="large">Large</option><option value="extra-large">Extra large</option></select></label>
      <button className="display-reset" type="button" onClick={reset}>Reset to default</button>
    </section>}
  </div>
}
