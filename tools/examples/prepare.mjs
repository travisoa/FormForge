// 纯源码检出后，按现有模型定义重建开发预览所需的缺失文件。
import { constants, copyFileSync, existsSync, mkdirSync, mkdtempSync, readFileSync } from 'node:fs'
import { dirname } from 'node:path'
import { blender } from '../blender.mjs'

function available(file, magic) {
  if (!existsSync(file)) return false
  if (readFileSync(file).readUInt32LE(0) !== magic) {
    throw new Error(file + ' 格式错误或仍是 Git LFS 指针，请检查本地文件。示例不会覆盖它。')
  }
  console.log('保留已有文件', file)
  return true
}

const env = 'shared/studio.exr'
if (!available(env, 0x01312f76)) blender('tools/examples/studio.py', [env], null, { quiet: true })

for (const id of ['shelf', 'writing-desk']) {
  const src = 'models/' + id
  const spec = src + '/spec.json'
  const { parts } = JSON.parse(readFileSync(spec, 'utf8'))
  for (const part of Object.keys(parts)) {
    const dest = src + '/exports/' + part + '.glb'
    if (available(dest, 0x46546c67)) continue
    mkdirSync('test-results', { recursive: true })
    const work = mkdtempSync('test-results/example-')
    const file = work + '/' + id + '.blend'
    const run = (script, args, input) => blender(script, args, input, { quiet: true })
    run(src + '/blender/build.py', ['--out', file])
    run('tools/check_model.py', [spec], file)
    run('tools/export.py', ['--spec', spec, '--part', part, '--out', work], file)
    const glb = work + '/' + part + '.glb'
    run('tools/check_bbox.py', ['--spec', spec, '--part', part, glb])
    mkdirSync(dirname(dest), { recursive: true })
    copyFileSync(glb, dest, constants.COPYFILE_EXCL)
    console.log('已生成', dest)
  }
}
console.log('预览资源已就绪，请运行 npm run dev。使用 npm run check 可与随附的基准图比对。')
