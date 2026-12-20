import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { cpSync, existsSync, mkdirSync, readFileSync, readdirSync, renameSync, writeFileSync } from 'node:fs'
import { relative, resolve } from 'node:path'
import { blender } from '../blender.mjs'

const digest = data => createHash('sha256').update(data).digest('hex')
const hash = path => digest(readFileSync(path))
const json = path => JSON.parse(readFileSync(path))

export function verify(dir, expected) {
  const manifest = json(dir + '/manifest.json')
  const { sha256, ...identity } = manifest
  assert.deepEqual(identity, expected, dir + '/manifest.json 来源或版本变化，请使用新版本')
  // 当前格式只交付所有依赖均内嵌的库，不接受外链文件或符号链接。
  assert.deepEqual(Object.keys(sha256), ['asset.blend'])
  const files = readdirSync(dir, { withFileTypes: true })
  assert(files.every(file => file.isFile()) && files.length === 2, dir + '/asset.blend 缺失或含额外依赖')
  assert.equal(hash(dir + '/asset.blend'), sha256['asset.blend'], dir + '/asset.blend 校验失败')
}

// 只记录实际构建输入。原生库不经过网页导出，生成的临时 .blend 也不作为源文件。
function sources(src, spec, final) {
  const files = existsSync(src + '/params.json') ? ['params.json'] : []
  if (spec.source !== 'three') {
    files.push(existsSync(src + '/blender/build.py') ? 'blender/build.py' : 'blender/' + spec.id + '.blend')
  }
  if (spec.source !== 'blender') {
    for (const file of readdirSync(src + '/three', { recursive: true, withFileTypes: true })) {
      if (file.isFile() && !file.name.startsWith('.')) files.push(relative(src, resolve(file.parentPath, file.name)))
    }
  }
  const hashes = Object.fromEntries(files.sort().map(file => [file, hash(src + '/' + file)]))
  hashes['tools/video/asset.py'] = hash('tools/video/asset.py')
  if (spec.source !== 'blender') hashes[spec.id + '.glb'] = hash(final)
  return hashes
}

export function videoPackage({src, spec, params, blend, final, out, dist, report, tmp, publishPaths}) {
  const { id, video: { version } } = spec
  const dest = dist + '/video/' + version
  const model = spec.source === 'blender' ? blend : null
  if (spec.source === 'blender') assert(model && existsSync(model), '缺少影片资产的 Blender 源工程')
  const identity = {
    id, version, blender: spec.blender, entry: 'asset.blend', collection: 'export',
    params: Object.fromEntries(params.map(p => [p.key, p.default])),
    sourceSha256: sources(src, spec, final),
  }
  const archive = report + '/video/' + version
  const dir = existsSync(dest) ? dest : out + '/video-' + version
  const script = 'tools/video/asset.py'
  if (dir !== dest) {
    if (existsSync(archive)) {
      verify(archive, identity)
      cpSync(archive, dir, { recursive: true })
    } else {
      mkdirSync(dir)
      blender(script, ['create',src+'/spec.json',dir+'/asset.blend',...(model ? [] : [final])], model, { quiet:true })
      const sha256 = { 'asset.blend': hash(dir + '/asset.blend') }
      writeFileSync(dir + '/manifest.json',JSON.stringify({...identity, sha256},null,2)+'\n')
    }
    mkdirSync(dist + '/video', {recursive:true})
    publishPaths.push([dir,dest])
  }
  verify(dir,identity)
  const moved = tmp+'/move/deeper/'+id
  cpSync(dir,moved,{recursive:true})
  verify(moved,identity)
  mkdirSync(report+'/video',{recursive:true})
  if (existsSync(archive)) {
    verify(archive, identity)
    assert.equal(hash(dir+'/manifest.json'), hash(archive+'/manifest.json'), '同版本清单冲突 ' + dest)
  } else {
    const record = tmp + '/verified'
    cpSync(dir, record, { recursive:true })
    publishPaths.push([record, archive])
  }
  blender(script,['link',src+'/spec.json',moved+'/asset.blend',report+'/video/link.json'],null,{quiet:true})
  renameSync(moved+'/asset.blend',tmp+'/missing.blend')
  assert.throws(()=>verify(moved,identity), /asset\.blend/)
  writeFileSync(moved+'/asset.blend','damaged')
  assert.throws(()=>verify(moved,identity), /asset\.blend 校验失败/)
  console.log('  '+version+' 迁移链接成功，已拦截缺失和损坏的 asset.blend')
}
