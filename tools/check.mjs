import { videoPackage } from './video/package.mjs'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  cpSync,
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  readdirSync,
  renameSync,
  rmSync,
  statSync,
} from 'node:fs'
import { resolve } from 'node:path'
import { pathToFileURL } from 'node:url'
import { runnerImport } from 'vite'
import { chromium } from 'playwright'
import { blender } from './blender.mjs'
import { renderModel, validateRenderSpec } from './check/render.mjs'
import { load, measure, scene, partCheck, optimize, budget } from './check/glb.mjs'
import { checkGallery, controls, pack, probeDevelopment, ready, saveGlb, screenshots, serve, verifyFinal } from './check/web.mjs'
import { assemblyFixtures, printFixtures } from './check/fixtures.mjs'

const {
  module: { validate },
} = await runnerImport('./viewer/model.ts', { configFile: false })
const json = (path) => JSON.parse(readFileSync(path, 'utf8'))
const idPattern = /^[a-z0-9]+(-[a-z0-9]+)*$/
const positive = (n) => Number.isFinite(n) && n > 0
function dimensions(size, label) {
  for (const key of ['widthMm', 'heightMm', 'depthMm']) assert(positive(size?.[key]), label + ' 无效尺寸 ' + key)
}
function preflight(id) {
  assert(idPattern.test(id), '非法模型 ID ' + id)
  const src = resolve('models', id)
  const spec = json(src + '/spec.json')
  assert.equal(spec.id, id, 'spec.id 与目录不符')
  assert(['three', 'hybrid', 'blender'].includes(spec.source), '未知来源 ' + spec.source)
  assert(
    Array.isArray(spec.targets) && spec.targets.length && new Set(spec.targets).size === spec.targets.length,
    '交付目标为空或重复',
  )
  for (const target of spec.targets) {
    assert(
      ['web', 'print', 'render', 'video'].includes(target) && !(target === 'print' && spec.source === 'three'),
      '未实现交付组合 ' + spec.source + ' / ' + target,
    )
  }
  assert(positive(spec.toleranceMm), '无效 toleranceMm')
  if (spec.targets.includes('video')) {
    assert(spec.source === 'blender' || spec.targets.includes('web'), '程序装配的 video 需要 web 完整 GLB')
    assert(spec.blender, 'video 需要 Blender 版本')
    assert(/^v[1-9]\d*$/.test(spec.video?.version), '无效 video.version')
    const { meshes, materials, textures } = spec.video
    assert(Number.isSafeInteger(meshes) && meshes > 0, '无效 video.meshes')
    assert(Number.isSafeInteger(textures) && textures >= 0, '无效 video.textures')
    assert(Array.isArray(materials) && materials.length && new Set(materials).size === materials.length &&
      materials.every(name => typeof name === 'string' && name.trim()), '无效 video.materials')
  }
  const parts = Object.keys(spec.parts ?? {})
  const required = ['README.md']
  if (spec.source !== 'three') {
    assert(parts.length && spec.blender, '缺少零件或 Blender 版本')
    required.push(existsSync(src + '/blender/build.py') ? 'blender/build.py' : 'blender/' + id + '.blend')
    if (spec.source === 'blender') assert(parts.length === 1, '尚不支持多件 Blender 整模导出')
  }
  for (const key of parts) {
    assert(idPattern.test(key), '非法零件 ID ' + key)
    dimensions(spec.parts[key], key)
    for (const [name, socket] of Object.entries(spec.parts[key].sockets ?? {})) {
      assert(
        idPattern.test(name) &&
          idPattern.test(socket.accepts ?? '') &&
          socket.positionMm?.length === 3 &&
          socket.positionMm.every(Number.isFinite),
        key + ' 无效安装点 ' + name,
      )
    }
  }
  if (spec.targets.includes('print')) {
    const { parts: print, minWallMm } = spec.print ?? {}
    assert(
      positive(minWallMm) &&
        Array.isArray(print) &&
        print.length &&
        print.every((p) => parts.includes(p)) &&
        new Set(print).size === print.length,
      'print.parts 或 minWallMm 无效',
    )
  }
  if (spec.targets.includes('render')) {
    assert(spec.targets.includes('web') || spec.source === 'blender', 'render 需要完整装配 GLB，程序装配请同时启用 web')
    validateRenderSpec(spec.render)
    for (const name of spec.render.views) required.push('preview/render/' + name + '.png')
  }
  const params = existsSync(src + '/params.json') ? json(src + '/params.json') : []
  assert(Array.isArray(params), 'params.json 应为数组')
  validate(params)
  if (id === 'shelf') {
    assert(
      spec.source === 'hybrid' &&
        spec.targets.includes('web') &&
        spec.print?.parts?.includes('foot') &&
        spec.targets.includes('print') &&
        spec.web?.mode === 'interactive',
      'shelf 要求 hybrid、交互网页和脚垫打印',
    )
    assert(spec.parts.foot?.sockets?.top?.accepts === 'post', 'foot/top 必须接受 post')
    assert(spec.parts.foot.shells === 1, 'foot 壳体数应为 1')
    assert(params.length, '缺少置物架参数')
  }
  if (spec.targets.includes('web')) {
    required.push('three/index.ts', 'preview/angle.png', 'preview/front.png')
    assert(['interactive', 'display'].includes(spec.web?.mode), '缺少或未知 web.mode')
    dimensions(spec.assembled ?? (parts.length === 1 && spec.parts[parts[0]]), '整架')
    for (const name of ['maxBytes', 'maxTriangles', 'maxTextureSize']) {
      if (name in spec.web) assert(positive(spec.web[name]), '无效预算 ' + name)
    }
    if (id === 'shelf' || params.some((p) => p.scope === 'web')) required.push('check.mjs')
  }
  for (const file of required) assert(statSync(src + '/' + file).isFile(), '缺少 ' + file)
  return { src, spec, parts, params }
}

