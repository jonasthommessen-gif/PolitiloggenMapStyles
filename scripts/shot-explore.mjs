import { chromium } from 'playwright'
import fs from 'fs'
import path from 'path'

const out = '/opt/cursor/artifacts/map-explore-fix'
const store = '/cursor/stores/bc-cd913fb3-b7f2-42c9-a716-3dc61ee56bf4/media/map-explore-fix'
fs.mkdirSync(out, { recursive: true })
fs.mkdirSync(store, { recursive: true })

const browser = await chromium.launch({ headless: true })
const page = await browser.newPage({ viewport: { width: 480, height: 920 } })
const errors = []
page.on('pageerror', (e) => errors.push(String(e)))

await page.goto('http://127.0.0.1:5173/', { waitUntil: 'networkidle' })
await page.evaluate(() => localStorage.removeItem('politiloggen-onboarding-done-v1'))
await page.reload({ waitUntil: 'networkidle' })
await page.waitForTimeout(500)

async function shot(name) {
  const p = path.join(out, `${name}.png`)
  await page.screenshot({ path: p })
  fs.copyFileSync(p, path.join(store, `${name}.png`))
  console.log('shot', name)
}

await shot('01-welcome')
await page.locator('#screen-welcome [data-action="next"]').click()
await page.waitForTimeout(300)
await page.locator('#screen-areas-intro [data-action="next"]').click()
await page.waitForTimeout(400)
await shot('02-districts')
await page.locator('[data-action="open-map"]').click()
await page.waitForTimeout(2800)
await shot('03-map-norway')
// click a district roughly center of map
const box = await page.locator('#map').boundingBox()
if (box) {
  await page.mouse.click(box.x + box.width * 0.55, box.y + box.height * 0.42)
  await page.waitForTimeout(1500)
  await shot('04-map-district-focus')
}
await page.locator('#screen-map [data-action="back"]').click()
await page.waitForTimeout(300)
await page.locator('[data-action="save-districts"]').click()
await page.waitForTimeout(300)
await page.locator('[data-action="save-tema"]').click()
await page.waitForTimeout(300)
await page.locator('[data-action="skip-alerts"]').click()
await page.waitForTimeout(2000)
await shot('05-feed')
await page.locator('.nav-item[data-tab="messages"]').click()
await page.waitForTimeout(2500)
await shot('06-all-messages')

console.log('ERRORS', errors.slice(0, 10))
// check no selection sheet
const hasSheet = await page.locator('#sheet').count()
console.log('sheet nodes', hasSheet)
await browser.close()
