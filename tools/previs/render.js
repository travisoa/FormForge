import * as T from 'three'
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js'

// 在半浮点线性颜色上按镜头焦距、光圈、物距估计弥散圆，最后统一映射到显示器。
const fragmentShader = `
varying vec2 tex;
uniform sampler2D rgb, depthMap;
uniform float focus, focal, fstop, sensor;
uniform vec2 planes;
float distanceAt(vec2 p){
  return planes.x / (planes.y - texture2D(depthMap,p).r);
}
void main(){
  float z=distanceAt(tex);
  float r=.5*focal*focal*abs(focus-z)/(z*fstop*(focus-focal)*sensor);
  r=min(.022,sqrt(r*r+.0025*.0025));
  vec3 c=texture2D(rgb,tex).rgb;
    float n=1.;
    for(int i=1;i<=18;i++) {
      float a=float(i)*2.399963;
      vec2 uv=tex+vec2(cos(a),1.777778*sin(a))*sqrt(float(i)/18.)*r;
      float w=mix(1.,smoothstep(-.12,-.04,distanceAt(uv)-z),smoothstep(.003,.013,r));
      c+=texture2D(rgb,uv).rgb*w;
      n+=w;
    }
    c/=n;
  // 预演用近似接触阴影。用对称深度差减轻平面自身遮蔽。
  float occ=0.;
  for(int k=0;k<12;k++){
    float a=2.39996*float(k);
    float r=.005+float(k)*.003;
    vec2 d=vec2(cos(a),sin(a)*1.77778)*r;
    vec2 neighbors=vec2(distanceAt(tex+d),distanceAt(tex-d));
    vec2 dz=z-neighbors;
    vec2 w=smoothstep(vec2(.001),vec2(.009),dz)*(1.-smoothstep(vec2(.065),vec2(.24),dz));
    occ+=max(w.x,w.y)*smoothstep(.004,.024, z*z*(1./neighbors.x+1./neighbors.y-2./z));
  }
  c*=1.-min(.42,occ*.045);
  gl_FragColor=vec4(c,1.);
  #include <tonemapping_fragment>
  #include <colorspace_fragment>
  gl_FragColor.rgb=(gl_FragColor.rgb-.48)*1.14+.48;
  float y=dot(gl_FragColor.rgb,vec3(.21,.72,.07));
  gl_FragColor.rgb=mix(vec3(y),gl_FragColor.rgb,1.09);
}`

