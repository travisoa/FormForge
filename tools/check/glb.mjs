import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { readFileSync, statSync, writeFileSync } from 'node:fs'
import { NodeIO } from '@gltf-transform/core'
import { ALL_EXTENSIONS } from '@gltf-transform/extensions'
import { getBounds, inspect, weld } from '@gltf-transform/functions'
import { validateBytes } from 'gltf-validator'

export const io = new NodeIO().registerExtensions(ALL_EXTENSIONS)
const mm = (vector) => Array.from(vector, (v) => v * 1000)
export const scene = (doc) => doc.getRoot().getDefaultScene() ?? doc.getRoot().listScenes()[0]

export function near(actual, expected, tolerance, label) {
  assert(
    actual.length === expected.length && actual.every((n, i) => Math.abs(n - expected[i]) <= tolerance),
    `${label} 预期 [${expected}] ± ${tolerance}，实测 [${actual}]`,
  )
}

export function bounds(node, size, center, tol, label) {
  const { min, max } = getBounds(node)
  near(mm(max.map((n, i) => n - min[i])), size, tol, label + ' 尺寸 XYZ mm')
  near(mm(max.map((n, i) => (n + min[i]) / 2)), center, tol, label + ' 中心 XYZ mm')
}

export function measure(node, target, spec, label) {
  const { widthMm: w, heightMm: h, depthMm: d } = target
  bounds(node, [w, h, d], [0, h / 2, 0], spec.toleranceMm, label)
}

export function socketCheck(node, label, expected, origin, tol) {
  const seen = new Set()
  node.traverse((child) => {
    const { socketId: key, accepts } = child.getExtras()
    if (key === undefined && accepts === undefined) return
    assert(key && Object.hasOwn(expected, key) && !seen.has(key), `${label}/${key} 安装点标识缺失、重复或未声明`)
    seen.add(key)
    const socket = expected[key]
    assert.equal(accepts, socket.accepts, `${label}/${key} 预期 accepts=${socket.accepts} 实测 ${accepts}`)
    near(
      mm(child.getWorldTranslation()),
      socket.positionMm.map((n, i) => n + origin[i]),
      tol,
      label + '/' + key,
    )
    const actual = Array.from(child.getWorldRotation())
    const rotation = socket.rotation ?? [0, 0, 0, 1]
    // q 和 -q 代表同一旋转。对齐符号后仍沿用原有的分量容差。
    const dot = actual.reduce((sum, n, i) => sum + n * rotation[i], 0)
    near(dot < 0 ? actual.map(n => -n) : actual, rotation, 1e-5, label + '/' + key + ' 朝向')
  })
  for (const key of Object.keys(expected)) assert(seen.has(key), label + '/' + key + ' 缺少安装点')
}

export function partCheck(doc, spec, id) {
  const part = spec.parts[id]
  measure(scene(doc), part, spec, id)
  socketCheck(scene(doc), id, part.sockets ?? {}, [0, 0, 0], spec.toleranceMm)
}

function cli(command, file) {
  return execFileSync('node_modules/.bin/gltf-transform', [command, file, '--format', 'csv'], { encoding: 'utf8' })
}

export async function load(file, full = false) {
  const bytes = readFileSync(file)
  const report = await validateBytes(new Uint8Array(bytes))
  assert.equal(
    report.issues.numErrors,
    0,
    file + ' glTF 错误 ' + JSON.stringify(report.issues.messages.filter((m) => !m.severity).slice(0, 4)),
  )
  assert(!report.info?.resources?.some((r) => r.storage === 'external'), file + ' 依赖外部资源')
  if (full) cli('validate', file)
  const doc = await io.readBinary(bytes)
  assert.equal(doc.getRoot().listScenes().length, 1, file + ' 应恰有一个场景')
  return doc
}

export function budget(doc, file, web, reportPath) {
  const stats = inspect(doc)
  const { maxBytes = 5000000, maxTriangles = 500000, maxTextureSize = 2048 } = web
  const bytes = statSync(file).size
  const triangles = stats.meshes.properties.reduce((n, m) => n + m.glPrimitives * m.instances, 0)
  assert(bytes <= maxBytes, `${file} 预算 ${maxBytes} B，实测 ${bytes} B`)
  assert(triangles <= maxTriangles, `${file} 预算 ${maxTriangles} 三角面，实测 ${triangles}`)
  for (const texture of stats.textures.properties) {
    const size = texture.resolution.split('x').map(Number)
    assert(
      size.length === 2 && size.every((n) => n > 0 && n <= maxTextureSize),
      `${file} 贴图上限 ${maxTextureSize}，实测 ${texture.resolution}`,
    )
  }
  writeFileSync(reportPath, cli('inspect', file))
  console.log(`  ${file} · ${bytes} B · ${triangles} 三角面`)
}

// 同一节点下的属性和子树按标识核对，名称允许由导入器重写。
function hierarchy(node) {
  const { instanceId, socketId, accepts } = node.getExtras()
  return {
    instanceId,
    socketId,
    accepts,
    mesh: !!node.getMesh(),
    transform: Array.from(node.getWorldMatrix(), (x) => Math.round(x * 1e6) || 0),
    children: node.listChildren().map(hierarchy),
  }
}

export async function optimize(input, output, verify) {
  const original = await load(input, true)
  verify(original)
  const before = scene(original).listChildren().map(hierarchy)
  // 只合并属性逐位相同的顶点，不合并节点，不清理 Empty。
  await original.transform(weld())
  await io.write(output, original)
  const result = await load(output, true)
  verify(result)
  assert.deepEqual(scene(result).listChildren().map(hierarchy), before, output + ' 优化后层级或安装点变化')
  return result
}
