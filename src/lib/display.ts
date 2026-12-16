export type DisplayTheme = 'system' | 'light' | 'dark'
export type DisplaySize = 'standard' | 'large' | 'extra-large'
const themeKey = 'sundayed:display-theme'
const sizeKey = 'sundayed:display-size'

export function displayPreferences() {
  try {
    return {
      theme: (localStorage.getItem(themeKey) as DisplayTheme | null) ?? 'system',
      size: (localStorage.getItem(sizeKey) as DisplaySize | null) ?? 'standard',
    }
  } catch { return { theme: 'system' as const, size: 'standard' as const } }
}

export function applyDisplayPreferences() {
  const { theme, size } = displayPreferences()
  const dark = theme === 'dark' || (theme === 'system' && window.matchMedia('(prefers-color-scheme: dark)').matches)
  document.documentElement.dataset.theme = dark ? 'dark' : 'light'
  document.documentElement.dataset.textSize = size
}

export function saveDisplayPreferences(theme: DisplayTheme, size: DisplaySize) {
  try { localStorage.setItem(themeKey, theme); localStorage.setItem(sizeKey, size) } catch { /* Preferences still preview for this page load. */ }
  applyDisplayPreferences()
}
