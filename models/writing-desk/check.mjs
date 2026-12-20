import assert from 'node:assert/strict'
import { getBounds } from '@gltf-transform/functions'
import { bounds, measure, near, scene } from '../../tools/check/glb.mjs'

export function checkAssembly(doc, spec) {
  const root = scene(doc)
  const tol = spec.toleranceMm
  measure(root, spec.parts[spec.id], spec, spec.id)
  const nodes = new Map()
  root.traverse((node) => {
    if (!node.getMesh()) return
    const { instanceId: id } = node.getExtras()
    assert(id && !nodes.has(id), '书桌部件标识缺失或重复 ' + id)
    nodes.set(id, node)
  })

  function part(id, finish) {
    const node = nodes.get(id)
    assert(node, '书桌缺少 ' + id)
    for (const prim of node.getMesh().listPrimitives()) {
      const mat = prim.getMaterial()
      assert.equal(mat?.getName(), finish, id + ' 材质不符')
      if (finish === 'black-walnut') {
        assert(prim.getAttribute('TEXCOORD_0') && mat.getBaseColorTexture()?.getImage(), id + ' 缺少木纹或 UV')
      }
    }
    nodes.delete(id)
    return node
  }

  for (const [id, { sizeMm, centerMm }] of Object.entries(spec.layout)) {
    assert(nodes.has(id), '书桌缺少 ' + id)
    bounds(nodes.get(id), sizeMm, centerMm, tol, id)
  }
  for (const id of ['desktop', 'drawer-case', 'drawer-face', 'back-rail', 'left-rail', 'right-rail'])
    part(id, 'black-walnut')
  for (const id of ['drawer-pull', 'pull-left', 'pull-right', 'cable-ring', 'cable-cover'])
    part(id, 'satin-brass')
  part('writing-inlay', 'pine-leather')
  part('inlay-border', 'saddle-stitch')
  part('cable-liner', 'ebony')
  part('drawer-reveal', 'ebony')
  for (let i = 1; i <= spec.flutes; i++) part('flute-' + i, 'black-walnut')

  const [x, z] = spec.glideOffsetMm
  for (const side of ['left', 'right']) {
    for (const end of ['front', 'back']) {
      const suffix = '-' + end + '-' + side
      part('leg' + suffix, 'black-walnut')
      part('collar' + suffix, 'satin-brass')
      part('ferrule' + suffix, 'satin-brass')
      const { min, max } = getBounds(part('glide' + suffix, 'ebony'))
      near([(min[0] + max[0]) * 500, min[1] * 1000, (min[2] + max[2]) * 500],
        [side === 'left' ? -x : x, 0, end === 'front' ? z : -z], tol, '接地点 mm ' + suffix)
    }
  }
  assert(!nodes.size, '书桌包含未声明部件 ' + [...nodes.keys()])
}
