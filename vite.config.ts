import { defineConfig } from 'vite'
import { resolve } from 'node:path'

const root = import.meta.dirname
export default defineConfig({
  root: resolve(root, 'viewer'),
  resolve: { alias: { '@models': resolve(root, 'models') } },
  server: { fs: { allow: [root] } },
})
