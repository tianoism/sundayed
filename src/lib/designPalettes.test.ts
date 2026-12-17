import { describe, expect, it } from 'vitest'
import { contrastRatio, designPalettes } from './designPalettes'

describe('design palette accessibility contrast', () => {
  for (const [name, themes] of Object.entries(designPalettes)) {
    for (const [themeName, palette] of Object.entries(themes)) {
      it(`${name} ${themeName} meets text and interface contrast`, () => {
        const dark = themeName === 'dark'
        const raised = dark ? 'oklch(22% .005 260)' : '#f8faf7'
        const hover = dark ? 'oklch(26% .005 260)' : '#e9ede8'
        const danger = dark ? '#f0a29b' : '#9d3028'
        const dangerSoft = dark ? '#352322' : '#fbe9e6'
        expect(contrastRatio(palette.text, palette.surface), 'text on surface').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.muted, palette.surface), 'muted text on surface').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.contrast, palette.accent), 'accent text on accent').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.accentText, palette.surface), 'accent text link').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.border, palette.surface), 'border against surface').toBeGreaterThanOrEqual(3)
        expect(contrastRatio(palette.focus, palette.surface), 'focus ring against surface').toBeGreaterThanOrEqual(3)
        // Every neutral variant (secondary, ghost, icon, and menu item) uses the same paired state colors.
        for (const [state, stateSurface] of [['hover', hover], ['active', hover], ['disabled', raised], ['focus-visible', palette.surface]] as const) {
          const foreground = state === 'disabled' ? palette.muted : palette.text
          expect(contrastRatio(foreground, stateSurface), `secondary/ghost/icon/menu ${state} text`).toBeGreaterThanOrEqual(4.5)
          expect(contrastRatio(palette.border, stateSurface), `secondary/ghost/icon/menu ${state} border`).toBeGreaterThanOrEqual(3)
          expect(contrastRatio(state === 'focus-visible' ? palette.focus : palette.border, stateSurface), `secondary/ghost/icon/menu ${state} icon or ring`).toBeGreaterThanOrEqual(3)
        }
        // Primary hover and active keep accent foreground paired with accent surfaces; disabled controls return to neutral.
        for (const [state, stateSurface, foreground] of [
          ['hover', palette.hover, palette.contrast], ['active', palette.hover, palette.contrast], ['disabled', raised, palette.muted], ['focus-visible', palette.accent, palette.contrast],
        ] as const) {
          expect(contrastRatio(foreground, stateSurface), `primary ${state} text`).toBeGreaterThanOrEqual(4.5)
          expect(contrastRatio(state === 'disabled' ? palette.border : palette.focus, state === 'disabled' ? raised : palette.surface), `primary ${state} border or ring`).toBeGreaterThanOrEqual(3)
        }
        // Danger hover and active use soft danger; disabled returns to neutral.
        for (const [state, stateSurface, foreground] of [
          ['hover', dangerSoft, danger], ['active', dangerSoft, danger], ['disabled', raised, palette.muted], ['focus-visible', palette.surface, danger],
        ] as const) {
          expect(contrastRatio(foreground, stateSurface), `danger ${state} text`).toBeGreaterThanOrEqual(4.5)
          expect(contrastRatio(state === 'disabled' ? palette.border : state === 'focus-visible' ? palette.focus : danger, state === 'disabled' ? raised : palette.surface), `danger ${state} border or icon`).toBeGreaterThanOrEqual(3)
        }
      })
    }
  }
})
