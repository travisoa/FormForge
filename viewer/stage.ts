import * as THREE from 'three'
import { OrbitControls } from 'three/addons/controls/OrbitControls.js'
import { EXRLoader } from 'three/addons/loaders/EXRLoader.js'
import views from '../shared/views.json'

function axes(canvas: HTMLCanvasElement, camera: THREE.Camera) {
  const ctx = canvas.getContext('2d')!
  ctx.clearRect(0, 0, 168, 168)
  const inverse = camera.quaternion.clone().invert()
  ctx.font = 'bold 22px sans-serif'
  ctx.textAlign = 'center'
  ctx.textBaseline = 'middle'
  const basis = ['X','Y','Z'].map((label, i) => ({
    dir: new THREE.Vector3().setComponent(i, 1).applyQuaternion(inverse),
    color: ['#cf5160', '#22845d', '#346bdd'][i], label,
  }))
  for (const { dir, color, label } of basis.sort((a,b) => a.dir.z - b.dir.z)) {
    ctx.fillStyle = ctx.strokeStyle = color
    ctx.lineWidth = 4
    ctx.beginPath()
    ctx.moveTo(84, 84)
    ctx.lineTo(84 + dir.x * 47, 84 - dir.y * 47)
    ctx.stroke()
    ctx.fillText(label, 84 + dir.x * 67, 84 - dir.y * 67)
  }
}

