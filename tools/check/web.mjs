import assert from 'node:assert/strict'
import { createServer as httpServer } from 'node:http'
import { once } from 'node:events'
import { readFileSync, readdirSync, writeFileSync, mkdirSync } from 'node:fs'
import { resolve, extname, relative } from 'node:path'
import { build, createServer } from 'vite'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'

const vite = (root) => ({
  configFile: false,
  root: root + '/viewer',
  publicDir: false,
  cacheDir: root + '/cache',
  logLevel: 'error',
  resolve: { alias: { '@models': root + '/models' } },
  server: { fs: { allow: [root, resolve('node_modules')] }, host: '127.0.0.1', port: 0 },
})

export async function pack(root, id, web, report) {
  const modules = new Set()
  const entry = root + '/viewer/dev.ts'
  const single = {
    name: 'single-model',
    enforce: 'pre',
    load(path) {
      if (path === entry)
        return `import { start } from './main'
        import model from '@models/${id}/three/index.ts'
        if (model.id !== '${id}') throw new Error('模型 ID 与目录不符')
        start(Promise.resolve([model]))`
    },
    generateBundle(_, bundle) {
      for (const item of Object.values(bundle)) {
        if (item.type === 'chunk') {
          for (const name of Object.keys(item.modules)) modules.add(name)
        } else {
          for (const name of item.originalFileNames ?? []) modules.add(resolve(root + '/viewer', name))
        }
      }
    },
  }
  const output = await build({
    ...vite(root),
    base: './',
    plugins: [single],
    build: { outDir: web, emptyOutDir: true, assetsInlineLimit: 0, manifest: true },
  })
  const assets = new Set([output].flat().flatMap((result) => result.output.map((item) => item.fileName)))
  const files = readdirSync(web, { recursive: true, withFileTypes: true })
    .filter((f) => f.isFile())
    .map((f) => relative(web, resolve(f.parentPath, f.name)))
  const manifest = JSON.parse(readFileSync(web + '/.vite/manifest.json'))
  const listed = new Set(['index.html', '.vite/manifest.json'])
  for (const [key, item] of Object.entries(manifest)) {
    modules.add(key)
    for (const f of [item.file, ...(item.css ?? []), ...(item.assets ?? [])]) listed.add(f)
  }
  for (const name of modules) {
    const match = name.match(/(?:^|\/)models\/([^/]+)\//)
    if (match) assert.equal(match[1], id, '混入其他模型 ' + name)
  }
  assert(
    [...modules].some((name) => name.endsWith('/models/' + id + '/three/index.ts')),
    id + ' 模型入口未参与打包',
  )
  for (const file of files) {
    assert(listed.has(file), '清单外文件 ' + file)
    if (file !== '.vite/manifest.json') assert(assets.has(file), '构建外文件 ' + file)
    const data = readFileSync(web + '/' + file)
    assert(!data.includes('isolation-probe') && !data.includes('other-model-only'), '隔离测试资源泄漏 ' + file)
  }
  for (const file of listed) assert(files.includes(file), '清单引用文件缺失 ' + file)
  writeFileSync(report + '/modules.json', JSON.stringify({ modules: [...modules], files, manifest }, null, 2))
  console.log('  单件包', id, files.join(' '))
  return files
}

// HTTP 服务器只认识打包清单中的静态文件，不提供开发服务器的源码路径或 fallback。
export async function serve(web, files, action) {
  const types = {
    '.html': 'text/html; charset=utf-8',
    '.css': 'text/css',
    '.js': 'text/javascript',
    '.glb': 'model/gltf-binary',
    '.wasm': 'application/wasm',
    '.png': 'image/png',
    '.json': 'application/json',
  }
  const server = httpServer((req, res) => {
    const path = new URL(req.url, 'http://localhost').pathname.slice(1) || 'index.html'
    if (!files.includes(path)) return res.writeHead(404).end()
    res.writeHead(200, {
      'Content-Type': types[extname(path)] ?? 'application/octet-stream',
      'Cache-Control': 'no-store',
    })
    res.end(readFileSync(web + '/' + path))
  })
  server.listen(0, '127.0.0.1')
  await once(server, 'listening')
  try {
    await action('http://127.0.0.1:' + server.address().port + '/')
  } finally {
    server.close()
    server.closeAllConnections()
  }
}

export async function ready(page) {
  await page.waitForFunction(
    () => {
      const message = document.querySelector('output')?.textContent
      if (message && message !== '正在加载模型…') throw new Error(message)
      return document.querySelector('#export:enabled')
    },
    null,
    { timeout: 15000 },
  )
}

// 除隔离测试件外，验证真实开发入口能在已构建作品之间来回切换。
export async function checkGallery(projects) {
  const server = await createServer({ server: { host: '127.0.0.1', port: 0 } })
  const { chromium } = await import('playwright')
  let browser
  try {
    await server.listen()
    browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
    const page = await browser.newPage({ viewport: { width: 1360, height: 880 } })
    const errors = []
    page.on('pageerror', error => errors.push(error.message))
    page.on('response', response => {
      if (response.status() >= 400) errors.push(response.status() + ' ' + response.url())
    })
    await page.goto(server.resolvedUrls.local[0] + '?model=' + projects[0].spec.id)
    await ready(page)
    const select = page.locator('#picker select')
    for (const { spec, params } of [...projects, projects[0]]) {
      if (await select.inputValue() !== spec.id) {
        await select.selectOption(spec.id, { timeout: 5000 })
        await ready(page)
      }
      const size = spec.assembled ?? Object.values(spec.parts)[0]
      for (const axis of ['width', 'depth', 'height']) {
        const actual = Number(await page.locator('#' + axis).textContent())
        const expected = size[axis + 'Mm']
        assert(Math.abs(actual - expected) <= spec.toleranceMm,
          `${spec.id} 切换后 ${axis} 预期 ${expected} 实测 ${actual} mm`)
      }
      const keys = params.filter(p => p.scope === 'web').map(p => p.key).sort()
      assert.deepEqual(await page.locator('[data-param]').evaluateAll(nodes => nodes.map(n => n.dataset.param).sort()), keys)
      assert.equal(await page.locator('#params').isVisible(), Boolean(keys.length))
      console.log('  已切换至 ' + spec.id)
    }
    assert.deepEqual(errors, [])
  } finally {
    await browser?.close()
    await server.close()
  }
}

export async function probeDevelopment(root, browser, id) {
  const dir = root + '/models/isolation-probe/three'
  mkdirSync(dir, { recursive: true })
  writeFileSync(dir + '/other-model-only.txt', 'other-model-only')
  writeFileSync(
    dir + '/index.ts',
    `
    import { Mesh, BoxGeometry, MeshStandardMaterial } from 'three'
    export default { id:'isolation-probe', name:'独立测试件', params:[],
      async build() {
        const text = await (await fetch(new URL('./other-model-only.txt', import.meta.url))).text()
        if(text !== 'other-model-only') throw Error('测试件资产不可用')
        return new Mesh(new BoxGeometry(0.125,0.125,0.125),new MeshStandardMaterial())
      } }`,
  )
  const server = await createServer(vite(root))
  const page = await browser.newPage()
  try {
    await server.listen()
    await page.goto(server.resolvedUrls.local[0] + '?model=' + id)
    await ready(page)
    const select = page.locator('#picker select')
    assert.equal(await select.inputValue(), id)
    await select.selectOption('isolation-probe')
    await ready(page)
    assert.equal(await page.locator('#width').textContent(), '125')
    await select.selectOption(id)
    await ready(page)
    assert.equal(await select.inputValue(), id)
  } finally {
    await page.close()
    await server.close()
  }
}

// 在独立入口重载最终 GLB。没有模型源代码或可供回退的原始零件。
export async function verifyFinal(root, browser, file, src, report) {
  const folder = root + '/viewer'
  writeFileSync(folder + '/final.glb', readFileSync(file))
  writeFileSync(
    folder + '/dev.ts',
    `import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'
    import { start } from './main'
    start(Promise.resolve([{ id:'final', name:'GLB', params:[], async build() {
      return (await new GLTFLoader().loadAsync('./final.glb')).scene
    } }]))`,
  )
  const server = await createServer(vite(root))
  const page = await browser.newPage({ viewport: { width: 1360, height: 880 }, deviceScaleFactor: 1 })
  try {
    await server.listen()
    await page.goto(server.resolvedUrls.local[0])
    await ready(page)
    mkdirSync(report + '/final', { recursive: true })
    await screenshots(page, src, report + '/final')
  } finally {
    await page.close()
    await server.close()
  }
}

export async function saveGlb(page, path) {
  await ready(page)
  const [download] = await Promise.all([page.waitForEvent('download', { timeout: 15000 }), page.click('#export')])
  await download.saveAs(path)
  await download.delete()
}

function crop(buffer, rect) {
  const source = PNG.sync.read(buffer)
  const { x, y, width, height } = rect
  assert.equal(source.width, 1360)
  assert.equal(source.height, 880)
  const output = new PNG({ width, height })
  PNG.bitblt(source, output, x, y, width, height, 0, 0)
  return output
}

export async function screenshots(page, src, report) {
  const rect = await page.locator('#viewport').boundingBox()
  const failures = []
  for (const view of ['angle', 'front']) {
    await page.click('[data-view=' + view + ']')
    await page.mouse.move(1, 1)
    const image = await page.screenshot({ path: report + '/' + view + '.png' })
    const expected = crop(readFileSync(src + '/preview/' + view + '.png'), rect)
    const actual = crop(image, rect)
    const { width, height } = expected
    const diff = new PNG({ width, height })
    const pixels = pixelmatch(expected.data, actual.data, diff.data, width, height, { threshold: 0.1 })
    writeFileSync(report + '/' + view + '-diff.png', PNG.sync.write(diff))
    const ratio = pixels / (width * height)
    console.log('  ' + view + ' 视口差异 ' + pixels + ' px (' + (100 * ratio).toFixed(4) + '%)')
    if (ratio > 0.001) failures.push(view + ' 超过 0.1% 差异上限')
  }
  assert(!failures.length, failures.join(', ') + '，详见 ' + report)
}

export async function controls(page) {
  const viewport = page.locator('#viewport')
  await page.click('[data-view=angle]')
  const start = await page.locator('#scene').screenshot()
  await page.mouse.move(400, 320)
  await page.mouse.down()
  await page.mouse.move(580, 470, { steps: 4 })
  await page.mouse.up()
  assert(!start.equals(await page.locator('#scene').screenshot()), '轨道相机未响应')
  await page.click('[data-view=angle]')
  for (const id of ['grid', 'wire', 'bounds']) {
    const before = await viewport.screenshot()
    await page.locator('#' + id).click()
    assert(!before.equals(await viewport.screenshot()), id + ' 未响应')
    await page.locator('#' + id).click()
  }
}
