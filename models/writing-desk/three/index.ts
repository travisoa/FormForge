import { loadGlb } from '../../../shared/load-glb'
import type { ModelDef, ParamSpec } from '../../../viewer/model'
import params from '../params.json'

const desk: ModelDef = {
  id: 'writing-desk',
  name: '砚台书桌',
  params: params as ParamSpec[],
  build: () => loadGlb(new URL('../exports/writing-desk.glb', import.meta.url)),
}

export default desk
