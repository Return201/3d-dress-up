import assert from 'node:assert/strict';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';

const exe=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
try{
 const p=await browser.newPage({viewport:{width:1360,height:880},offline:true});
 const errors=[];
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,380))});
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await p.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
 await p.waitForFunction(()=>window.qa&&document.querySelector('#loading').hidden);
 const click=sel=>p.locator(sel).click({timeout:5500});
 const choose=(key,index)=>click('[data-'+key+'="'+index+'"]');
 const read=()=>p.evaluate(()=>qa.read());
 const geometry=()=>p.evaluate(()=>{
   const {figure,legs}=qa.asset;
   const worn=['Shoe_','Loafer_','RedHeel_','BareFoot_'].map(prefix=>
     figure.children.filter(o=>o.name.startsWith('SM_'+prefix)).length);
   const both=legs.map((leg,i)=>{
     const sock=leg.layer.getObjectByName('SM_FootSilk_'+i);
     const raised=leg.layer.getObjectByName('SM_InstepSilk_'+i);
     const g=leg.fabric.geometry;
     const rim=new Set();
     if(raised.visible||sock.visible){
       const {uv,position}=(raised.visible?raised:sock).geometry.attributes;
       for(let j=0;j<uv.count;j++){
         if(Math.abs(uv.getY(j)*144-119)>.001)continue;
         const i=Math.round(uv.getX(j)*80)%80,k=(119*3*80+i)*2;
         const a=g.attributes.position;
         if(Math.hypot(a.getX(k)-position.getX(j),a.getY(k)-position.getY(j),
              a.getZ(k)-position.getZ(j))<1e-6)rim.add(i);
       }
     }
     // The long skirt trims the upper leg independently of the ankle.
     const skin=leg.body.geometry;
     const trimmed=!skin.index.array.some(v=>skin.attributes.position.getY(v)<.196);
     const insert=figure.getObjectByName('SM_Instep_'+i)||figure.getObjectByName('SM_BareFoot_'+i);
     let skinJoin=0;
     if(insert){
       const xyz=(a,v)=>[a.getX(v),a.getY(v),a.getZ(v)].map(x=>Math.round(1e6*x)).join(',');
       const seam=new Set(),pos=skin.attributes.position;
       for(const v of skin.index.array)if(pos.getY(v)<.22)seam.add(xyz(pos,v));
       const p=insert.geometry.attributes.position;
       for(let v=0;v<p.count;v++)if(seam.delete(xyz(p,v)))skinJoin++;
     }
     return {trimmed,rim:rim.size,skinJoin,stretch:leg.mat.uniforms.elevated.value,
       rows:Math.min(g.drawRange.count,g.index.count),
       silk:leg.layer.visible,cover:sock.visible,raised:raised.visible,
       instep:!!figure.getObjectByName('SM_Instep_'+i),
       sameMaterial:sock.material===leg.mat&&raised.material===leg.mat};
   });
   return {worn,both};
 });
 const initial=await geometry();
 const check=async(shoe,torn=false)=>{
   const {worn,both}=await geometry();
   assert.equal((await read()).outfit.shoes[0],shoe);
   assert.deepEqual(worn,worn.map((_,i)=>i===Math.min(3,shoe)?2:0));
   both.forEach(({trimmed,rim,skinJoin,stretch,rows,silk,cover,raised,instep,sameMaterial},i)=>{
     assert.equal(silk,shoe!==3);
     assert.equal(cover,shoe===4);
     assert(sameMaterial);
     assert.equal(raised,shoe===2);
     assert.equal(instep,shoe===2);
     assert.equal(trimmed,shoe>=2);
     assert.equal(stretch,+(shoe===2));
     assert.equal(skinJoin,shoe>=2?[50,48][i]:0);
     assert.equal(rim,shoe===2||shoe===4?80:0);
     if(!torn)assert.equal(rows,shoe>=2?119*3*80*6:initial.both[i].rows);
   });
 };
 await choose('slot','shoes');
 await p.waitForFunction(()=>[...document.querySelectorAll('#rack img')].every(img=>img.naturalWidth>0));
 assert.equal(await p.locator('#rack img').count(),5);
 await choose('tone',4);await choose('finish',6);
 for(const shoe of [3,4,2,1]){
   await choose('item',shoe);await check(shoe);
   assert.equal(await p.locator('#itemDetails').isVisible(),shoe<2);
   assert.equal(await p.locator('#soleView').isVisible(),shoe===2);
   if(shoe===3)assert.match(await p.locator('#shoeNote').innerText(),/24 cm/);
   if(shoe===2||shoe===3){
     // Verify the GLB embedded in the offline page, including all of the
     // pump's material groups. Each foot has a slight outward turn.
     const spans=await p.evaluate(shoe=>[0,1].map(side=>{
       const name=(shoe===2?'SM_RedHeel_':'SM_BareFoot_')+side;
       const turn=shoe===2?(2*side-1)*.107:0;
       let lo=Infinity,hi=-Infinity;
       qa.asset.figure.getObjectByName(name).traverse(part=>{
         if(!part.isMesh)return;
         const p=part.geometry.attributes.position;
         for(let j=0;j<p.count;j++){
           const d=p.getZ(j)+turn*p.getX(j);
           lo=Math.min(lo,d);
           hi=Math.max(hi,d);
         }
       });
       return 1000*(hi-lo)/Math.hypot(1,turn);
     }),shoe);
     for(const mm of spans)assert(Math.abs(mm-(shoe===2?252.56:240))<.15,mm);
   }
   if(shoe===2){
     assert.deepEqual((await read()).outfit.shoes,[2,0,0]);
     assert.match(await p.locator('#shoeNote').innerText(),/CN 240 \/ IT 38 .*6 cm/);
     await click('#soleView');
     const {zoom,yaw}=await read();
     assert(zoom>2&&yaw>Math.PI/2);
     await click('#fit');
   }
 }
 assert.deepEqual((await read()).outfit.shoes,[1,4,6]);
 console.log('PASS five footwear choices, matching foot masks, sole view and remembered dye');
 await choose('item',3);await choose('page','hosiery');
 assert(await p.isChecked('#skinOnly')&&(await read()).comparing);
 await choose('slot','shoes');await check(3);
 await choose('page','hosiery');await choose('denier',40);await check(4);
 assert(!(await p.isChecked('#skinOnly'))&&!(await read()).comparing);
 await choose('color',2);await click('#pin');await click('#pin');await choose('kind',1);
 const {x,y}=await p.evaluate(()=>qa.displayPos(34,.12,1));
 await p.mouse.move(x,y);await p.mouse.down();await p.mouse.move(x+71,y,{steps:3});await p.mouse.up();
 await p.waitForFunction(()=>qa.read().cuts.length===1&&!qa.read().reb);
 const before=await read(),damaged=await geometry();
 await choose('slot','shoes');
 for(const shoe of [3,2,0,4]){
   await choose('item',shoe);await check(shoe,true);
   assert.deepEqual((await read()).cuts,before.cuts);
 }
 assert.deepEqual(await geometry(),damaged);
 await choose('page','hosiery');
 const after=await read();
 for(const k of ['dyeIndex','denier','cuts'])assert.deepEqual(after[k],before[k]);
 await click('#undo');assert.equal((await read()).cuts.length,0);await check(4);
 console.log('PASS bare skin, full toe coverage, material changes, tear persistence and undo');
 await click('#fit');await p.setViewportSize({width:390,height:844});
 await choose('slot','dress');await choose('item',1);await choose('slot','shoes');
 for(const shoe of [3,4,2]){
   await choose('item',shoe);await check(shoe);
   assert.equal((await read()).outfit.dress[0],1);
   assert.equal(await p.locator('#rack [aria-pressed=true]').getAttribute('data-item'),String(shoe));
 }
 await click('#soleView');assert((await read()).yaw>Math.PI/2);
 await click('#resetLook');await check(0);
 assert.deepEqual(errors,[]);
 console.log('PASS mobile shoes with long dress, reset and offline loading');
}finally{await browser.close()}
