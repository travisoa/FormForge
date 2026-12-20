import GUI from 'lil-gui'
import { Scene, type Object3D } from 'three'
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js'
import { createElement, ChevronDown, Download, Maximize, Box, SlidersHorizontal, RotateCcw, Ruler, Eye, Mouse } from 'lucide'
import { type ModelDef, type Values, validate } from './model'
import { release, stage } from './stage'

const icons = { down: ChevronDown, download: Download, fit: Maximize, box: Box,
  sliders: SlidersHorizontal, reset: RotateCcw, ruler: Ruler, eye: Eye, mouse: Mouse }
document.querySelectorAll<HTMLElement>('[data-icon]').forEach(node => {
  node.replaceWith(createElement(icons[node.dataset.icon as keyof typeof icons],
    { width: 18, height: 18, 'stroke-width': 1.8, 'aria-hidden': 'true' }))
})

const status = document.querySelector('output')!
const picker = document.querySelector('select')!
const download = document.querySelector<HTMLButtonElement>('#export')!
const reset = document.querySelector<HTMLButtonElement>('#reset')!
function report(error: unknown) {
  status.textContent = error instanceof Error ? error.message : String(error)
  console.error(error)
}

export function start(entries: Promise<ModelDef[]>, development = false) {
  main(entries, development).catch(report)
}

async function main(entries: Promise<ModelDef[]>, development: boolean) {
  const models = new Map<string, ModelDef>()
  for (const def of await entries) {
    if (models.has(def.id)) throw new Error('模型 ID 重复 · ' + def.id)
    picker.add(new Option(def.name, def.id))
    models.set(def.id, def)
  }
  if (!models.size) throw new Error('没有找到模型入口')
  if (!development) {
    const title = document.createElement('span')
    title.textContent = picker.selectedOptions[0].text
    picker.parentElement!.replaceChildren(title)
    document.title = title.textContent + ' · 3D Modelling'
  }
  const show = await stage()
  let active: { model: ModelDef, object: Object3D, gui: GUI, values: Values, applied: Values } | undefined
  let revision = 0
  function panel(model: ModelDef, values: Values) {
    const gui = new GUI({ container: document.querySelector('#gui')!, injectStyles: false })
    for (const p of model.params.filter(item => item.scope === 'web')) {
      // 没有下限时 lil-gui 默认按零或上限取整，改用参数默认值作为步长起点。
      const step = p.step
      const control = p.options ? gui.add(values, p.key, p.options)
        : gui.add(values, p.key, p.min, p.max, p.min == null ? undefined : step)
      control.onChange((value: unknown) => {
        if (p.min == null && step != null && typeof p.default === 'number' && typeof value === 'number') {
          const delta = Math.round((value - p.default) / step)
          values[p.key] = Number((p.default + delta * step).toPrecision(15))
        }
        void update()
      })
      control.name(p.label ?? p.key)
      control.domElement.dataset.param = p.key
      if (p.unit) control.domElement.dataset.unit = p.unit
      if (p.min != null && p.max != null) {
        const range = document.createElement('div')
        range.className = 'limits'
        for (const v of [p.min, p.max]) {
          const label = document.createElement('span')
          label.textContent = String(v)
          range.appendChild(label)
        }
        control.domElement.appendChild(range)
      }
    }
    return gui
  }

  function restore(values: Values) {
    if (!active) return
    Object.assign(active.values, values)
    // lil-gui 不会刷新仍有焦点的文本框。
    active.gui.domElement.querySelector<HTMLInputElement>('input:focus')?.blur()
    active.gui.controllers.forEach(controller => controller.updateDisplay())
  }

  async function update(next?: ModelDef) {
    const request = ++revision
    const model = next ?? active!.model
    download.disabled = true
    status.textContent = '正在加载模型…'
    if (next) {
      picker.disabled = reset.disabled = true
      if (active) active.gui.domElement.inert = true
    }
    try {
      const applied = validate(model.params, next ? {} : active!.values)
      const object = await model.build(applied)
      if (request !== revision) {
        release(object, active?.object)
        return
      }
      show(object, !!next)
      if (next) {
        // 只有新模型已就绪，才切换面板并放弃上一件作品的缓存。
        const values = { ...applied }
        const gui = panel(model, values)
        active?.gui.destroy()
        if (active && active.model !== model) active.model.dispose?.()
        active = { model, object, gui, values, applied }
        document.querySelector<HTMLElement>('#params')!.hidden = !gui.controllers.length
      } else {
        active!.object = object
        active!.applied = applied
      }
      status.textContent = ''
    } catch (error) {
      if (request !== revision) return
      if (active) {
        picker.value = active.model.id
        restore(active.applied)
      }
      report(error)
    } finally {
      if (request === revision) {
        if (active) active.gui.domElement.inert = false
        picker.disabled = reset.disabled = false
        download.disabled = !active
      }
    }
  }
  const select = () => update(models.get(picker.value)!)
  picker.onchange = select
  reset.onclick = () => {
    if (!active) return void select()
    restore(validate(active.model.params))
    void update()
  }
  download.onclick = async () => {
    if (!active) return
    const { model, gui, object } = active
    const id = model.id
    download.disabled = picker.disabled = reset.disabled = true
    gui.domElement.inert = true
    try {
      const scene = new Scene()
      scene.add(object.clone())
      const glb = await new GLTFExporter().parseAsync(scene, { binary: true })
      if (!(glb instanceof ArrayBuffer)) throw new Error('导出 GLB 失败')
      const a = document.createElement('a')
      a.href = URL.createObjectURL(new Blob([glb], { type: 'model/gltf-binary' }))
      a.download = id + '.glb'
      a.click()
      status.textContent = ''
      setTimeout(() => URL.revokeObjectURL(a.href), 10000)
    } catch (error) {
      report(error)
    } finally {
      gui.domElement.inert = false
      download.disabled = picker.disabled = reset.disabled = false
    }
  }
  const id = new URLSearchParams(location.search).get('model')
  if (id && models.has(id)) picker.value = id
  await select()
}
