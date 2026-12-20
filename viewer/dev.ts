import { start } from './main'
import type { ModelDef } from './model'

const entries = import.meta.glob<{ default: ModelDef }>('@models/*/three/index.ts')
start(Promise.all(Object.values(entries).map(async (load) => (await load()).default)), true)
