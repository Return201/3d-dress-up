import { chromium } from 'playwright';
import { strict as assert } from 'node:assert';
import { readFile, mkdir } from 'node:fs/promises';
import { resolve } from 'node:path';
import { pathToFileURL } from 'node:url';
const {zones,columns,rows,length}=JSON.parse(await readFile('assets/model.json','utf8'));
const url=pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa';
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-extensions','--disable-background-networking']});
const errs=[];
await mkdir('work',{recursive:true});
async function open(width,height,phone=false){
  const p=await browser.newPage({viewport:{width,height},deviceScaleFactor:1,hasTouch:phone,isMobile:phone,offline:true});
  p.on('pageerror',err=>errs.push(err.message));
  p.on('console',m=>{if(m.type()==='error'){errs.push(m.text());console.log(m.text())}});
  p.on('request',r=>{if(r.url().startsWith('http'))errs.push(r.url())});
  await p.goto(url);
  await p.waitForFunction(()=>window.qa&&document.querySelector('#loading').hidden,null,{timeout:25000});
  await p.locator('[data-page="hosiery"]').click();
  return p;
}
try{
 const p=await open(1280,800);
 const read=()=>p.evaluate(()=>qa.read());
 const click=s=>p.locator(s).click();
 const screen=async s=>{await p.waitForTimeout(270);await p.screenshot({path:'work/'+s+'.png'})};
 const grip=(s,e=.24,side=1)=>p.evaluate(([s,e,side])=>{
    const pos=qa.displayPos(s,e,side),h=qa.rayTest(pos.x,pos.y);
    return {...pos,z:h?.zone,side:h?.side};
 },[s,e,side]);
 const start=async({x,y},dist=55)=>{await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+dist,y,{steps:3})};
 const release=async()=>{await p.mouse.up();await p.waitForFunction(()=>!qa.read().reb,null,{timeout:5000})};
 const drag=async(pt,d)=>{await start(pt,d);await release()};
 console.log('Load',await read());
 assert.equal((await read()).W,1280);assert.equal(await p.locator('.logo,header,h1').count(),0);
 await click('#panelToggle');assert(await p.locator('#controls').isHidden());await click('#panelToggle');assert(await p.locator('#controls').isVisible());
 // Count visible base triangles independently from the exported GLB.
 // The green skirt covers the upper thighs, and the source stockings
 // are replaced by the denser interactive grid.
 const binary=await readFile('assets/form.glb');
 const gltf=JSON.parse(binary.subarray(20,20+binary.readUInt32LE(12)));
 const base=gltf.nodes.filter(n=>n.mesh!==undefined&&!n.name.startsWith('SM_Stocking_'));
 assert.equal(base.length,25);
 // Reconstructed fingers are exported in the motion package. Compare
 // the rendered count with the exported indices of each active surface.
 const {surfaces}=JSON.parse(await readFile('assets/motion.json','utf8'));
 assert.deepEqual(base.filter(n=>surfaces[n.name]).map(n=>n.name).sort(),['SM_Hand_0','SM_Hand_1']);
 const tris=base.reduce((sum,n)=>{
   if(surfaces[n.name])return sum+surfaces[n.name][2]/3;
   return sum+gltf.meshes[n.mesh].primitives.reduce((n,p)=>n+gltf.accessors[p.indices].count/3,0);
 },0);
 function attribute(id,size){
   const a=gltf.accessors[id],view=gltf.bufferViews[a.bufferView];
   const Type={5123:Uint16Array,5125:Uint32Array,5126:Float32Array}[a.componentType];
   assert(!view.byteStride||view.byteStride===size*Type.BYTES_PER_ELEMENT);
   const offset=binary.byteOffset+28+binary.readUInt32LE(12)+(view.byteOffset||0)+(a.byteOffset||0);
   return new Type(binary.buffer,offset,a.count*size);
 }
 const legs=base.filter(n=>n.name.startsWith('SM_Leg_'));
 assert.equal(legs.length,2);
 let hidden=0;
 for(const n of legs){
   const [part]=gltf.meshes[n.mesh].primitives;
   const vertices=attribute(part.attributes.POSITION,3),indices=attribute(part.indices,1);
   for(let j=0;j<indices.length;j+=3){
     const lowest=Math.min(vertices[3*indices[j]+1],vertices[3*indices[j+1]+1],vertices[3*indices[j+2]+1]);
     if(lowest>=.793)hidden++;
   }
 }
 assert(hidden>0);
 assert.equal((await read()).tri,tris-hidden+columns*rows*4*3);
 const m=await p.locator('#callout .marker').boundingBox();
 await start({x:m.x+m.width*.5,y:m.y+m.height*.5},28);
 assert.equal((await read()).state,'pull');await release();
 await click('#pin');await screen('pins');await click('#pin');
 assert((await read()).zoom>1.55);
 for(const side of [0,1])for(const [i,s] of zones.entries()){
   const a=await grip(s,.24,side);
   console.log('Zone',side,i+1,a);
   assert.equal(a.z,i);assert.equal(a.side,side);await start(a,60);
   assert.equal((await read()).state,'pull');
   const amps=await p.evaluate(()=>qa.asset.legs.map(l=>l.mat.uniforms.pick.value.w));
   assert(amps[side]>0);assert.equal(amps[1-side],-1);await release();
   assert.equal((await read()).cuts.length,0);
   assert.equal(await p.evaluate(i=>qa.asset.legs[i].mat.uniforms.pick.value.w,side),-1);
 }
 console.log('PASS both legs with six zones, pull and release');
 await click('#auto');
 await drag(await grip(zones[3]),203);assert.equal((await read()).cuts.length,0);
 await click('#auto');await drag(await grip(zones[3]),203);
 assert.equal((await read()).cuts.length,1);
 await click('#undo');assert.equal((await read()).cuts.length,0);
 for(let k=0;k<3;k++){
   await click('[data-kind="'+k+'"]');const pt=await grip([18,32,46][k],.08,k%2);
   await drag(pt,62);
   const r=await read(),tear=r.cuts.find(c=>c.kind===k);console.log('Tear',tear);
   assert.equal(r.cuts.length,k+1);assert.equal(tear.side,k%2);
 }
 await p.waitForTimeout(1200);await screen('three');
 const ladder=async()=>(await read()).cuts.find(c=>c.kind===2);
 const original=(await ladder()).scale;
 const edge=await p.evaluate(([columns,step])=>{
    const q=qa.read().cuts.find(c=>c.kind===2),j=q.j,i=q.i+1,pos=qa.asset.focus(i/columns,j*step,q.side).pos;
    return qa.project(pos);
 },[columns,length/(rows*3)]);
 await drag(edge,110);
 console.log('Reopen',edge,(await read()).cuts);
 assert.equal((await read()).cuts.length,3);
 assert((await ladder()).scale>original);
 await click('#undo');assert.equal((await ladder()).scale,original);
 await click('#reset');assert.equal((await read()).cuts.length,0);
 for(let i=0;i<5;i++){
   const c=p.locator('[data-color="'+i+'"]');
   await c.click();assert.equal(await p.locator('#colorName').innerText(),await c.getAttribute('aria-label'));
 }
 await p.locator('[data-denier="20"]').press('End');assert.equal((await read()).denier,100);
 await screen('white');
 await p.locator('[data-denier="100"]').press('Home');assert.equal((await read()).denier,5);
 await click('#in');assert((await read()).zoom>1);await click('#out');await click('#fit');
 await drag({x:220,y:320},292);
 assert(Math.abs((await read()).yaw)>2.5);
 await screen('rear');await click('#legs');
 const rear=await grip(zones[2],.18,0);assert.equal(rear.side,0);await drag(rear,48);
 assert.equal((await read()).cuts[0].side,0);await click('#reset');
 await click('#fit');await click('[data-color="0"]');
 await click('[data-denier="20"]');
 await click('#demo');await p.waitForTimeout(1000);await screen('demo');await p.waitForFunction(()=>!document.querySelector('#demo').classList.contains('active'),null,{timeout:6500});
 assert.equal((await read()).cuts.length,1);
 await screen('demoDone');
 console.log('PASS tear, enlarge, undo, reset, controls, camera, demo');
 await p.close();
 const t=await open(390,844,true);
 const phone=await t.evaluate(()=>{
    const find=n=>qa.asset.figure.getObjectByName('SM_'+n);
    const skirt=find('Skirt');
    return {panels:skirt.geometry.attributes.color.count,atlas:!!skirt.material.map,
      coat:find('Jacket').material.map.image.width,face:find('Face').material.map.image.width};
 });
 console.log('Phone vertex colours and maps',phone);
 assert(phone.panels>16000&&!phone.atlas);
 assert.equal(phone.coat,1024);assert(phone.face<=1536);
 const touch=await t.context().newCDPSession(t);
 const send=(type,points)=>touch.send('Input.dispatchTouchEvent',{type,touchPoints:points});
 for(const [width,height] of [[320,640],[390,844],[768,1024],[1440,900],[390,844]]){
   await t.setViewportSize({width,height});await t.waitForTimeout(180);
   const layout=await t.evaluate(()=>({
     page:document.body.scrollWidth,panel:document.querySelector('.panel').getBoundingClientRect().bottom,
     width:innerWidth,over:[...document.querySelectorAll('button')].filter(el=>el.scrollWidth>el.clientWidth+1).map(el=>el.id||el.innerText)
   }));
   console.log('Layout',width,height,layout);
   assert(layout.page<=width+1&&layout.panel<=height+3);assert.equal(layout.over.length,0);
 }
 await t.screenshot({path:'work/phone.png'});
 const pt=await t.evaluate(()=>qa.displayPos(43,.26));
 await send('touchStart',[{...pt,id:1}]);
 await send('touchMove',[{x:pt.x+89,y:pt.y,id:1}]);
 await send('touchEnd',[]);
 await t.waitForFunction(()=>!qa.read().reb,null,{timeout:5000});
 const mobile=await t.evaluate(()=>qa.read());console.log('Touch',mobile);assert.equal(mobile.cuts.length,1);
 await t.locator('#detail').tap();
 assert((await t.evaluate(()=>qa.read().zoom))>3);
 await t.locator('[data-denier="100"]').tap();
 assert.equal(await t.evaluate(()=>qa.read().edges[1].rungs),0);
 await t.locator('[data-color="4"]').tap();
 await t.screenshot({path:'work/touch-detail.png'});
 await t.locator('#detail').tap();
 assert.equal(await t.evaluate(()=>qa.read().zoom),1);
 await t.locator('#reset').tap();
 await send('touchStart',[{x:95,y:180,id:1},{x:245,y:180,id:2}]);
 await send('touchMove',[{x:45,y:180,id:1},{x:315,y:180,id:2}]);
 await send('touchEnd',[]);
 assert((await t.evaluate(()=>qa.read().zoom))>1.4);
 assert.equal(await t.evaluate(()=>qa.read().cuts.length),0);
 await t.locator('#fit').tap();
 await t.locator('#panelToggle').tap();
 assert(await t.locator('aside').isHidden());
 await t.locator('#panelToggle').tap();
 assert(await t.locator('aside').isVisible());
 await t.setViewportSize({width:844,height:390});await t.waitForTimeout(300);
 await t.screenshot({path:'work/landscape.png'});
 console.log('PASS touch drag, reset, pinch');
 assert.deepEqual(errs,[]);
 console.log('All offline tests passed');
}finally{await browser.close()}
