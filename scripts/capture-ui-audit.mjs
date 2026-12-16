import { mkdir } from 'node:fs/promises'
import { chromium } from 'playwright'

const output = '.audit/screenshots'
const baseUrl = 'http://127.0.0.1:5173/sundayed/'
const sizes = [
  { name: '360', width: 360, height: 780 },
  { name: '768', width: 768, height: 900 },
  { name: '1366', width: 1366, height: 768 },
  { name: '1920', width: 1920, height: 1080 },
]
const appearances = [
  { theme: 'light', size: 'standard' },
  { theme: 'dark', size: 'standard' },
  { theme: 'light', size: 'large', width: '1366' },
  { theme: 'dark', size: 'large', width: '1366' },
]
const states = [
  { name: 'login', path: '#/login', prepare: login },
  { name: 'signup', path: '#/signup', prepare: signup },
  { name: 'onboarding', path: '#/', prepare: noMembership },
  { name: 'team-invite-form', path: '#/team' },
  { name: 'team-edit-scope', path: '#/team', prepare: editScope },
  { name: 'structure-add-menu', path: '#/structure', prepare: openStructureMenu },
  { name: 'volunteers-list', path: '#/volunteers' },
  { name: 'volunteer-add-dialog', path: '#/volunteers', prepare: addVolunteer },
  { name: 'volunteers-csv-preview', path: '#/volunteers', prepare: csvPreview },
  { name: 'schedule-month', path: '#/schedule' },
  { name: 'event-details-panel', path: '#/schedule', prepare: eventDetails },
  { name: 'create-event-dialog', path: '#/schedule', prepare: createEvent },
  { name: 'assignment-admin', path: '#/schedule/event/00000000-0000-4000-8000-000000000500' },
  { name: 'assignment-head', path: '#/schedule/event/00000000-0000-4000-8000-000000000500', prepare: asHead },
  { name: 'schedule-image', path: '#/schedule/image?month=2026-12' },
  { name: 'backup', path: '#/backup' },
  { name: 'display-menu', path: '#/schedule', prepare: displayMenu },
]
const selectedAppearances = process.env.AUDIT_SMOKE ? appearances.slice(0, 1) : appearances

