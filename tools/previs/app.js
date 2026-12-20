import {createRenderer} from './render.js'

const label = document.querySelector('output')
async function start() {
  const shot = JSON.parse(document.getElementById('shot').textContent)
  const count = shot.track.frames.length
  const input = document.querySelector('input')
  const play = document.querySelector('button')
  const engine = createRenderer(document.querySelector('canvas'))
  engine.resize(640)
  const view = await engine.load(shot)
  input.max = count
  let request
  function seek(i) {
    view.draw(i)
    input.value = i+1
    label.textContent = (i+1) + ' / ' + count
  }
  function stop() {
    cancelAnimationFrame(request)
    request = undefined
    play.textContent = '播放'
  }
  input.oninput = () => {stop(); seek(input.valueAsNumber-1)}
  play.onclick = () => {
    if (request !== undefined) return stop()
    const start = input.valueAsNumber % count ? input.valueAsNumber-1 : 0
    const origin = performance.now()
    function tick(now) {
      const i = start + Math.floor(Math.max(0, now-origin)*shot.track.fps/1000)
      seek(Math.min(count-1,i))
      if (i >= count-1) return stop()
      request = requestAnimationFrame(tick)
    }
    play.textContent = '暂停'
    request = requestAnimationFrame(tick)
  }
  seek(0)
  engine.sync()
  input.disabled = play.disabled = false
}
start().catch(error => {label.textContent = '加载失败 ' + error.message})
