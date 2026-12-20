import { Box3, Group, Matrix4, Mesh, MeshStandardMaterial, Object3D, Vector3 } from 'three'
import { loadGlb } from '../../../shared/load-glb'
import { RoundedBoxGeometry } from 'three/addons/geometries/RoundedBoxGeometry.js'
import { validate, type ModelDef, type ParamSpec, type Values } from '../../../viewer/model'
import params from '../params.json'
import { oak } from './oak'

const definitions = params as ParamSpec[]
const postWidth = 0.032
const thickness = 0.028

function instance<T extends Object3D>(node: T, id: string) {
  node.name = id
  node.userData.instanceId = id
  return node
}

function mount(root: Group, id: string) {
  const feet = root.children.filter(child => child.userData.instanceId === id)
  if (feet.length !== 1) throw new Error(id + ' 实例缺失或重复')
  const sockets: Object3D[] = []
  feet[0].traverse(node => {
    if (node.userData.socketId === 'top') sockets.push(node)
  })
  if (sockets.length !== 1 || sockets[0].userData.accepts !== 'post') {
    throw new Error(id + ' / top 安装点缺失、重复或不接受 post')
  }
  sockets[0].updateWorldMatrix(true, false)
  return new Matrix4().copy(root.matrixWorld).invert().multiply(sockets[0].matrixWorld)
}

async function createShelf(p: Values) {
  const asset = await loadGlb(new URL('../exports/foot.glb', import.meta.url))
  const root = new Group()
  root.name = 'shelf'
  const footSize = new Box3().setFromObject(asset).getSize(new Vector3())
  const height = Number(p.heightMm) / 1000
  const depth = Number(p.depthMm) / 1000
  const metal = new MeshStandardMaterial({
    name: 'powder-coated-steel', color: 0x303b48, metalness: 0.42, roughness: 0.38,
  })
  const wood = oak()
  const corners: { foot: Group, post: Mesh, x: number, z: number, base: Vector3 }[] = []
  let upright: RoundedBoxGeometry | undefined
  for (const z of [1, -1]) {
    for (const x of [-1, 1]) {
      const corner = (z > 0 ? 'front' : 'back') + (x < 0 ? '-left' : '-right')
      const foot = instance(asset.clone(), 'foot-' + corner)
      root.add(foot)
      const socket = mount(root, foot.userData.instanceId)
      const base = new Vector3().setFromMatrixPosition(socket)
      const axis = new Vector3(0, 1, 0).transformDirection(socket)
      if (axis.y < 0.999999 || height <= base.y) throw new Error(corner + ' / top 无法竖直安装')
      const length = height - base.y
      upright ??= new RoundedBoxGeometry(postWidth, length, postWidth, 3, 0.004).translate(0, length / 2, 0)
      const post = instance(new Mesh(upright, metal), 'post-' + corner)
      post.quaternion.setFromRotationMatrix(new Matrix4().extractRotation(socket))
      root.add(post)
      corners.push({ foot, post, x, z, base })
    }
  }

  const boards: Mesh[] = []
  let previousWidth = 0
  let plank: RoundedBoxGeometry
  return (values: Values) => {
    const width = Number(values.widthMm) / 1000
    const count = Number(values.shelfCount)
    if (width !== previousWidth) {
      for (const { foot, post, x, z, base } of corners) {
        foot.position.set(x * (width - footSize.x) / 2, 0, z * (depth - footSize.z) / 2)
        post.position.copy(foot.position).add(base)
      }
      const span = width - footSize.x - postWidth
      plank?.dispose()
      plank = new RoundedBoxGeometry(span, thickness, depth, 3, 0.0035)
      for (const board of boards) board.geometry = plank
      previousWidth = width
    }
    while (boards.length > count) root.remove(boards.pop()!)
    while (boards.length < count) {
      const board = instance(new Mesh(plank, wood), 'board-' + (boards.length + 1))
      root.add(board)
      boards.push(board)
    }
    const bottom = 0.1
    boards.forEach((board, i) => {
      board.position.y = bottom + thickness / 2 + i * (height - thickness - bottom) / (count - 1)
    })
    return root
  }
}

let assembly: { depth: number, height: number, ready: ReturnType<typeof createShelf> } | undefined
const shelf: ModelDef = {
  id: 'shelf', name: '可调置物架', params: definitions,
  async build(values) {
    const checked = validate(definitions, values)
    const depth = Number(checked.depthMm)
    const height = Number(checked.heightMm)
    if (!assembly || assembly.depth !== depth || assembly.height !== height) {
      const ready = createShelf(checked)
      assembly = { depth, height, ready }
      ready.catch(() => {
        if (assembly?.ready === ready) assembly = undefined
      })
    }
    return (await assembly.ready)(checked)
  },
  dispose() { assembly = undefined },
}
export default shelf