await mkdir(output, { recursive: true })
const browser = await chromium.launch({ headless: true })
const failures = []
for (const appearance of selectedAppearances) {
  for (const size of sizes.filter((item) => (!appearance.width || item.name === appearance.width) && (!process.env.AUDIT_SMOKE || item.name === '1366'))) {
    const context = await browser.newContext({ viewport: { width: size.width, height: size.height }, deviceScaleFactor: 1 })
    await context.addInitScript(({ theme, textSize }) => {
      // Init scripts also run on Playwright's opaque about:blank page.
      if (location.origin === 'null') return
      localStorage.setItem('sundayed:display-theme', theme)
      localStorage.setItem('sundayed:display-size', textSize)
    }, { theme: appearance.theme, textSize: appearance.size })
    const page = await context.newPage()
    page.setDefaultTimeout(6000)
    page.setDefaultNavigationTimeout(12000)
    page.on('pageerror', (error) => failures.push(`${appearance.theme}/${appearance.size}/${size.name}: ${error.message}`))
    for (const state of states) {
      try {
        console.log(`Capturing ${appearance.theme}/${appearance.size}/${size.name}/${state.name}`)
        await page.goto(`${baseUrl}#/schedule`, { waitUntil: 'domcontentloaded' })
        await page.getByRole('button', { name: /DEMO DATA/ }).waitFor({ timeout: 10000 })
        await selectDemoMode(page, 'Admin')
        await page.goto(`${baseUrl}${state.path}`, { waitUntil: 'domcontentloaded' })
        // Hash navigation can preserve scroll from the previous screen in this context.
        await page.evaluate(() => window.scrollTo(0, 0))
        await page.waitForTimeout(60)
        if (state.prepare) await state.prepare(page)
        const pagePath = state.path.replace(/^#/, '').split('?')[0] || '/'
        const filename = `${state.name}--${pagePath.replaceAll('/', '_').replace(/^_/, '') || 'root'}--${appearance.theme}-${appearance.size}--${size.name}.png`
        await page.screenshot({ path: `${output}/${filename}` })
        console.log(`Saved ${filename}`)
      } catch (error) {
        failures.push(`${appearance.theme}/${appearance.size}/${size.name}/${state.name}: ${error.message}`)
      }
    }
    await context.close()
  }
}
await browser.close()
console.log(`Captured screenshots under ${output}`)
if (failures.length) {
  console.error('Capture issues:', failures.join('\n'))
  process.exitCode = 1
}

async function openDemoPanel(page) {
  const button = page.getByRole('button', { name: /DEMO DATA/ })
  if (await button.getAttribute('aria-expanded') !== 'true') await button.click()
}
async function selectDemoMode(page, mode) {
  await openDemoPanel(page)
  await page.getByRole('button', { name: mode, exact: true }).click()
  await page.getByRole('button', { name: /DEMO DATA/ }).click()
}
async function signOutForScreenshot(page) {
  await openDemoPanel(page)
  await page.getByRole('button', { name: /Signed out/ }).click()
  await page.getByRole('button', { name: /DEMO DATA/ }).click()
}
async function login(page) {
  await signOutForScreenshot(page)
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor()
}
async function signup(page) {
  await signOutForScreenshot(page)
  await page.getByRole('heading', { name: 'Welcome back' }).waitFor()
  await page.getByRole('link', { name: 'Create an account' }).click()
  await page.getByRole('heading', { name: /create/i }).waitFor()
}
async function noMembership(page) {
  await openDemoPanel(page)
  await page.getByRole('button', { name: /No membership/ }).click()
  await page.getByRole('button', { name: /DEMO DATA/ }).click()
  await page.locator('.onboarding-page').waitFor()
}
async function editScope(page) {
  const member = page.locator('.member-row').filter({ hasText: 'worship.head@example.demo' })
  await member.scrollIntoViewIfNeeded()
  await member.getByRole('button', { name: 'Edit scope' }).click()
  await member.getByText('Save scope').waitFor()
}
async function openStructureMenu(page) {
  await page.getByRole('button', { name: 'Add under Worship Team' }).click()
  await page.getByRole('menu').waitFor()
}
async function addVolunteer(page) {
  await page.getByRole('button', { name: /Add volunteer/ }).click()
  await page.getByRole('dialog').waitFor()
}
async function csvPreview(page) {
  await page.locator('input[type="file"]').setInputFiles({ name: 'audit.csv', mimeType: 'text/csv', buffer: Buffer.from('name,contact,notes,tags\nDemo Preview,preview@example.demo,Sample row,Singer\nMissing Name,contact@example.demo,,Unknown\n') })
  await page.getByText('rows with errors').waitFor()
  await page.locator('.csv-preview').scrollIntoViewIfNeeded()
}
async function eventDetails(page) {
  const gridEvent = page.locator('.calendar-event').first()
  if (await gridEvent.isVisible().catch(() => false)) {
    await gridEvent.click()
  } else {
    const day = page.locator('.calendar-day[aria-label*="events"]').first()
    await day.click()
    await page.locator('.selected-event-card').first().click()
  }
  await page.getByRole('dialog').waitFor()
  await page.getByRole('link', { name: /Assign volunteers|View assignments/ }).waitFor()
}
async function createEvent(page) {
  await page.getByRole('button', { name: '+ Create event' }).click()
  await page.getByRole('dialog').waitFor()
}
async function asHead(page) {
  await page.locator('.assignment-page').waitFor()
  await selectDemoMode(page, 'Head · Worship Team > Singers')
}
async function displayMenu(page) {
  await page.getByRole('button', { name: 'Display' }).click()
  await page.getByText('Reset to default').waitFor()
}
