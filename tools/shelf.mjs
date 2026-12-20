import { mkdir, mkdtemp, rename, rm } from 'node:fs/promises'
import { chromium } from 'playwright'
import { createServer } from 'vite'

await mkdir('dist/shelf', { recursive: true })
const temp = await mkdtemp('dist/shelf/.export-')
const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
let browser
try {
  await server.listen()
  browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  const page = await browser.newPage({ viewport: { width: 1360, height: 880 } })
  page.on('pageerror', console.error)
  page.on('console', msg => { if (msg.type() === 'error') console.error(msg.text()) })
  await page.goto(server.resolvedUrls.local[0] + '?model=shelf')
  await page.locator('#export:enabled').waitFor()
  if (await page.locator('select').first().inputValue() !== 'shelf') throw new Error('置物架未加载')
  const saved = page.waitForEvent('download')
  await page.locator('#export').click()
  await (await saved).saveAs(temp + '/shelf.glb')
  await rename(temp + '/shelf.glb', 'dist/shelf/shelf.glb')
  console.log('已导出 dist/shelf/shelf.glb')
  if (process.argv.includes('--screenshots')) {
    for (const view of ['angle', 'front']) {
      await page.locator('[data-view=' + view + ']').click()
      await page.screenshot({ path: 'dist/shelf/' + view + '.png' })
    }
  }
} finally {
  await browser?.close()
  await server.close()
  await rm(temp, { recursive: true, force: true })
}