export function createRenderer(canvas) {
  const renderer=new T.WebGLRenderer({canvas,alpha:false,powerPreference:'high-performance'})
  renderer.toneMapping=T.AgXToneMapping
  renderer.toneMappingExposure=1
  renderer.shadowMap.enabled=true
  renderer.shadowMap.type=T.VSMShadowMap
  const target=new T.WebGLRenderTarget(384,216,{
    type:renderer.extensions.has('EXT_color_buffer_float')?T.HalfFloatType:T.UnsignedByteType,
    depthTexture:new T.DepthTexture(384,216), samples:0
  })
  const camera=new T.PerspectiveCamera()
  camera.matrixAutoUpdate=false
  const screen=new T.OrthographicCamera(-1,1,1,-1,0,1)
  const uniforms={rgb:{value:target.texture},depthMap:{value:target.depthTexture},
    planes:{value:new T.Vector2()}, focus:{value:1},focal:{value:.05},fstop:{value:4},sensor:{value:.036}}
  const pass=new T.Mesh(new T.PlaneGeometry(2,2),new T.ShaderMaterial({
    uniforms, vertexShader:'varying vec2 tex;void main(){tex=uv;gl_Position=vec4(position.xy,0.,1.);}',
    fragmentShader,depthTest:false,depthWrite:false
  }))
  function resize(w=384){
    renderer.setSize(w,w*9/16,false)
    target.setSize(2*w,2*w*9/16)
  }
  resize()
  const gl=renderer.getContext()
  const info=gl.getExtension('WEBGL_debug_renderer_info')
  const gpu=info ? gl.getParameter(info.UNMASKED_RENDERER_WEBGL) : gl.getParameter(gl.RENDERER)

  async function load(shot) {
    const packed=Uint8Array.fromBase64 ? Uint8Array.fromBase64(shot.mesh) :
      Uint8Array.from(atob(shot.mesh),x=>x.charCodeAt(0))
    const stream=new Blob([packed]).stream().pipeThrough(new DecompressionStream('gzip'))
    const buffer=await new Response(stream).arrayBuffer()
    const {scene} = await new GLTFLoader().parseAsync(buffer,'')
    const byId=new Map()
    scene.traverse(obj=>{
      if(obj.userData.previsId) byId.set(obj.userData.previsId,obj)
      if(obj.isMesh) {
        obj.receiveShadow=true
        obj.castShadow=true
        obj.material.shadowSide=T.BackSide
      }
    })
    if(!byId.has('stage')||byId.size!==shot.track.moving+1)throw Error('预演对象标识不完整')
    const lights=[]
    for (const l of shot.track.lights) {
      const matrix=new T.Matrix4().fromArray(l.matrix)
      const tint=l.kelvin<5000?new T.Color(1.21,.9,.695):new T.Color(1.02,.94,.89)
      const lamp=new T.SpotLight(tint,l.power/Math.PI,0,1.15,.89,2)
      lamp.position.setFromMatrixPosition(matrix)
      lamp.target.position.set(0,0,-1).applyMatrix4(matrix)
      lamp.castShadow=true
      if(l.size>1)lamp.intensity*=.64
      const res=l.power>200?2048:1024
      lamp.shadow.mapSize.set(res,res)
      lamp.shadow.camera.near=l.power>200?1.2:.34
      lamp.shadow.camera.far=12
      lamp.shadow.focus=.74
      lamp.shadow.normalBias=.006
      lamp.shadow.bias=-.00035
      lamp.shadow.radius=l.power>200?13:8
      lamp.shadow.blurSamples=10
      lamp.shadow.intensity=.9
      lights.push(lamp)
      scene.add(lamp,lamp.target)
    }
    scene.add(new T.HemisphereLight(new T.Color(1.04,.86,.75),new T.Color(1,.63,.4),1.04))
    function pose(index) {
      const frame=shot.track.frames[index]
      camera.matrix.fromArray(frame.camera)
      camera.matrixWorldNeedsUpdate=true
      camera.updateMatrixWorld(true)
      camera.projectionMatrix.fromArray(frame.projection)
      camera.projectionMatrixInverse.copy(camera.projectionMatrix).invert()
      for(const [id,data] of Object.entries(frame.transforms)){
        const obj=byId.get(id)
        obj.matrixAutoUpdate=false
        obj.matrix.fromArray(data.matrix)
        obj.matrixWorldNeedsUpdate=true
        obj.updateMatrixWorld(true)
      }
      uniforms.focus.value=frame.focus
      uniforms.focal.value=shot.camera.lens*.001
      uniforms.sensor.value=shot.track.sensor*.001
      uniforms.fstop.value=shot.track.fstop
      uniforms.planes.value.set(-frame.projection[14]/2,(1-frame.projection[10])/2)
    }
    function draw(index) {
      pose(index)
      renderer.setRenderTarget(target)
      renderer.render(scene,camera)
      renderer.setRenderTarget(null)
      renderer.render(pass,screen)
      // 固定布景只需生成一次阴影，动态镜头每帧更新。
      if(!shot.track.moving)for(const l of lights)l.shadow.autoUpdate=false
    }
    function audit(){
      let worst=0,points=0,moving=0
      const test=(world,[u,v])=>{
        const p=world.project(camera)
        worst=Math.max(worst,Math.hypot((p.x+1)*640-u,(1-p.y)*360-v))
        points++
      }
      for (const [i,f] of shot.track.frames.entries()){
        pose(i)
        if(!f.checks.length)throw Error('缺少静态投影检查点')
        for(const [point,uv] of f.checks)test(new T.Vector3(...point),uv)
        for (const [id,t] of Object.entries(f.transforms)){
          if(!t.uv)throw Error('运动标记点出画')
          test(byId.get(id).localToWorld(new T.Vector3(...t.point)),t.uv)
          moving++
        }
      }
      return {points,moving,worst}
    }
    return {draw,audit}
  }
  function sync(){
    const b=new Uint8Array(4)
    gl.readPixels(0,0,1,1,gl.RGBA,gl.UNSIGNED_BYTE,b)
    if(gl.getError()!==gl.NO_ERROR||gl.isContextLost())throw Error('WebGL 上下文异常')
  }
  return {load,resize,gpu,sync}
}
