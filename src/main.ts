import {cloth} from './simulation/cloth.js'
import * as T from 'three/webgpu'
import {sheet} from './sheets.js'
import {attach} from './visual'
import {attachInspector} from './debug/scene'
const hud=document.querySelector('output')!
async function start(){
  const renderer=new T.WebGPURenderer({antialias:true})
  await renderer.init()
  if(!('isWebGPUBackend' in renderer.backend)) throw Error('WebGPU required. Use HTTPS or localhost on a supported device.')
  document.body.append(renderer.domElement)
  const scene=new T.Scene(), camera=new T.PerspectiveCamera(48,1,.1,55)
  scene.background=new T.Color(0xc7e8ee)
  scene.fog=new T.FogExp2(0xc7e8ee,.06)
  function resize(){
    camera.aspect=innerWidth/innerHeight
    camera.position.set(0,5,Math.max(9,6/camera.aspect))
    camera.lookAt(0,0,-.5)
    camera.updateProjectionMatrix()
    renderer.setPixelRatio(Math.min(devicePixelRatio,1.5))
    renderer.setSize(innerWidth,innerHeight)
  }
  resize()
  addEventListener('resize',resize)
  const sun=new T.DirectionalLight(0xfff0cd,3)
  sun.position.set(-4,6,3)
  const player=new T.Group(), visual=attach(player)
  player.name='player-buoy'
  await visual.ready
  player.position.set(0,.28,2)
  const water=sheet(false), flag=cloth()
  flag.mesh.position.set(-3.1,2.45,-3)
  const pole=new T.Mesh(new T.CylinderGeometry(.04,.06,3),new T.MeshStandardMaterial())
  pole.position.set(-4,1.5,-3)
  const ring=new T.Mesh(new T.TorusGeometry(.89,.085,12,48),new T.MeshStandardMaterial({color:0xffac12,emissive:0x9b4800}))
  ring.position.set(0,.45,-6)
  scene.add(sun,new T.HemisphereLight(0xffffee,0x728998,1.6),water.mesh,flag.mesh,pole,player,ring)
  water.mesh.name='water'; flag.mesh.name='cloth'; pole.name='flagpole'; pole.userData.editable=true; ring.name='target-ring'
  const rigid= new URLSearchParams(location.search).has('physics')?await (await import('./simulation/rigid')).createRigidDemo(scene):undefined
  let tick=0,score=0,round=0,v=0,target=0,paused=false,frames=0
  const keys=new Set<string>()
  addEventListener('keydown',e=>keys.add(e.key))
  addEventListener('keyup',e=>keys.delete(e.key))
  addEventListener('blur',()=>keys.clear())
  function steer(x:number){if(Number.isFinite(x)) target=T.MathUtils.clamp(x,-3,3)}
  let pointer:number|undefined
  renderer.domElement.onpointerdown=e=>{pointer=e.pointerId;renderer.domElement.setPointerCapture(e.pointerId);steer(7*(e.clientX/innerWidth-.5))}
  renderer.domElement.onpointermove=e=>{if(pointer===e.pointerId)steer(7*(e.clientX/innerWidth-.5))}
  renderer.domElement.onlostpointercapture=()=>{pointer=undefined}
  function step(){
    steer(target+((+keys.has('ArrowRight'))-(+keys.has('ArrowLeft')))*.16)
    const p=player.position
    v=.78*v+.07*(target-p.x)
    p.x+=v
    player.rotation.z=-v
    visual.update(1/30)
    rigid?.step()
    water.step(renderer,tick/30,p.x)
    flag.step(renderer,tick/30)
    ring.position.z+=.11
    if(ring.position.z>=2){
      if(Math.abs(ring.position.x-p.x)<.65) score++
      ring.position.set([2,-2,1,-1,0][round++%5],.45,-6)
    }
    tick++
    hud.value=score+' / '+round
  }
  let last=performance.now(),debt=0
  const inspector=import.meta.env.DEV?attachInspector(scene,camera,renderer):undefined
  if(import.meta.env.DEV){
    const session=crypto.randomUUID()
    Object.assign(window,{gameLab:Object.freeze({
      ...inspector,
      inspect:()=>({session,tick,frames,paused,score,round,x:player.position.x,target,revision:visual.revision,swapFailure:visual.failure,backend:'WebGPU',rigid:rigid?.inspect()}),
      pause:(value:boolean)=>{paused=value===true},steer,
      advance:(count:number)=>{if(paused && Number.isInteger(count))for(let i=0;i<Math.min(count,120);i++)step()}
    })})
  }
  // Headless CI can lack a WebGPU swap chain. Exercise the same shaders offscreen.
  if(import.meta.env.DEV && location.search.includes('offscreen')){
    const rt=new T.RenderTarget(768,512,{colorSpace:T.SRGBColorSpace})
    renderer.setRenderTarget(rt)
    const out=document.createElement('canvas')
    out.width=768
    out.height=512
    renderer.domElement.replaceWith(out)
    const ctx=out.getContext('2d')!
    let pending=false
    renderer.setAnimationLoop(async()=>{
      if(pending)return
      pending=true
      if(!paused)step()
      renderer.render(scene,camera)
      inspector?.sample()
      const bytes=await renderer.readRenderTargetPixelsAsync(rt,0,0,768,512)
      const data=ctx.createImageData(768,512)
      data.data.set(new Uint8Array(bytes.buffer,bytes.byteOffset,bytes.byteLength))
      ctx.putImageData(data,0,0)
      frames++
      pending=false
    })
    return
  }
  renderer.setAnimationLoop(()=>{
    const now=performance.now()
    if(!paused)debt+=Math.min(.1,(now-last)/1000)
    last=now
    while(!paused && debt>=1/30){step();debt-=1/30}
    renderer.render(scene,camera)
      inspector?.sample()
    frames++
  })
}
start().catch(e=>{hud.value=String(e);console.error(e)})