function buildParts(src, out, spec) {
  mkdirSync(out, { recursive: true })
  const script = src + '/blender/build.py'
  const file = (existsSync(script) ? out : src + '/blender') + '/' + spec.id + '.blend'
  if (existsSync(script)) run(script, ['--out', file])
  run('tools/check_model.py', [src + '/spec.json'], file)
  for (const part of Object.keys(spec.parts)) {
    run('tools/export.py', ['--spec', src + '/spec.json', '--part', part, '--out', out], file)
  }
  return file
}
function run(script, args, file) {
  blender(script, args, file, { quiet: true })
}

// 只替换本次生成的文件。所有检查完成后再发布，失败时回滚。
function publish(tmp, paths) {
  const undo = []
  const backup = tmp + '/backup'
  mkdirSync(backup)
  try {
    for (const [src, dest] of paths) {
      if (dest.endsWith('.glb') && existsSync(dest) && readFileSync(src).equals(readFileSync(dest))) continue
      const previous = existsSync(dest) ? backup + '/' + undo.length : null
      if (previous) renameSync(dest, previous)
      undo.push({ src, dest, previous })
      renameSync(src, dest)
    }
  } catch (error) {
    for (const { src, dest, previous } of undo.reverse()) {
      if (existsSync(dest)) renameSync(dest, src)
      if (previous) renameSync(previous, dest)
    }
    rmSync(backup, { recursive: true, force: true })
    throw error
  }
  rmSync(backup, { recursive: true, force: true })
}

async function testPage(ctx, browser, url, partFiles, configs, checkAssembly) {
  const { begin, src, report, spec, params, final, bbox, model, parts, raw } = ctx
  const { id } = spec
  begin('独立静态网页 · 加载、截图与相机')
  const page = await browser.newPage({ viewport: { width: 1360, height: 880 }, deviceScaleFactor: 1 })
  const errors = [],
    resources = new Set()
  page.on('pageerror', (err) => errors.push(err.message))
  page.on('response', (r) => {
    if (r.status() >= 400) errors.push(r.status() + ' ' + r.url())
    resources.add(r.url())
  })
  page.on('requestfailed', (r) => errors.push(r.url()))
  await page.goto(url)
  await ready(page)
  assert.equal(await page.locator('#picker select').count(), 0, '交付页仍包含开发选择器')
  for (const file of Object.values(partFiles)) assert(resources.has(url + file), '未加载 ' + file)
  assert.deepEqual(
    await page.locator('[data-param]').evaluateAll((nodes) => nodes.map((n) => n.dataset.param).sort()),
    params
      .filter((p) => p.scope === 'web')
      .map((p) => p.key)
      .sort(),
    '可调字段与 params.json 不符',
  )
  await screenshots(page, src, report)
  await controls(page)
  begin('默认整模 · 导出、优化、重载、预算')
  const source = raw + '/assembled.glb'
  await saveGlb(page, source)
  // Blender 整模的正式交付来自源工程，网页另存的 GLB 也要独立回读。
  if (spec.source === 'blender') checkAssembly(await load(source, true), spec)
  const doc = await optimize(
    spec.source === 'blender' ? model + '/exports/' + parts[0] + '.glb' : source,
    final,
    (d) => checkAssembly(d, spec),
  )
  budget(doc, final, spec.web, report + '/assembled-inspect.csv')
  bbox(final, spec.assembled ? undefined : parts[0])
  const saved = readFileSync(final)
  for (const values of configs) {
    begin('调参导出 ' + JSON.stringify(values))
    for (const [k, v] of Object.entries(values)) {
      const input = page.locator('[data-param="' + k + '"] input')
      await input.fill(String(v))
      await input.press('Enter')
      assert.equal(await input.inputValue(), String(v), k + ' 输入未生效')
    }
    const path = raw + '/custom.glb'
    await saveGlb(page, path)
    checkAssembly(await load(path), spec, values)
    if (id === 'shelf') assert.equal(await page.locator('#width').textContent(), String(values.widthMm))
  }
  await page.setViewportSize({ width: 390, height: 844 })
  await page.click('[data-view=angle]')
  const start = await page.locator('#scene').screenshot()
  await page.mouse.move(120, 200)
  await page.mouse.down()
  await page.mouse.move(200, 280, { steps: 4 })
  await page.mouse.up()
  assert(!start.equals(await page.locator('#scene').screenshot()), '小屏布局旋转失败')
  assert(readFileSync(final).equals(saved), '交互导出覆盖默认文件')
  assert.deepEqual(errors, [], '网页错误 ' + errors.join(', '))
  await page.close()
}