export async function stage() {
  const canvas = document.querySelector<HTMLCanvasElement>('#scene')!
  const renderer = new THREE.WebGLRenderer({ canvas, antialias: true, alpha: true })
  renderer.setPixelRatio(Math.min(devicePixelRatio, 2))
  renderer.toneMapping = THREE.AgXToneMapping
  renderer.toneMappingExposure = 1
  renderer.shadowMap.enabled = true
  renderer.shadowMap.type = THREE.PCFShadowMap
  const scene = new THREE.Scene()
  scene.environment = await new EXRLoader().loadAsync(new URL('../shared/studio.exr', import.meta.url).href)
  scene.environment.mapping = THREE.EquirectangularReflectionMapping
  const key = new THREE.DirectionalLight(0xfff7ef, 2)
  const lightPosition = new THREE.Vector3(-2, 5, 3)
  key.castShadow = true
  key.shadow.mapSize.set(2048, 2048)
  key.shadow.normalBias = 0.001
  key.shadow.radius = 5
  const floor = new THREE.Mesh(new THREE.PlaneGeometry(10, 10),
    new THREE.ShadowMaterial({ color: 0x40506a, opacity: 0.15 }))
  floor.rotation.x = -Math.PI / 2
  floor.receiveShadow = true
  const grid = new THREE.Mesh(new THREE.PlaneGeometry(8, 8), new THREE.ShaderMaterial({
    transparent: true, depthWrite: false,
    vertexShader: `
      varying vec2 pos;
      void main(){
        pos = position.xy;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.);
      }`,
    fragmentShader: `
      varying vec2 pos;
      void main(){
        vec2 cell = pos * 10.;
        vec2 d = abs(fract(cell + .5) - .5) / max(fwidth(cell), vec2(.0001));
        float a = (1. - smoothstep(.0, 1., min(d.x,d.y))) * (1. - smoothstep(.3, 2., length(pos)));
        gl_FragColor = vec4(.34,.43,.56,a * .21);
      }`,
  }))
  grid.rotation.x = -Math.PI / 2
  grid.position.y = -0.0001
  const box = new THREE.Box3()
  let distance = 5
  const outline = new THREE.Box3Helper(box, 0x346bdd)
  const wire = new THREE.MeshBasicMaterial({ color: 0x31496c, wireframe: true })
  const camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0.01, 100)
  const controls = new OrbitControls(camera, canvas)
  controls.minZoom = 0.35
  controls.maxZoom = 12
  scene.add(key, grid, floor, outline)
  const triad = document.querySelector<HTMLCanvasElement>('#axes')!
  const check = (id: string) => document.querySelector<HTMLInputElement>('#' + id)!.checked
  let model: THREE.Object3D | undefined
  function draw() {
    if (!model) return
    grid.visible = check('grid')
    outline.visible = check('bounds')
    floor.visible = !check('wire')
    scene.overrideMaterial = check('wire') ? wire : null
    renderer.render(scene, camera)
    axes(triad, camera)
  }
  grid.material.allowOverride = false
  for (const material of [outline.material].flat()) material.allowOverride = false
  controls.addEventListener('change', draw)
  document.querySelector('#display')!.addEventListener('change', draw)

  const buttons = document.querySelectorAll<HTMLButtonElement>('[data-view]')
  function highlight(name = '') {
    buttons.forEach(b => b.setAttribute('aria-pressed', String(b.dataset.view === name)))
  }
  let autoFit = true
  controls.addEventListener('start', () => {
    autoFit = false
    highlight()
  })
  function fit(view?: keyof typeof views) {
    if (!model) return
    autoFit = true
    const { clientWidth: w, clientHeight: h } = canvas
    if (!w || !h) return
    const direction = view ? new THREE.Vector3(...views[view]) : camera.position.clone().sub(controls.target)
    if (view) highlight(view)
    box.getCenter(controls.target)
    camera.position.copy(controls.target).addScaledVector(direction.normalize(), distance)
    camera.lookAt(controls.target)
    camera.updateMatrixWorld()
    const size = box.clone().applyMatrix4(camera.matrixWorldInverse).getSize(new THREE.Vector3())
    const margin = h < 500 ? 42 : 66
    const scale = Math.max(size.x / (w * 0.82), size.y / Math.max(1, (h - margin) * 0.86))
    camera.zoom = 1
    camera.left = -w * scale / 2
    camera.right = -camera.left
    camera.top = (h - margin) * scale / 2
    camera.bottom = camera.top - h * scale
    camera.updateProjectionMatrix()
    controls.update()
    draw()
  }
  buttons.forEach(b => b.onclick = () => fit(b.dataset.view as keyof typeof views))
  document.querySelector<HTMLButtonElement>('#fit')!.onclick = () => fit()
  new ResizeObserver(() => {
    renderer.setSize(canvas.clientWidth, canvas.clientHeight, false)
    fit()
  }).observe(canvas)
  return (object: THREE.Object3D, reset: boolean) => {
    if (model && model !== object) {
      scene.remove(model)
      release(model, object)
    }
    model = object
    if (object.parent !== scene) scene.add(object)
    object.traverse(child => {
      if (child instanceof THREE.Mesh) child.castShadow = child.receiveShadow = true
    })
    box.setFromObject(object, true)
    const size = box.getSize(new THREE.Vector3())
    // 保留小件的机位与阴影精度。主光指向原点，按最远的包围盒角点留边。
    const extent = Math.max(1.6, box.min.clone().negate().max(box.max).length() * 1.1)
    key.position.copy(lightPosition).multiplyScalar(Math.max(1, 2 * extent / lightPosition.length()))
    Object.assign(key.shadow.camera, {
      left: -extent, right: extent, bottom: -extent, top: extent,
      near: 0.1, far: Math.max(12, key.position.length() + extent),
    })
    key.shadow.camera.updateProjectionMatrix()
    floor.scale.setScalar(Math.max(1, extent / 2.5))
    const previousDistance = distance
    distance = Math.max(5, size.length())
    camera.far = Math.max(100, 2 * distance)
    const mm = (v: number) => String(Math.round(v * 10000) / 10)
    document.querySelector('#width')!.textContent = mm(size.x)
    document.querySelector('#depth')!.textContent = mm(size.z)
    document.querySelector('#height')!.textContent = mm(size.y)
    if (reset) fit('angle')
    else if (autoFit) fit()
    else {
      // 手动旋转或缩放后保留构图，只沿光轴后退以容纳变大的模型。
      if (distance !== previousDistance) {
        camera.position.sub(controls.target).setLength(distance).add(controls.target)
        camera.updateProjectionMatrix()
        controls.update()
      }
      draw()
    }
  }
}

function resourcesOf(object: THREE.Object3D) {
  const resources = new Set<{ dispose(): void }>()
  object.traverse(node => {
    if (!(node instanceof THREE.Mesh)) return
    resources.add(node.geometry)
    for (const material of [node.material].flat()) {
      resources.add(material)
      for (const v of Object.values(material)) if (v instanceof THREE.Texture) resources.add(v)
    }
  })
  return resources
}

export function release(object: THREE.Object3D, keep?: THREE.Object3D) {
  if (object === keep) return
  const resources = resourcesOf(object)
  if (keep) for (const item of resourcesOf(keep)) resources.delete(item)
  resources.forEach(item => item.dispose())
}
