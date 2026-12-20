import assert from 'node:assert/strict'
import test from 'node:test'
import { Document } from '@gltf-transform/core'
import { chromium } from 'playwright'
import { createServer, runnerImport } from 'vite'
import { socketCheck } from './glb.mjs'
import { ready } from './web.mjs'

test('显式允许的有符号毫米值、无下限步长与非法输入', async () => {
  const { module: { validate } } = await runnerImport('./viewer/model.ts', { configFile: false })
  const spec = { key: 'offsetMm', type: 'number', unit: 'mm', scope: 'design', default: 0, min: -2, step: 0.5 }
  assert.equal(validate([spec], { offsetMm: -1.5 }).offsetMm, -1.5)
  assert.throws(() => validate([spec], { offsetMm: -2.5 }), /offsetMm/)
  const free = { ...spec, min: undefined, default: 0.25 }
  assert.equal(validate([free], { offsetMm: 0.75 }).offsetMm, 0.75)
  assert.throws(() => validate([free], { offsetMm: 1 }), /offsetMm/)
  assert.throws(() => validate([{ ...free, default: 0 }]), /offsetMm/)
})

test('安装点四元数允许反号，仍能识别真实转角差异', () => {
  const t = Math.SQRT1_2
  const socket = new Document().createNode().setExtras({ socketId: 'top', accepts: 'post' })
  socket.setRotation([0, t, 0, t])
  const check = rotation => socketCheck(socket, 'foot', {
    top: { accepts: 'post', positionMm: [0, 0, 0], rotation },
  }, [0, 0, 0], 0.01)
  check([0, t, 0, t])
  check([0, -t, 0, -t])
  assert.throws(() => check([0, 0, 0, 1]), /朝向/)
})

// 仅在临时开发服务器上替换入口。延迟的构建与新模型共享材质，各自持有独立几何。
const entry = `
  import { start } from './main'
  import { Box3, BoxGeometry, Mesh, MeshStandardMaterial, Vector3 } from 'three'
  import shelf from '@models/shelf/three/index.ts'
  window.measureShelf = async values => {
    const root = await shelf.build(values)
    return new Box3().setFromObject(root, true).getSize(new Vector3()).toArray().map(v => Math.round(v * 1000))
  }
  let fail = true
  window.disposed = []
  const material = new MeshStandardMaterial()
  material.addEventListener('dispose', () => window.disposed.push('material'))
  const probe = {
    id: 'probe', name: '测试件',
    params: [{key:'size', type:'integer', scope:'web', min:1, max:4, step:1, default:1}],
    async build({size}) {
      if (fail) { fail = false; throw Error('切换故障') }
      if (size === 4) throw Error('调参故障')
      const mesh = new Mesh(new BoxGeometry(size, 1, 12), material)
      mesh.onBeforeRender = (_, scene, camera) => {
        const light = scene.children.find(child => child.isDirectionalLight)
        const bounds = new Box3().setFromObject(mesh)
        const clip = new Box3(new Vector3(-1,-1,-1), new Vector3(1,1,1))
        window.fits = [camera, light.shadow.camera].every(cam =>
          clip.containsBox(bounds.clone().applyMatrix4(cam.matrixWorldInverse).applyMatrix4(cam.projectionMatrix)))
      }
      mesh.geometry.addEventListener('dispose', () => window.disposed.push(size))
      if (size === 2) await new Promise(resolve => { window.resume = resolve })
      return mesh
    }
  }
  start(Promise.resolve([shelf, probe]), true)
`

test('首载重试、切换回滚、设计尺寸刷新及乱序构建的资源释放', async t => {
  const server = await createServer({
    logLevel: 'silent',
    server: { host: '127.0.0.1', port: 0 },
    plugins: [{ name: 'viewer-test', enforce: 'pre', load: id => id.endsWith('/viewer/dev.ts') ? entry : null }],
  })
  t.after(() => server.close())
  await server.listen()
  const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
  t.after(() => browser.close())
  const page = await browser.newPage()
  page.setDefaultTimeout(8000)
  const select = page.locator('select')
  const failure = () => page.waitForFunction(() => {
    const status = document.querySelector('output').textContent
    return status && status !== '正在加载模型…' && !document.querySelector('#reset').disabled
  })
  await page.route('**/foot.glb*', route => route.abort(), { times: 1 })
  await page.goto(server.resolvedUrls.local[0] + '?model=shelf')
  await failure()
  assert(await page.isDisabled('#export'))
  await page.click('#reset')
  await ready(page)
  const width = page.locator('[data-param=widthMm] input')
  await width.fill('900')
  await ready(page)
  await select.selectOption('probe')
  await failure()
  assert.equal(await select.inputValue(), 'shelf')
  assert.equal(await width.inputValue(), '900')
  assert.equal(await page.textContent('#width'), '900')
  const download = page.waitForEvent('download')
  await page.click('#export')
  assert.equal((await download).suggestedFilename(), 'shelf.glb')
  await select.selectOption('probe')
  await ready(page)
  assert(await page.evaluate(() => window.fits), '12 米测试件超出预览或阴影相机范围')
  const size = page.locator('[data-param=size] input')
  await size.fill('2')
  await page.waitForFunction(() => !!window.resume)
  await size.fill('3')
  await ready(page)
  await page.evaluate(() => window.resume())
  await page.waitForFunction(() => window.disposed.includes(2))
  assert.deepEqual(await page.evaluate(() => window.disposed), [1, 2])
  await size.fill('4')
  await failure()
  assert.equal(await page.textContent('#width'), '3000')
  assert.equal(await size.inputValue(), '3')
  assert(await page.isEnabled('#export'))
  assert.deepEqual(await page.evaluate(() => window.measureShelf({})), [800, 1200, 350])
  assert.deepEqual(await page.evaluate(() => window.measureShelf({ heightMm: 1500, depthMm: 410 })), [800, 1500, 410])
})
