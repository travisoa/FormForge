import type { Object3D } from 'three'

export interface ParamSpec {
  key: string
  label?: string
  type: 'number' | 'integer' | 'boolean' | 'enum'
  scope: 'web' | 'design'
  unit?: 'mm' | 'deg'
  min?: number
  max?: number
  step?: number
  options?: string[]
  default: number | string | boolean
}

export type Values = Record<string, unknown>
export interface ModelDef {
  id: string
  name: string
  params: ParamSpec[]
  build(params: Values): Promise<Object3D>
  dispose?(): void
}

export function validate(specs: ParamSpec[], overrides: Values = {}) {
  const values: Values = {}
  for (const p of specs) {
    const fail = () => { throw new Error('参数定义或取值无效 · ' + p.key) }
    if (!p.key || p.key in values || !['web', 'design'].includes(p.scope)) fail()
    if (p.unit && !['mm', 'deg'].includes(p.unit)) fail()
    if (p.key.endsWith('Mm') && p.unit !== 'mm') fail()
    const value = Object.hasOwn(overrides, p.key) ? overrides[p.key] : p.default
    for (const v of [p.default, value]) {
      if (p.type === 'boolean') {
        if (typeof v !== 'boolean') fail()
      } else if (p.type === 'enum') {
        if (typeof v !== 'string' || !p.options?.includes(v)) fail()
      } else {
        if (typeof v !== 'number' || !Number.isFinite(v) ||
            !['integer', 'number'].includes(p.type) ||
            (p.type === 'integer' && !Number.isInteger(v)) ||
            (p.unit === 'mm' && p.min == null && v <= 0) ||
            (p.min != null && (!Number.isFinite(p.min) || v < p.min)) ||
            (p.max != null && (!Number.isFinite(p.max) || v > p.max))) return fail()
        if (p.step != null) {
          const n = (v - (p.min ?? Number(p.default))) / p.step
          if (!Number.isFinite(p.step) || p.step <= 0 || !Number.isFinite(n) || Math.abs(n - Math.round(n)) > 1e-7) fail()
        }
      }
    }
    values[p.key] = value
  }
  for (const key of Object.keys(overrides)) {
    if (!Object.hasOwn(values, key)) throw new Error('未知参数 · ' + key)
  }
  return values
}
