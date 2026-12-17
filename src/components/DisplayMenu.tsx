import { useEffect, useId, useRef, useState } from 'react'
import { displayPreferences, resetDisplayPreferences, saveDisplayPreferences, type AccentPalette, type DisplayPreferences, type DisplaySize, type DisplayTheme, type DisplayDensity } from '../lib/display'
import { Button, FormField, Select, StandardIcon } from './ui'

const accents: { id: AccentPalette; label: string }[] = [
  { id: 'forest', label: 'Forest' }, { id: 'ocean', label: 'Ocean' }, { id: 'indigo', label: 'Indigo' },
  { id: 'mulberry', label: 'Mulberry' }, { id: 'clay', label: 'Clay' }, { id: 'graphite', label: 'Graphite' },
]

export default function DisplayMenu() {
  const [open, setOpen] = useState(false)
  const [settings, setSettings] = useState(displayPreferences)
  const root = useRef<HTMLDivElement>(null)
  const trigger = useRef<HTMLButtonElement>(null)
  const panelId = useId()

  useEffect(() => {
    const media = window.matchMedia('(prefers-color-scheme: dark)')
    const updateSystemTheme = () => { if (settings.theme === 'system') saveDisplayPreferences(settings) }
    media.addEventListener('change', updateSystemTheme)
    return () => media.removeEventListener('change', updateSystemTheme)
  }, [settings])

  useEffect(() => {
    if (!open) return
    const onPointer = (event: PointerEvent) => { if (!root.current?.contains(event.target as Node)) setOpen(false) }
    const onKey = (event: KeyboardEvent) => { if (event.key === 'Escape') { setOpen(false); trigger.current?.focus() } }
    document.addEventListener('pointerdown', onPointer)
    document.addEventListener('keydown', onKey)
    return () => { document.removeEventListener('pointerdown', onPointer); document.removeEventListener('keydown', onKey) }
  }, [open])

  function update(next: DisplayPreferences) {
    setSettings(next)
    saveDisplayPreferences(next)
  }

  function change<Key extends keyof DisplayPreferences>(key: Key, value: DisplayPreferences[Key]) {
    update({ ...settings, [key]: value })
  }

  function reset() {
    const next = resetDisplayPreferences()
    setSettings(next)
  }

  return <div className="display-menu" ref={root}>
    <Button ref={trigger} className="display-trigger" variant="secondary" type="button" aria-expanded={open} aria-controls={panelId} onClick={() => setOpen((value) => !value)}>Display</Button>
    {open && <section className="display-popover ui-card" id={panelId} aria-label="Display preferences">
      <FormField label="Theme" htmlFor={`${panelId}-theme`}>
        <Select id={`${panelId}-theme`} value={settings.theme} onChange={(event) => change('theme', event.target.value as DisplayTheme)}>
          <option value="system">System</option><option value="light">Light</option><option value="dark">Dark</option>
        </Select>
      </FormField>
      <fieldset className="display-accent-field" role="radiogroup" aria-label="Accent color"><legend>Accent color</legend><div className="display-accent-swatches">
        {accents.map((accent) => <label key={accent.id} className={`display-accent-option palette-${accent.id}`} title={accent.label}>
          <input type="radio" name={`${panelId}-accent`} value={accent.id} checked={settings.accent === accent.id} onChange={() => change('accent', accent.id)} />
          <span className="display-accent-dot" aria-hidden="true">{settings.accent === accent.id && <StandardIcon name="check" size={16} />}</span>
          <span>{accent.label}</span>
        </label>)}
      </div></fieldset>
      <FormField label="Text size" htmlFor={`${panelId}-size`}>
        <Select id={`${panelId}-size`} value={settings.size} onChange={(event) => change('size', event.target.value as DisplaySize)}>
          <option value="standard">Standard</option><option value="large">Large</option><option value="extra-large">Extra large</option>
        </Select>
      </FormField>
      <FormField label="Density" htmlFor={`${panelId}-density`}>
        <Select id={`${panelId}-density`} value={settings.density} onChange={(event) => change('density', event.target.value as DisplayDensity)}>
          <option value="comfortable">Comfortable</option><option value="compact">Compact</option>
        </Select>
      </FormField>
      <div className="display-live-preview" aria-live="polite"><strong>Preview</strong><span>Schedule · Sundayed</span><Button variant="primary" size="small" type="button">Example button</Button></div>
      <Button variant="secondary" className="display-reset" type="button" onClick={reset}>Reset to default</Button>
    </section>}
  </div>
}
