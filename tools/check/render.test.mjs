import assert from 'node:assert/strict'
import { copyFileSync, mkdirSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import test from 'node:test'
import { PNG } from 'pngjs'
import { validateRenderSpec, verifyRenders } from './render.mjs'

const spec = JSON.parse(readFileSync('models/shelf/spec.json')).render
const baseline = 'models/shelf/preview/render'

function fixture(t) {
  mkdirSync('test-results', { recursive: true })
  const tmp = mkdtempSync('test-results/render-test-')
  t.after(() => rmSync(tmp, { recursive: true, force: true }))
  const dir = tmp + '/output'
  mkdirSync(dir)
  for (const name of spec.views) copyFileSync(baseline + '/' + name + '.png', dir + '/' + name + '.png')
  return { dir, verify: () => verifyRenders(dir, baseline, tmp, spec) }
}

test('拒绝缺失视角和无效差异上限', () => {
  assert.throws(() => validateRenderSpec({ ...spec, views: ['front'] }), /视角/)
  assert.throws(() => validateRenderSpec({ ...spec, maxDiffRatio: 1 }), /maxDiffRatio/)
})

test('缺失或损坏的 PNG 不能通过', t => {
  const { dir, verify } = fixture(t)
  rmSync(dir + '/front.png')
  assert.throws(verify, /输出不完整/)
  writeFileSync(dir + '/front.png', 'broken')
  assert.throws(verify, /front\.png/)
})

test('拒绝透明图、纯色图和错误分辨率', t => {
  const { dir, verify } = fixture(t)
  const blank = new PNG({ width: spec.width, height: spec.height })
  const save = () => writeFileSync(dir + '/angle.png', PNG.sync.write(blank))
  blank.data.fill(0)
  save()
  assert.throws(verify, /透明像素/)
  blank.data.fill(255)
  save()
  assert.throws(verify, /画面空白/)
  copyFileSync('models/shelf/preview/angle.png', dir + '/angle.png')
  assert.throws(verify, /实测 1360×880/)
})

test('即使图像能解码，也要识别重复视角和外观偏差', t => {
  const { dir, verify } = fixture(t)
  copyFileSync(baseline + '/angle.png', dir + '/front.png')
  assert.throws(verify, /两个渲染视角完全相同/)
  copyFileSync(baseline + '/front.png', dir + '/angle.png')
  assert.throws(verify, /差异 .*超过/)
})
