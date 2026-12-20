import { blender } from './blender.mjs'

const args = process.argv.slice(2)
const check = (...files) => blender('tools/check_bbox.py', ['--spec', 'models/shelf/spec.json', ...files])
if (args.length) {
  check(...args)
} else {
  check('--part', 'foot', 'models/shelf/exports/foot.glb')
  check('dist/shelf/shelf.glb')
}
