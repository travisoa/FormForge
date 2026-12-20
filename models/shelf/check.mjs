import assert from 'node:assert/strict'
import { bounds, measure, near, scene, socketCheck } from '../../tools/check/glb.mjs'

export function configurations(params) {
  const width = params.find((p) => p.key === 'widthMm')
  const count = params.find((p) => p.key === 'shelfCount')
  assert.deepEqual(
    params
      .filter((p) => p.scope === 'web')
      .map((p) => p.key)
      .sort(),
    ['shelfCount', 'widthMm'],
  )
  assert.deepEqual([width.min, width.max, count.min, count.max], [600, 1200, 2, 6])
  return [600, 800, 1200, 1000].flatMap((widthMm) => [2, 4, 6].map((shelfCount) => ({ widthMm, shelfCount })))
}

export function checkAssembly(doc, spec, values = {}) {
  const { widthMm: w = spec.assembled.widthMm, shelfCount: count = spec.layout.boards } = values
  const { heightMm: h, depthMm: d } = spec.assembled
  const { postWidthMm: p, boardThicknessMm: t, bottomMm: b } = spec.layout
  const foot = spec.parts.foot
  const tol = spec.toleranceMm
  const root = scene(doc)
  measure(root, { ...spec.assembled, widthMm: w }, spec, '整架')
  const parts = new Map()
  let meshes = 0,
    sockets = 0
  root.traverse((node) => {
    if (node.getMesh()) meshes++
    if ('socketId' in node.getExtras() || 'accepts' in node.getExtras()) sockets++
    const { instanceId: id } = node.getExtras()
    if (id === undefined) return
    assert(id && !parts.has(id), 'instanceId 缺失或重复 ' + id)
    parts.set(id, node)
  })
  const shared = new Map()
  function part(id, type) {
    const node = parts.get(id)
    assert(node, id + ' 实例缺失')
    const list = []
    node.traverse((child) => {
      if (child.getMesh()) list.push(child.getMesh())
    })
    assert.equal(list.length, 1, id + ' 应有一个网格')
    const mesh = list[0]
    assert(
      mesh.listPrimitives().every((prim) => prim.getMaterial() && prim.getMode() === 4),
      id + ' 材质或三角网格缺失',
    )
    if (!shared.has(type)) shared.set(type, mesh)
    assert(shared.get(type) === mesh, id + ' 未共享几何和材质')
    return node
  }
  for (const sx of [-1, 1])
    for (const sz of [1, -1]) {
      const corner = (sz > 0 ? 'front' : 'back') + (sx < 0 ? '-left' : '-right')
      const id = 'foot-' + corner
      const pad = part(id, 'foot')
      const x = (sx * (w - foot.widthMm)) / 2,
        z = (sz * (d - foot.depthMm)) / 2
      bounds(pad, [foot.widthMm, foot.heightMm, foot.depthMm], [x, foot.heightMm / 2, z], tol, id)
      near(
        Array.from(pad.getWorldTranslation(), (n) => n * 1000),
        [x, 0, z],
        tol,
        id + ' 原点',
      )
      socketCheck(pad, id, foot.sockets, [x, 0, z], tol)
      const postId = 'post-' + corner
      const post = part(postId, 'post')
      const [dx, y, dz] = foot.sockets.top.positionMm
      near(
        Array.from(post.getWorldTranslation(), (n) => n * 1000),
        [x + dx, y, z + dz],
        tol,
        postId + ' 起点',
      )
      bounds(post, [p, h - y, p], [x + dx, (h + y) / 2, z + dz], tol, postId)
    }
  for (let i = 0; i < count; i++) {
    const id = 'board-' + (i + 1)
    bounds(
      part(id, 'board'),
      [w - foot.widthMm - p, t, d],
      [0, b + t / 2 + (i * (h - t - b)) / (count - 1), 0],
      tol,
      id,
    )
  }
  assert.equal(parts.size, 8 + count, '零件总数异常')
  assert.equal(meshes, parts.size, '装配体存在多余网格')
  assert.equal(sockets, 4, '安装点总数异常')
  assert.equal(doc.getRoot().listCameras().length, 0, '导出包含相机')
  assert.equal(doc.getRoot().listTextures().length, 1, '应保留木纹贴图')
}
