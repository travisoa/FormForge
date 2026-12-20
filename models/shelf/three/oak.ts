import { CanvasTexture, MeshStandardMaterial, SRGBColorSpace } from 'three'

// 固定种子的横向木纹，作为内嵌贴图随当前配置导出。
export function oak() {
  const canvas = document.createElement('canvas')
  const w = canvas.width = 1024
  const h = canvas.height = 512
  const ctx = canvas.getContext('2d')!
  const pixels = ctx.createImageData(w, h)
  let seed = 42
  const noise = () => (seed = seed * 16807 % 2147483647) / 2147483647 - 0.5
  const grain = Array.from({ length: h + 64 }, () => noise() * 14)
  for (let y = 0; y < h; y++) {
    for (let x = 0; x < w; x++) {
      const t = y + 24 + 7 * Math.sin(x / 230 + y / 87) + 2 * Math.cos(x / 80 + y / 51)
      const shade = grain[Math.floor(t)] + 4 * Math.sin(t / 5) + 3 * Math.sin(t / 13) + noise() * 10
      const i = (y * w + x) * 4
      pixels.data[i] = 207 + shade
      pixels.data[i + 1] = 158 + shade
      pixels.data[i + 2] = 105 + shade
      pixels.data[i + 3] = 255
    }
  }
  ctx.putImageData(pixels, 0, 0)
  const map = new CanvasTexture(canvas)
  map.colorSpace = SRGBColorSpace
  map.anisotropy = 4
  return new MeshStandardMaterial({ name: 'natural-oak', map, roughness: 0.55 })
}
