import assert from 'node:assert/strict'
import { cpSync, mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { io, optimize, scene, load, partCheck } from './glb.mjs'
import { ready, saveGlb } from './web.mjs'

function expectFailure(run, pattern, label) {
  assert.throws(run, pattern, label + ' 未按预期失败')
  console.log('  已拦截 ' + label)
}

export function printFixtures(ctx) {
  const { run, tmp, stl } = ctx
  run('tools/check/walls.py', [tmp])
  expectFailure(() => stl('foot', tmp + '/wall-0.6.stl'), /Thin Faces 预期 0 实测 [1-9]/, '0.6 mm 薄壁')
  stl('foot', tmp + '/wall-2.0.stl')
}

export async function assemblyFixtures(ctx, browser, url, webFoot, final) {
  const { tmp, src, spec, bbox, checkAssembly, buildParts } = ctx
  const alt = tmp + '/taller/models/shelf'
  mkdirSync(alt, { recursive: true })
  cpSync(src + '/blender', alt + '/blender', { recursive: true })
  mkdirSync(tmp + '/taller/shared')
  cpSync('shared/studio.exr', tmp + '/taller/shared/studio.exr')
  const params = JSON.parse(readFileSync(src + '/params.json'))
  params.find((p) => p.key === 'footHeightMm').default = 35
  const expected = structuredClone(spec)
  expected.parts.foot.heightMm = 35
  expected.parts.foot.sockets.top.positionMm = [0, 35, 0]
  writeFileSync(alt + '/params.json', JSON.stringify(params))
  writeFileSync(alt + '/spec.json', JSON.stringify(expected))
  const path = tmp + '/taller/foot.glb'
  buildParts(alt, tmp + '/taller', expected)
  bbox(path, 'foot', alt + '/spec.json')
  expectFailure(() => bbox(path, 'foot'), /heightMm 预期 30 实测 35/, '35 mm 脚垫与原标准不符')

  // 只在浏览器临时上下文中替换零件，保留正式参数，验证立柱确实跟随安装点。
  const doc = await load(path)
  partCheck(doc, expected, 'foot')
  scene(doc).traverse((n) => {
    if (n.getExtras().socketId) n.setName('socket-top_99')
  })
  const page = await browser.newPage()
  try {
    const body = Buffer.from(await io.writeBinary(doc))
    await page.route('**/' + webFoot, (route) => route.fulfill({ body, contentType: 'model/gltf-binary' }))
    await page.goto(url)
    await ready(page)
    await saveGlb(page, tmp + '/renamed.glb')
    await optimize(tmp + '/renamed.glb', tmp + '/renamed-final.glb', (d) => checkAssembly(d, expected))
    bbox(tmp + '/renamed-final.glb')
    console.log('  改名 + 35 mm 安装点 → 1165 mm 立柱，整体高度不变')
  } finally {
    await page.close()
  }

  for (const [name, change] of [
    ['删除安装点', (n) => n.dispose()],
    ['删除 socketId', (n) => n.setExtras({ accepts: 'post' })],
    [
      '重复 socketId',
      (n, _, doc) =>
        n.getParentNode().addChild(doc.createNode('duplicate').setExtras(n.getExtras()).setMatrix(n.getMatrix())),
    ],
    ['接口错误', (n) => n.setExtras({ socketId: 'top', accepts: 'board' })],
    ['朝向错误', (n) => n.setRotation([0, 1, 0, 0])],
    ['删除 instanceId', (_, foot) => foot.setExtras({})],
  ]) {
    const copy = await io.read(final)
    const foot = copy
      .getRoot()
      .listNodes()
      .find((n) => n.getExtras().instanceId === 'foot-front-left')
    const sockets = []
    foot.traverse((n) => {
      if (n.getExtras().socketId === 'top') sockets.push(n)
    })
    change(sockets[0], foot, copy)
    const reloaded = await io.readBinary(await io.writeBinary(copy))
    expectFailure(() => checkAssembly(reloaded, spec), /foot-front-left/, name)
  }

  // 构建失败时，即使已有文件也不能执行后续导出。
  writeFileSync(alt + '/blender/build.py', 'raise RuntimeError("deliberate build failure")\n')
  const previous = readFileSync(path)
  expectFailure(() => buildParts(alt, tmp + '/taller', expected), /deliberate build failure/, 'Blender 构建异常')
  assert(previous.equals(readFileSync(path)), '失败后覆盖了已有文件')
}