async function check(id, config, renderOnly) {
  let step = '输入检查'
  const begin = (label) => {
    step = label
    console.log('[' + id + '] ' + step)
  }
  let tmp
  try {
    const { src, spec, parts, params } = config
    const report = resolve('test-results', id)
    mkdirSync(report, { recursive: true })
    tmp = mkdtempSync(report + '/run-')
    const root = tmp + '/workspace',
      model = root + '/models/' + id
    const out = tmp + '/delivery',
      raw = tmp + '/raw'
    const dist = resolve('dist', id)
    const publishPaths = []
    const final = out + '/' + id + '.glb'
    const tests = existsSync(src + '/check.mjs') ? await import(pathToFileURL(src + '/check.mjs')) : {}
    const checkAssembly =
      tests.checkAssembly ?? ((doc, s) => measure(scene(doc), s.assembled ?? s.parts[parts[0]], s, id))
    const render = (glb) => {
      begin('Blender 后台渲染、PNG 检查与成图对比')
      renderModel({ src, spec, report }, glb, out + '/render')
      publishPaths.push([out + '/render', dist + '/render'])
    }
    if (renderOnly) {
      begin('复核现有整模 GLB')
      assert(spec.targets.includes('render'), '模型未声明 render 目标')
      const glb = dist + '/' + id + '.glb'
      assert(existsSync(glb), `缺少 ${glb}，请先执行 npm run check -- ${id}`)
      checkAssembly(await load(glb, true), spec)
      render(glb)
      publish(tmp, publishPaths)
      console.log('PASS ' + id + ' → ' + dist + '/render')
      return
    }
    mkdirSync(model + '/exports', { recursive: true })
    mkdirSync(out)
    mkdirSync(raw)
    cpSync('viewer', root + '/viewer', { recursive: true })
    cpSync('shared', root + '/shared', {
      recursive: true,
      filter: (file) => resolve(file) !== resolve('shared/blender'),
    })
    for (const item of ['params.json', 'spec.json', 'three']) {
      if (existsSync(src + '/' + item)) cpSync(src + '/' + item, model + '/' + item, { recursive: true })
    }
    const bbox = (file, part, path = src + '/spec.json') =>
      run('tools/check_bbox.py', ['--spec', path, ...(part ? ['--part', part] : []), file])
    const stl = (part, file) =>
      blender('tools/check_stl.py', [src + '/spec.json', part, file], null, { extensions: true, quiet: true })
    const ctx = { tmp, src, spec, run, bbox, stl, buildParts, begin, report, params, model, parts, raw }
    if (spec.source !== 'three') {
      begin('Blender 建模、源工程检查、零件导出')
      ctx.blend = buildParts(src, raw, spec)
      mkdirSync(src + '/exports', { recursive: true })
      for (const part of parts) {
        begin(part + ' · GLB 回读、安装点与优化')
        const input = raw + '/' + part + '.glb'
        bbox(input, part)
        const verify = (doc) => partCheck(doc, spec, part)
        if (spec.targets.includes('web')) {
          const webPart = model + '/exports/' + part + '.glb'
          await optimize(input, webPart, verify)
          bbox(webPart, part)
          publishPaths.push([input, src + '/exports/' + part + '.glb'])
        } else verify(await load(input, true))
      }
    }
    if (spec.targets.includes('print')) {
      for (const part of spec.print.parts) {
        begin(part + ' · 最终毫米 STL 回读')
        const path = out + '/' + part + '.stl'
        renameSync(raw + '/' + part + '.stl', path)
        stl(part, path)
        publishPaths.push([path, dist + '/' + part + '.stl'])
      }
      if (id === 'shelf') {
        begin('布尔修改器薄壁与厚壁对照')
        printFixtures(ctx)
      }
    }
    if (spec.targets.includes('web')) {
      if (params.some((p) => p.scope === 'web'))
        assert(tests.checkAssembly && tests.configurations, '缺少模型调参检查')
      const configs = tests.configurations?.(params) ?? []
      const web = out + '/web'
      begin('本机 Chrome · 开发入口与切换')
      const browser = await chromium.launch({ channel: 'chrome', chromiumSandbox: true })
      try {
        await probeDevelopment(root, browser, id)
        begin('单件打包、模块清单及产物隔离')
        const files = await pack(root, id, web, report)
        const partFiles = {}
        for (const part of spec.source === 'three' ? [] : parts) {
          const original = readFileSync(model + '/exports/' + part + '.glb')
          const file = files.find((f) => f.endsWith('.glb') && readFileSync(web + '/' + f).equals(original))
          assert(file, '单件包缺少 ' + part + '.glb')
          partFiles[part] = file
          const doc = await load(web + '/' + file, true)
          partCheck(doc, spec, part)
          budget(doc, web + '/' + file, spec.web, report + '/' + part + '-inspect.csv')
        }
        await serve(web, files, async (url) => {
          await testPage({ ...ctx, final }, browser, url, partFiles, configs, checkAssembly)
          if (id === 'shelf') {
            begin('安装点联动、改名、损坏样本和构建异常')
            await assemblyFixtures({ ...ctx, checkAssembly }, browser, url, partFiles.foot, final)
          }
        })
        begin('独立重载最终 GLB · 正视、斜视外观')
        await verifyFinal(root, browser, final, src, report)
      } finally {
        await browser.close()
      }
      publishPaths.push([web, dist + '/web'], [final, dist + '/' + id + '.glb'])
    }
    if (spec.targets.includes('render')) {
      render(spec.targets.includes('web') ? final : raw + '/' + parts[0] + '.glb')
    }
    if (spec.targets.includes('video')) {
      begin('影片资产 · 独立库、迁移、校验与损坏用例')
      videoPackage({ ...ctx, final, out, dist, publishPaths })
    }
    begin('更新本地交付目录')
    mkdirSync(dist, { recursive: true })
    publish(tmp, publishPaths)
    console.log('PASS ' + id + ' → ' + dist)
  } catch (error) {
    throw new Error('[' + id + '] ' + step + ' 失败\n' + error.message)
  } finally {
    if (tmp && !existsSync(tmp + '/backup')) rmSync(tmp, { recursive: true, force: true })
  }
}

try {
  const ids = process.argv.slice(2)
  const renderOnly = ids[0] === '--render-only'
  if (renderOnly) {
    ids.shift()
    assert(ids.length === 1, '用法：npm run render -- <模型 ID>')
  }
  if (!ids.length)
    ids.push(
      ...readdirSync('models', { withFileTypes: true })
        .filter((f) => f.isDirectory())
        .map((f) => f.name)
        .sort(),
    )
  assert(ids.length, 'models/ 下没有作品')
  const projects = ids.map((id) => {
    try {
      return [id, preflight(id)]
    } catch (error) {
      throw new Error('[' + id + '] 输入检查失败 · ' + error.message)
    }
  })
  if (!renderOnly) execFileSync('node_modules/.bin/tsc', ['--noEmit'], { stdio: 'inherit' })
  for (const [id, config] of projects) await check(id, config, renderOnly)
  const gallery = projects.map(([, config]) => config).filter(({ spec }) => spec.targets.includes('web'))
  if (gallery.length > 1) {
    console.log('开发预览 · 真实作品切换与参数面板复核')
    await checkGallery(gallery)
  }
} catch (error) {
  console.error('FAIL ' + error.message)
  process.exitCode = 1
}
