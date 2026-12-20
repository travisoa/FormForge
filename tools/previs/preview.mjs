import { build } from 'vite'
import { existsSync, mkdirSync, mkdtempSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { gzipSync } from 'node:zlib'
import { blender } from '../blender.mjs'

const custom = process.argv[2]
if (custom && (!custom.endsWith('.blend') || !existsSync(custom))) throw Error('请指定有效的 .blend 路径')
if (!custom && !existsSync('models/writing-desk/exports/writing-desk.glb')) {
  throw Error('请先运行 node tools/examples/prepare.mjs')
}
mkdirSync('test-results', {recursive:true})
const dir = mkdtempSync(resolve('test-results/previs-'))
const file = custom ? resolve(custom) : dir + '/desk.blend'
if (!custom) blender('tools/previs/desk.py', [file], null, {quiet:true})
blender('tools/previs/extract.py', [dir], file, {quiet:true})
const track = JSON.parse(readFileSync(dir + '/track.json','utf8'))
const mesh = gzipSync(readFileSync(dir + '/scene.glb')).toString('base64')
const [result] = await build({configFile:false, publicDir:false, logLevel:'error', build:{
  write:false, lib:{entry:resolve('tools/previs/app.js'), name:'Previs', formats:['iife']},
  minify:true, target:'es2022'
}})
const chunks = result.output.filter(x => x.type === 'chunk')
if (chunks.length !== 1) throw Error('预演须打包为单一脚本')
const page = readFileSync('tools/previs/index.html', 'utf8')
  .replace('/*data*/', () => JSON.stringify({track,mesh,camera:{lens:track.lens}}).replaceAll('<','\\u003c'))
  .replace('/*bundle*/', () => chunks[0].code.replace(/<\/script/gi,'<\\/script'))
writeFileSync(dir + '/index.html', page, {flag:'wx'})
console.log('本地预演', dir + '/index.html')
