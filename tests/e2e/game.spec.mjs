import {test} from '@playwright/test'
import assert from 'node:assert/strict'
import {cpSync,mkdtempSync,rmSync} from 'node:fs'
import {resolve} from 'node:path'
import {createServer} from 'vite'

for (const hmr of [false,true]) test(hmr?'swap model and texture without resetting gameplay':'render and steer',async({page:p},info)=>{
 // Run a private Vite instance on a free port. Never mutate the developer's art.
 const root=mkdtempSync(resolve('.game-test-'))
 let server
 try{
 for(const item of ['src','index.html','tsconfig.json']) cpSync(item,resolve(root,item),{recursive:true})
 server=await createServer({root,configFile:false,envFile:false,server:{host:'127.0.0.1',port:0},logLevel:'error'})
 await server.listen()
 const errors=[]
 if(process.env.DEVTOOLS_PROBE==='1'){const {attachDevtools}=await import('threejs-devtools-mcp/playwright');await attachDevtools(p,{connect:false})}
 p.on('pageerror',e=>{errors.push(e.message);console.error(e)})
 p.on('console',m=>{if(m.type()==='error'||/validation error|invalid shader/i.test(m.text()))errors.push(m.text());if(['warning','error'].includes(m.type())&&errors.length<5)console.log(m.text().slice(0,800))})
 await p.goto(server.resolvedUrls.local[0]+ '?physics'+(process.env.SOFTWARE_GPU==='1'?'&offscreen':''))
 await p.waitForFunction(()=>window.gameLab?.inspect().frames>=3,null,{timeout:20000})
 const state=await p.evaluate(()=>{gameLab.pause(true);gameLab.steer(2);gameLab.advance(12);return gameLab.inspect()})
 assert(state.x>1)
 assert(state.rigid.y<2 && state.rigid.y>0)
 const tools=await p.evaluate(()=>({nodes:gameLab.scene(),metrics:gameLab.metrics()}))
 assert(tools.nodes.some(o=>o.name==='water') && tools.nodes.some(o=>o.name==='cloth'))
 assert(tools.metrics.triangles>0)
 if(process.env.DEVTOOLS_PROBE==='1'){
   const {waitForScene,threeCall}=await import('threejs-devtools-mcp/playwright')
   await waitForScene(p,{timeout:8000})
   const result=await threeCall(p,'object_details',{name:'player-buoy'})
   console.log('Third-party scene details',result)
   assert(result.visible===true)
 }
 if(hmr){
   const {readFileSync,writeFileSync}=await import('node:fs')
   const {PNG}=await import('pngjs')
   const {NodeIO}=await import('@gltf-transform/core')
   const io=new NodeIO()
   // An invalid GLB must leave gameplay and the last accepted mesh intact.
   const corrupt=resolve(root,'src/art/buoy.glb')
   const original=readFileSync(corrupt)
   try{
     await p.waitForTimeout(350);writeFileSync(corrupt,Buffer.from('invalid glb'))
     await p.waitForFunction(()=>gameLab.inspect().swapFailure!==null)
     const after=await p.evaluate(()=>gameLab.inspect())
     for(const key of ['session','tick','x','score','revision'])assert.equal(after[key],state[key])
   }finally{
     await p.waitForTimeout(350);writeFileSync(corrupt,original)
     await p.waitForFunction(()=>gameLab.inspect().swapFailure===null&&gameLab.inspect().revision>1)
   }
   for(const name of ['src/art/paint.png','src/art/buoy.glb']){
     const file=resolve(root,name)
     const bytes=readFileSync(file)
     let updated
     if(file.endsWith('png')){
       const im=PNG.sync.read(bytes)
       for(let i=0;i<im.data.length;i+=4) im.data[i]=10
       updated=PNG.sync.write(im)
     }else{
       const doc=await io.readBinary(bytes)
       doc.getRoot().listNodes()[0].setScale([1.3,1,1.3])
       updated=await io.writeBinary(doc)
     }
     const change=async data=>{
       const rev=await p.evaluate(()=>gameLab.inspect().revision)
       await p.waitForTimeout(350);writeFileSync(file,data)
       await p.waitForFunction(r=>window.gameLab?.inspect().revision>r,rev,{timeout:5000})
       const after=await p.evaluate(()=>gameLab.inspect())
       for(const key of ['session','tick','x','score']) assert.equal(after[key],state[key])
       console.log(file,after.revision)
     }
     try{await change(updated)}finally{await change(bytes)}
   }
 }
 const contact=await p.evaluate(()=>{gameLab.advance(45);return gameLab.inspect().rigid})
 assert(contact.y>=.22 && contact.y<1.5,'Rigid ball should remain above its collider')
 await p.waitForFunction(f=>gameLab.inspect().frames>f+2,state.frames)
 const {PNG}=await import('pngjs')
 const shot=PNG.sync.read(await p.screenshot({path:info.outputPath('check.png')}))
 const center=shot.data.subarray(shot.width*4*150,shot.width*4*350)
 assert(new Set(center).size>32,'Blank or flat render')
 console.log(state)
 assert.equal(errors.length,0)
 }finally{
   await server?.close()
   rmSync(root,{recursive:true,force:true})
 }
})
