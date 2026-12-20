import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { mkdtempSync, readFileSync, mkdirSync, statSync } from 'node:fs'
import { resolve } from 'node:path'
import { blender } from '../blender.mjs'

const inputs = resolve(process.argv[2] ?? 'tools/video/fixtures/dolly.json')
const tracks = resolve(process.argv[3] ?? 'tools/video/fixtures/track.json')
const actions = resolve(process.argv[4] ?? 'tools/video/fixtures/action.json')
const missing = [inputs, tracks, actions].filter(file => !statSync(file, { throwIfNoEntry: false })?.isFile())
if (missing.length) {
  console.error('缺少运镜测试参数\n' + missing.join('\n') +
    '\n请检查 tools/video/fixtures/ 或运行 npm run test:video -- <cases.json> <motion.json> <action.json>')
  process.exit(1)
}
mkdirSync('test-results/video', { recursive: true })
const root = mkdtempSync(resolve('test-results/video/motion-'))
const templates = root + '/templates.blend'
const sha = () => createHash('sha256').update(readFileSync(templates)).digest('hex')
blender('shared/blender/templates.py', [templates], null, { quiet: true })
const original = sha()
const test = mode => blender('tools/video/motion_test.py', [templates, inputs, root + '/motion.json', mode],
  null, { quiet: true })
test('valid')
for (const [mode, arg] of [['bad-frames','first'], ['zero','direction'], ['missing','target'], ['animated-lens','camera']]) {
  assert.throws(() => test(mode), new RegExp(mode + '.*' + arg))
  console.log('  已拦截', mode)
}
assert.equal(sha(), original, '模板被回写')
console.log('PASS 独立追加、重新绑定、推镜和异常输入', root)

const runTrack = mode => blender('tools/video/track_test.py', [tracks, root + '/tracks.json', mode],
  null, { quiet: true })
runTrack('valid')
for (const [name, param] of Object.entries({
  'slide-zero': 'direction', 'slide-frames': 'first', 'orbit-radius': 'radiusMm',
  'orbit-sweep': 'sweepDeg', 'orbit-target': 'center', 'orbit-frames': 'first', 'orbit-unlinked': 'camera',
})) {
  assert.throws(() => runTrack(name), new RegExp(name + '.*' + param))
  console.log('  已拦截', name)
}
console.log('PASS 横移、升降、环绕、反向跨界与重复构建', root)

const runAction = mode => blender('tools/video/action_test.py', [actions, root + '/actions.json', mode],
  null, { quiet: true })
runAction('valid')
for (const [name, param] of Object.entries({
  'pan-static': 'panDeg', 'pan-tilt-range': 'tiltDeg', 'pan-frames': 'first',
  'follow-target': 'target', 'follow-static': 'target', 'follow-offset': 'offsetMm',
  'rack-target': 'target', 'rack-plane': 'depth', 'rack-frames': 'pullFirst', 'rack-fstop': 'fstop',
  'rack-unlinked': 'camera',
})) {
  assert.throws(() => runAction(name), new RegExp(name + '.*' + param))
  console.log('  已拦截', name)
}
console.log('PASS 摇摄、纯俯仰、闭合路径跟拍、双向切焦与重复构建', root)
