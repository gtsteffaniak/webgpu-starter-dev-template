import {Mesh,PlaneGeometry,MeshStandardNodeMaterial,DoubleSide} from 'three/webgpu'
import {Fn,instanceIndex,vertexIndex,attributeArray,uint,vec4,vec3,uniform,sin,modelViewMatrix,varying,cross} from 'three/tsl'

// Pinned 3D spring mesh. Each invocation reads only the previous buffer.
export function cloth(){
 const n=25,count=n*n,width=1.8,height=1
 const geo=new PlaneGeometry(width,height,n-1,n-1)
 const initial=new Float32Array(count*4)
 for(let i=0;i<count;i++){initial.set([geo.attributes.position.getX(i),geo.attributes.position.getY(i),0,1],i*4)}
 const make=()=>({pos:attributeArray(initial.slice(),'vec4'),vel:attributeArray(new Float32Array(count*4),'vec4')})
 const a=make(),b=make(),rest=attributeArray(initial.slice(),'vec4'),clock=uniform(0)
 const neighbors=i=>{
  const x=i.mod(uint(n)),y=i.div(uint(n))
  return [i.sub(x.min(uint(1))),i.add(uint(n-1).sub(x).min(uint(1))),i.sub(y.min(uint(1)).mul(uint(n))),i.add(uint(n-1).sub(y).min(uint(1)).mul(uint(n)))]
 }
 const pass=(src,dst)=>Fn(()=>{
  const i=instanceIndex, pinned=i.mod(uint(n)).equal(uint(0)), p=src.pos.element(i).xyz
  const displacement=vec3(0,-.00017,sin(clock.mul(8).sub(p.x.mul(4))).mul(.00060)).toVar()
  for(const j of neighbors(i)){
   const delta=src.pos.element(j).xyz.sub(p)
   const len=delta.length().max(.00001)
   const natural=rest.element(j).xyz.sub(rest.element(i).xyz).length()
   displacement.addAssign(delta.mul(len.sub(natural).div(len)).mul(.17))
  }
  // Weak shape recovery keeps a cheap flag stable with no collision solver.
  displacement.addAssign(rest.element(i).xyz.sub(p).mul(.003))
  const v=src.vel.element(i).xyz.mul(.96).add(displacement)
  dst.vel.element(i).assign(pinned.select(vec4(0),vec4(v,0)))
  dst.pos.element(i).assign(pinned.select(rest.element(i),vec4(p.add(v),1)))
 })().compute(count)
 const passes=[pass(a,b),pass(b,a)]
 const material=new MeshStandardNodeMaterial({color:0xe85c43,roughness:.75,side:DoubleSide})
 const i=vertexIndex, [l,r,u,d]=neighbors(i)
 material.positionNode=a.pos.element(i).xyz
 material.normalNode=varying(cross(a.pos.element(r).xyz.sub(a.pos.element(l).xyz),a.pos.element(u).xyz.sub(a.pos.element(d).xyz)).normalize().transformDirection(modelViewMatrix)).normalize()
 const mesh=new Mesh(geo,material)
 mesh.frustumCulled=false
 return {mesh,step(renderer,t){for(let j=0;j<2;j++){clock.value=t+j/60;renderer.compute(passes[j])}}}
}
