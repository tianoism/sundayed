export type DisplayTheme = 'system' | 'light' | 'dark'
export type DisplaySize = 'standard' | 'large' | 'extra-large'
export type AccentPalette = 'forest' | 'ocean' | 'plum' | 'rose' | 'amber' | 'slate'
export type DisplayDensity = 'comfortable' | 'compact'

export type DisplayPreferences = {
  theme: DisplayTheme
  size: DisplaySize
  accent: AccentPalette
  density: DisplayDensity
}

const keys = {
  theme: 'sundayed:display-theme',
  size: 'sundayed:display-size',
  accent: 'sundayed:display-accent',
  density: 'sundayed:display-density',
} as const

const defaults: DisplayPreferences = { theme: 'system', size: 'standard', accent: 'forest', density: 'comfortable' }
const choices = {
  theme: ['system', 'light', 'dark'],
  size: ['standard', 'large', 'extra-large'],
  accent: ['forest', 'ocean', 'plum', 'rose', 'amber', 'slate'],
  density: ['comfortable', 'compact'],
} as const

export function displayPreferences(): DisplayPreferences {
  try {
    return {
      theme: readChoice('theme'),
      size: readChoice('size'),
      accent: readChoice('accent'),
      density: readChoice('density'),
    }
  } catch { return { ...defaults } }
}

function readChoice<Key extends keyof DisplayPreferences>(key: Key): DisplayPreferences[Key] {
  const saved = localStorage.getItem(keys[key])
  return choices[key].includes(saved as never) ? saved as DisplayPreferences[Key] : defaults[key]
}

export function applyDisplayPreferences(preferences = displayPreferences()) {
  const root = document.documentElement
  const dark = preferences.theme === 'dark' || (preferences.theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  root.dataset.theme = dark ? 'dark' : 'light'
  root.dataset.textSize = preferences.size
  root.dataset.accent = preferences.accent
  root.dataset.density = preferences.density
}

export function saveDisplayPreferences(preferences: DisplayPreferences) {
  try {
    for (const key of Object.keys(keys) as (keyof DisplayPreferences)[]) localStorage.setItem(keys[key], preferences[key])
  } catch { /* Preferences still preview for this page load. */ }
  applyDisplayPreferences(preferences)
}

export function resetDisplayPreferences() {
  saveDisplayPreferences({ ...defaults })
  return { ...defaults }
}

export const defaultDisplayPreferences = defaults
