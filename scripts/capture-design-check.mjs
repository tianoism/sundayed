import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const output = '.audit/screenshots'
const baseUrl = 'http://127.0.0.1:5173/sundayed/'
const widths = [360, 768, 1366, 1920]
const modes = ['light', 'dark']
const accents = ['forest', 'ocean', 'plum']
const densities = ['comfortable', 'compact']
const sizes = ['standard', 'extra-large']
const states = [
  ['login', '#/login', 'signed-out'], ['signup', '#/signup', 'signed-out'],
  ['schedule', '#/schedule', 'admin'], ['display-menu', '#/schedule', 'display'],
  ['structure', '#/structure', 'admin'], ['team', '#/team', 'admin'],
  ['volunteers', '#/volunteers', 'admin'], ['assignments', '#/schedule/event/00000000-0000-4000-8000-000000000500', 'admin'],
  ['schedule-image', '#/schedule/image?month=2026-12', 'admin'], ['backup', '#/backup', 'admin'],
]

await mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true })
const failures = []
for (const theme of modes) for (const accent of accents) for (const density of densities) for (const size of sizes) for (const width of widths) {
  const context = await browser.newContext({ viewport: { width, height: 850 }, deviceScaleFactor: 1 })
  await context.addInitScript((prefs) => {
    if (location.origin === 'null') return
    localStorage.setItem('sundayed:display-theme', prefs.theme)
    localStorage.setItem('sundayed:display-size', prefs.size)
    localStorage.setItem('sundayed:display-accent', prefs.accent)
    localStorage.setItem('sundayed:display-density', prefs.density)
  }, { theme, accent, density, size })
  const page = await context.newPage()
  page.setDefaultTimeout(7000)
  page.on('pageerror', (error) => failures.push(`${theme}/${accent}/${density}/${width}: ${error.message}`))
  for (const [name, route, mode] of states) {
    try {
      await page.goto(`${baseUrl}#/schedule`, { waitUntil: 'domcontentloaded' })
      await page.getByRole('button', { name: /DEMO DATA/ }).waitFor()
      await chooseMode(page, mode === 'signed-out' ? /Signed out/ : 'Admin')
      await page.goto(`${baseUrl}${route}`, { waitUntil: 'domcontentloaded' })
      await page.evaluate(() => window.scrollTo(0, 0))
      await page.waitForTimeout(80)
      if (mode === 'display') await page.getByRole('button', { name: 'Display' }).click()
      const filename = `design-${name}-${theme}-${accent}-${density}-${size}-${width}.png`
      await page.screenshot({ path: `${output}/${filename}` })
    } catch (error) {
      failures.push(`${theme}/${accent}/${density}/${width}/${name}: ${error.message}`)
    }
  }
  await context.close()
}
await browser.close()
console.log(`Saved ${states.length * modes.length * accents.length * densities.length * sizes.length * widths.length} design-check screenshots under ${output}`)
if (failures.length) { console.error(failures.join('\n')); process.exitCode = 1 }

async function chooseMode(page, mode) {
  const panel = page.getByRole('button', { name: /DEMO DATA/ })
  if (await panel.getAttribute('aria-expanded') !== 'true') await panel.click()
  await page.getByRole('button', { name: mode, exact: typeof mode === 'string' }).click()
  if (await panel.getAttribute('aria-expanded') === 'true') await panel.click()
}
