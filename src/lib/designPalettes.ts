export type PaletteId = 'forest' | 'ocean' | 'indigo' | 'mulberry' | 'clay' | 'graphite'
type Pair = { accent: string; hover: string; contrast: string; soft: string; accentText: string; focus: string }
type ThemePalette = Pair & { surface: string; text: string; muted: string; border: string }
const lightBase = { surface: '#ffffff', text: '#25372e', muted: '#536258', border: '#8a958d' }
const darkBase = { surface: 'oklch(18% .005 260)', text: '#ededee', muted: '#b4b4b8', border: '#66666b' }
const palettes: Record<PaletteId, { light: Pair; dark: Pair }> = {
  forest: { light: { accent: '#254e3b', hover: '#1c3e2e', contrast: '#ffffff', soft: '#e8f0e8', accentText: '#254e3b', focus: '#254e3b' }, dark: { accent: 'oklch(76% .08 150)', hover: 'oklch(82% .075 150)', contrast: '#171817', soft: 'rgb(255 255 255 / 10%)', accentText: '#d7e8d9', focus: 'oklch(78% .07 150)' } },
  ocean: { light: { accent: 'oklch(42% .08 205)', hover: 'oklch(36% .075 205)', contrast: '#fff', soft: 'oklch(95% .018 205)', accentText: 'oklch(37% .07 205)', focus: 'oklch(42% .08 205)' }, dark: { accent: 'oklch(76% .08 205)', hover: 'oklch(82% .075 205)', contrast: '#171817', soft: 'rgb(255 255 255 / 10%)', accentText: 'oklch(76% .08 205)', focus: 'oklch(78% .07 205)' } },
  indigo: { light: { accent: 'oklch(42% .08 275)', hover: 'oklch(36% .075 275)', contrast: '#fff', soft: 'oklch(95% .018 275)', accentText: 'oklch(37% .07 275)', focus: 'oklch(42% .08 275)' }, dark: { accent: 'oklch(76% .08 275)', hover: 'oklch(82% .075 275)', contrast: '#171817', soft: 'rgb(255 255 255 / 10%)', accentText: 'oklch(76% .08 275)', focus: 'oklch(78% .07 275)' } },
  mulberry: { light: { accent: 'oklch(42% .08 350)', hover: 'oklch(36% .075 350)', contrast: '#fff', soft: 'oklch(95% .018 350)', accentText: 'oklch(37% .07 350)', focus: 'oklch(42% .08 350)' }, dark: { accent: 'oklch(76% .08 350)', hover: 'oklch(82% .075 350)', contrast: '#171817', soft: 'rgb(255 255 255 / 10%)', accentText: 'oklch(76% .08 350)', focus: 'oklch(78% .07 350)' } },
  clay: { light: { accent: 'oklch(42% .08 38)', hover: 'oklch(36% .075 38)', contrast: '#fff', soft: 'oklch(95% .018 38)', accentText: 'oklch(37% .07 38)', focus: 'oklch(42% .08 38)' }, dark: { accent: 'oklch(76% .08 38)', hover: 'oklch(82% .075 38)', contrast: '#171817', soft: 'rgb(255 255 255 / 10%)', accentText: 'oklch(76% .08 38)', focus: 'oklch(78% .07 38)' } },
  graphite: { light: { accent: 'oklch(42% .035 250)', hover: 'oklch(36% .03 250)', contrast: '#fff', soft: 'oklch(95% .008 250)', accentText: 'oklch(37% .03 250)', focus: 'oklch(42% .035 250)' }, dark: { accent: 'oklch(76% .035 250)', hover: 'oklch(82% .03 250)', contrast: '#171817', soft: 'rgb(255 255 255 / 10%)', accentText: 'oklch(76% .035 250)', focus: 'oklch(78% .03 250)' } },
}
export const designPalettes = Object.fromEntries(Object.entries(palettes).map(([key, themes]) => [key, { light: { ...lightBase, ...themes.light }, dark: { ...darkBase, ...themes.dark } }])) as Record<PaletteId, { light: ThemePalette; dark: ThemePalette }>
export type PaletteColors = ThemePalette
export function contrastRatio(first: string, second: string) {
  const luminance = (input: string) => {
    const hex = input.slice(1)
    const normalized = hex.length === 3 ? [...hex].map((v) => v + v).join('') : hex
    const rgb = input.startsWith('oklch(') ? oklchToRgb(input) : normalized.match(/.{2}/g)!.map((v) => parseInt(v, 16) / 255)
    const linear = rgb.map((v) => v <= .04045 ? v / 12.92 : ((v + .055) / 1.055) ** 2.4)
    return .2126 * linear[0] + .7152 * linear[1] + .0722 * linear[2]
  }
  const values = [luminance(first), luminance(second)].sort((a,b) => b-a)
  return (values[0] + .05) / (values[1] + .05)
}
function oklchToRgb(value: string) {
  const [, ls, cs, hs] = value.match(/oklch\(([\d.]+)%\s+([\d.]+)\s+([\d.]+)/)!
  const L=+ls/100, C=+cs, h=(+hs*Math.PI)/180, a=C*Math.cos(h), b=C*Math.sin(h)
  const l=(L+.3963377774*a+.2158037573*b)**3, m=(L-.1055613458*a-.0638541728*b)**3, s=(L-.0894841775*a-1.291485548*b)**3
  const linear=[4.0767416621*l-3.3077115913*m+.2309699292*s,-1.2684380046*l+2.6097574011*m-.3413193965*s,-.0041960863*l-.7034186147*m+1.707614701*s]
  return linear.map(v=>{const srgb=v<=.0031308?12.92*v:1.055*Math.max(0,v)**(1/2.4)-.055; return Math.max(0,Math.min(1,srgb))})
}
