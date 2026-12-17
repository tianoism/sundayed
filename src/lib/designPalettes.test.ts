import { describe, expect, it } from 'vitest'
import { contrastRatio, designPalettes } from './designPalettes'

describe('design palette accessibility contrast', () => {
  for (const [name, themes] of Object.entries(designPalettes)) {
    for (const [themeName, palette] of Object.entries(themes)) {
      it(`${name} ${themeName} meets text and interface contrast`, () => {
        expect(contrastRatio(palette.text, palette.surface), 'text on surface').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.muted, palette.surface), 'muted text on surface').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.contrast, palette.accent), 'accent text on accent').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.accentText, palette.surface), 'accent text link').toBeGreaterThanOrEqual(4.5)
        expect(contrastRatio(palette.border, palette.surface), 'border against surface').toBeGreaterThanOrEqual(3)
        expect(contrastRatio(palette.focus, palette.surface), 'focus ring against surface').toBeGreaterThanOrEqual(3)
      })
    }
  }
})
