import {Mesh,PlaneGeometry,MeshStandardNodeMaterial,DoubleSide} from 'three/webgpu'
import {Fn,instanceIndex,vertexIndex,attributeArray,uint,vec4,vec3,uniform,sin,positionLocal,modelViewMatrix,varying} from 'three/tsl'

// Two scalar fields per vertex: normal displacement and velocity. Fixed 60 Hz.
export function sheet(flag){
  const n=flag?25:65, count=n*n, width=flag?1.8:18, height=flag?1:18
  const a=attributeArray(new Float32Array(count*4),'vec4')
  const b=attributeArray(new Float32Array(count*4),'vec4')
  const clock=uniform(0), wake=uniform(0)
  const pass=(src,dst)=>Fn(()=>{
    const i=instanceIndex, x=i.mod(uint(n)), y=i.div(uint(n))
    const at=j=>src.element(j).x
    const l=at(i.sub(x.min(uint(1)))), r=at(i.add(uint(n-1).sub(x).min(uint(1))))
    const u=at(i.sub(y.min(uint(1)).mul(uint(n)))), d=at(i.add(uint(n-1).sub(y).min(uint(1)).mul(uint(n))))
    const h=at(i), lap=l.add(r).add(u).add(d).sub(h.mul(4))
    const wind=sin(clock.mul(6).sub(x.toFloat().mul(.32)).add(y.toFloat().mul(.08)))
    const force=flag?wind.mul(.005):y.equal(uint(39)).and(x.equal(wake.toUint())).select(.021,wind.mul(.00045))
    const v=src.element(i).y.mul(flag?.94:.977).add(lap.mul(.22)).add(force).sub(h.mul(flag?.018:.002))
    const pinned=flag?x.equal(uint(0)):x.equal(uint(0)).or(y.equal(uint(0))).or(x.equal(uint(n-1))).or(y.equal(uint(n-1)))
    dst.element(i).assign(pinned.select(vec4(0),vec4(h.add(v),v,l.sub(r).mul((n-1)/(2*width)),d.sub(u).mul((n-1)/(2*height)))))
  })().compute(count)
  const passes=[pass(a,b),pass(b,a)]
  const mat=new MeshStandardNodeMaterial({color:flag?0xff5632:0x087888,roughness:flag?.8:.24,side:DoubleSide})
  const field=a.element(vertexIndex)
  mat.positionNode=positionLocal.add(vec3(0,0,field.x))
  mat.normalNode=varying(vec3(field.z,field.w,1).transformDirection(modelViewMatrix)).normalize()
  const mesh=new Mesh(new PlaneGeometry(width,height,n-1,n-1),mat)
  if(!flag)mesh.rotation.x=-Math.PI/2
  return {mesh,step(renderer,t,x){
    wake.value=Math.round((x/width+.5)*(n-1))
    for(let j=0;j<2;j++){clock.value=t+j/60;renderer.compute(passes[j])}
  }}
}
