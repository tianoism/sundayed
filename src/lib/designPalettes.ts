export type PaletteId = 'forest' | 'ocean' | 'plum' | 'rose' | 'amber' | 'slate'

export const designPalettes: Record<PaletteId, { light: PaletteColors; dark: PaletteColors }> = {
  forest: {
    light: { surface: '#ffffff', text: '#25372e', muted: '#536258', accent: '#254e3b', accentContrast: '#ffffff', border: '#8a958d', focus: '#254e3b' },
    dark: { surface: '#202a24', text: '#f0f5f0', muted: '#c4d0c7', accent: '#36724f', accentContrast: '#ffffff', border: '#78867d', focus: '#91d3a3' },
  },
  ocean: {
    light: { surface: '#ffffff', text: '#25372e', muted: '#536258', accent: '#075d87', accentContrast: '#ffffff', border: '#8a958d', focus: '#075d87' },
    dark: { surface: '#202a24', text: '#f0f5f0', muted: '#c4d0c7', accent: '#287bb0', accentContrast: '#ffffff', border: '#78867d', focus: '#8bc9ef' },
  },
  plum: {
    light: { surface: '#ffffff', text: '#25372e', muted: '#536258', accent: '#6f3b82', accentContrast: '#ffffff', border: '#8a958d', focus: '#6f3b82' },
    dark: { surface: '#202a24', text: '#f0f5f0', muted: '#c4d0c7', accent: '#8956a2', accentContrast: '#ffffff', border: '#78867d', focus: '#d7a9ee' },
  },
  rose: {
    light: { surface: '#ffffff', text: '#25372e', muted: '#536258', accent: '#9e344c', accentContrast: '#ffffff', border: '#8a958d', focus: '#9e344c' },
    dark: { surface: '#202a24', text: '#f0f5f0', muted: '#c4d0c7', accent: '#a23e59', accentContrast: '#ffffff', border: '#78867d', focus: '#f09ab0' },
  },
  amber: {
    light: { surface: '#ffffff', text: '#25372e', muted: '#536258', accent: '#8c5700', accentContrast: '#ffffff', border: '#8a958d', focus: '#8c5700' },
    dark: { surface: '#202a24', text: '#f0f5f0', muted: '#c4d0c7', accent: '#805000', accentContrast: '#ffffff', border: '#78867d', focus: '#f3c771' },
  },
  slate: {
    light: { surface: '#ffffff', text: '#25372e', muted: '#536258', accent: '#485a70', accentContrast: '#ffffff', border: '#8a958d', focus: '#485a70' },
    dark: { surface: '#202a24', text: '#f0f5f0', muted: '#c4d0c7', accent: '#4c6076', accentContrast: '#ffffff', border: '#78867d', focus: '#b1c6dc' },
  },
}

export type PaletteColors = { surface: string; text: string; muted: string; accent: string; accentContrast: string; border: string; focus: string }

export function contrastRatio(first: string, second: string) {
  const luminance = (hex: string) => {
    const values = hex.replace('#', '').match(/.{2}/g)!.map((value) => parseInt(value, 16) / 255)
    const [r, g, b] = values.map((value) => value <= 0.04045 ? value / 12.92 : ((value + 0.055) / 1.055) ** 2.4)
    return 0.2126 * r + 0.7152 * g + 0.0722 * b
  }
  const [lighter, darker] = [luminance(first), luminance(second)].sort((a, b) => b - a)
  return (lighter + 0.05) / (darker + 0.05)
}
