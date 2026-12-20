import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// 每次加载返回独立的场景，避免切换作品时重新使用已释放的材质或贴图。
export async function loadGlb(url: URL) {
  return (await new GLTFLoader().loadAsync(url.href)).scene
}
