import { mkdirSync, mkdtempSync, renameSync, rmSync } from 'node:fs'
import { blender } from './blender.mjs'

const src = 'models/shelf'
mkdirSync('dist/shelf', { recursive: true })
mkdirSync(src + '/exports', { recursive: true })
const tmp = mkdtempSync('dist/shelf/.build-')
try {
  const file = tmp + '/shelf.blend'
  blender(src + '/blender/build.py', ['--out', file])
  blender('tools/export.py', ['--spec', src + '/spec.json', '--part', 'foot', '--out', tmp], file)
  renameSync(tmp + '/foot.glb', src + '/exports/foot.glb')
  renameSync(tmp + '/foot.stl', 'dist/shelf/foot.stl')
} finally {
  rmSync(tmp, { recursive: true, force: true })
}
