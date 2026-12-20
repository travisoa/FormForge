import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { copyFileSync, mkdirSync, readFileSync, readdirSync, rmSync, writeFileSync } from 'node:fs'
import { PNG } from 'pngjs'
import pixelmatch from 'pixelmatch'
import { blender } from '../blender.mjs'

export function validateRenderSpec(render) {
  assert(render, '缺少 spec.render')
  for (const key of ['width', 'height']) {
    assert(Number.isSafeInteger(render[key]) && render[key] > 0, '无效 render.' + key)
  }
  assert(Array.isArray(render.views), '缺少 render.views')
  assert.deepEqual(render.views.slice().sort(), ['angle', 'front'], '需要 angle 和 front 两个渲染视角')
  assert(
    Number.isFinite(render.maxDiffRatio) && render.maxDiffRatio >= 0 && render.maxDiffRatio < 1,
    '无效 render.maxDiffRatio',
  )
}

function decode(file, { width, height }) {
  const image = PNG.sync.read(readFileSync(file), { checkCRC: true })
  assert(image.width === width && image.height === height,
    `${file} 预期 ${width}×${height}，实测 ${image.width}×${image.height}`)
  return image.data
}

// 即使参考图本身损坏，也不能让纯色或透明渲染通过。
function checkImage(file, spec) {
  const data = decode(file, spec)
  const total = data.length / 4
  let sum = 0, squares = 0
  for (let i = 0; i < data.length; i += 4) {
    const luma = 0.2126 * data[i] + 0.7152 * data[i + 1] + 0.0722 * data[i + 2]
    sum += luma
    squares += luma * luma
    if (data[i + 3] !== 255) throw new Error(file + ' 包含透明像素')
  }
  const mean = sum / total
  const contrast = Math.sqrt(Math.max(0, squares / total - mean * mean))
  assert(contrast >= 5, `${file} 画面空白或对比度过低，亮度标准差 ${contrast.toFixed(2)} < 5`)
  return { data, mean, contrast }
}

export function verifyRenders(dir, baseline, report, spec, stats = {}) {
  const { views, width, height, maxDiffRatio } = spec
  const files = views.map(name => name + '.png')
  assert.deepEqual(readdirSync(dir).sort(), files.sort(), '渲染输出不完整或含多余文件')
  const errors = []
  let previous
  for (const name of views) {
    const file = name + '.png'
    try {
      const { data, mean, contrast } = checkImage(dir + '/' + file, spec)
      const reference = decode(baseline + '/' + file, spec)
      const diff = new PNG({ width, height })
      const pixels = pixelmatch(reference, data, diff.data, width, height, { threshold: 0.1 })
      const ratio = pixels / (width * height)
      stats[name] = { width, height, mean, contrast, pixels, ratio }
      writeFileSync(report + '/' + name + '-diff.png', PNG.sync.write(diff))
      console.log(`  ${name} · ${width}×${height} · 差异 ${pixels} px (${(100 * ratio).toFixed(4)}%)`)
      if (previous?.equals(data)) errors.push('两个渲染视角完全相同')
      previous = data
      if (ratio > maxDiffRatio) errors.push(`${name} 差异 ${pixels} px 超过 ${100 * maxDiffRatio}%`)
    } catch (error) {
      errors.push(file + ' · ' + error.message)
    }
  }
  if (errors.length) throw new Error(errors.join('\n') + '\n详见 ' + report)
}

export function renderModel({ src, spec, report }, glb, output) {
  const dir = report + '/render'
  mkdirSync(dir, { recursive: true })
  const result = { id: spec.id, passed: false, maxDiffRatio: spec.render.maxDiffRatio, views: {} }
  try {
    // 若 Blender 中途失败，报告目录里不能留下上次的候选图和差异图。
    for (const name of spec.render.views) {
      rmSync(dir + '/' + name + '.png', { force: true })
      rmSync(dir + '/' + name + '-diff.png', { force: true })
    }
    result.glbSha256 = createHash('sha256').update(readFileSync(glb)).digest('hex')
    blender('tools/render.py', ['--spec', src + '/spec.json', '--glb', glb, '--out', output], null, { quiet: true })
    for (const name of spec.render.views) {
      const file = name + '.png'
      copyFileSync(output + '/' + file, dir + '/' + file)
    }
    verifyRenders(output, src + '/preview/render', dir, spec.render, result.views)
    result.passed = true
  } catch (error) {
    result.error = error.message
    throw error
  } finally {
    writeFileSync(dir + '/report.json', JSON.stringify(result, null, 2) + '\n')
  }
}
