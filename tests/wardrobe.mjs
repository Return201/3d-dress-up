import assert from 'node:assert/strict';
import {looks,names,slots,options,tones,signature} from '../src/wardrobe.js';
import {chromium} from 'playwright';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
await mkdir('work',{recursive:true});
const exe=process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe';
const browser=await chromium.launch({executablePath:exe,headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
const errors=[];
try{
 const p=await browser.newPage({viewport:{width:1360,height:880},offline:true});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,380))});
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await p.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
 await p.waitForFunction(()=>window.qa&&document.querySelector('#loading').hidden,null,{timeout:30000});
 const click=s=>p.locator(s).click({timeout:3500});
 const choose=(k,v)=>click('[data-'+k+'="'+v+'"]');
 const snap=async name=>{await p.waitForTimeout(330);await p.screenshot({path:'work/'+name+'.png'})};
 const read=()=>p.evaluate(()=>qa.read());
 const drag=async(pos,dx)=>{await p.mouse.move(pos.x,pos.y);await p.mouse.down();await p.mouse.move(pos.x+dx,pos.y,{steps:3});await p.mouse.up()};
 const verify=async()=>{
   const state=await read();
   const {top:[top],bottom:[skirt],shoes:[shoes]}=state.outfit;
   const actual=await p.evaluate(()=>{
     const {figure,legs}=qa.asset;
     const count=prefix=>figure.children.filter(o=>o.name.startsWith('SM_'+prefix)).length;
     return {top:count('Jacket'),sweater:count('Sweater'),skirt:count('Skirt'),pleat:count('Pleat_'),sash:count('Sash'),shoe:count('Shoe'),loafer:count('Loafer'),red:count('RedHeel_'),skin:count('Face')+count('Hair')+count('Hand_'),legs:legs.length,valid:document.querySelectorAll('#rack img').length>0&&[...document.querySelectorAll('#rack img')].every(i=>i.naturalWidth>0)};
   });
   assert.deepEqual(actual,{top:1-top,sweater:top*4,skirt:1-skirt,pleat:skirt*2,sash:top*(1-skirt),shoe:shoes===0?2:0,loafer:shoes===1?2:0,red:shoes===2?2:0,skin:4,legs:2,valid:true});
 };
 assert((await read()).dressing);
 await snap('Preview');
 for(const [i,look] of looks.entries()){
    await choose('item',i);
    assert.equal(signature((await read()).outfit),signature(look));
    await snap('look'+i);await verify();
 }
 await choose('item',1);
 await click('#spin');await p.waitForTimeout(550);await click('#spin');
 assert((await read()).yaw>.145);
 await click('#fit');
 await choose('page','hosiery');
 await choose('denier',40);await choose('color',2);
 await click('#pin');
 assert.equal(await p.locator('.spot:visible').count(),5);
 assert(await p.evaluate(()=>{const {x,y}=qa.displayPos(10);return qa.rayTest(x,y)?.locked===true}));
 await click('#pin');await choose('kind',1);
 await drag(await p.evaluate(()=>qa.displayPos(34,.12,1)),71);
 await p.waitForFunction(()=>qa.read().cuts.length===1&&!qa.read().reb);
 const before=await read();
 await choose('page','wardrobe');
 await choose('item',3);await choose('item',1);await click('#shuffle');await click('#resetLook');
 await choose('page','hosiery');
 const after=await read();
 for(const k of ['yaw','pitch','zoom','cuts','denier','dyeIndex','kind','mode'])assert.deepEqual(after[k],before[k]);
 await click('#undo');assert.equal((await read()).cuts.length,0);
 await click('#fit');await choose('color',0);await choose('denier',20);
 await choose('page','wardrobe');
 console.log('PASS presets, turntable, coverage, intact camera, interaction and undo history');
 for(const shoe of [2,0,1])for(let n=0;n<4;n++){
   for(const [i,key] of slots.entries()){
     await choose('slot',key);
     await choose('item',key==='shoes'?shoe:(n>>i)&1);
   }
   await verify();
 }
 console.log('PASS 12 independent garment combinations');
 for(const key of slots){
   await choose('slot',key);
   await click('#legs');await snap('close-'+key);await click('#fit');
   for(const t of tones.keys()){
     await choose('tone',t);assert.equal((await read()).outfit[key][1],t);
   }
   await choose('tone',key==='bottom'?3:key==='top'?5:6);
   for(const f of options[key]){
     await choose('finish',f);assert.equal((await read()).outfit[key][2],f);
   }
   await snap('custom-'+key);
 }
 for(let i=0;i<4;i++){
   const prev=signature((await read()).outfit);
   await click('#shuffle');await verify();
   assert.notEqual(signature((await read()).outfit),prev);
 }
 await click('#resetLook');
 assert.equal(signature((await read()).outfit),signature(looks[0]));
 console.log('PASS tone, textile, shuffle, reset');
 await choose('slot','outfit');await choose('item',1);
 for(const [width,height] of [[320,640],[390,844],[768,1024],[844,390],[1120,690],[1440,900]]){
   await p.setViewportSize({width,height});
   for(const key of ['outfit','top','shoes']){
     await choose('slot',key);
     if([320,390,844].includes(width))await snap('ward-'+width+'-'+key);
     const info=await p.evaluate(()=>{
        const box=document.querySelector('aside');
        return {page:document.body.scrollWidth,scroll:box.scrollWidth-box.clientWidth,clip:box.scrollHeight-box.clientHeight,
        overflow:[...document.querySelectorAll('button')].filter(b=>b.offsetHeight&&(b.scrollWidth>b.clientWidth+1||b.scrollHeight>b.clientHeight+2)).map(b=>b.title||b.innerText)};
     });
     console.log('layout',width,key,info);
     assert(info.page<=width&&info.scroll<2);
     assert.deepEqual(info.overflow,[]);
   }
 }
 assert.deepEqual(errors,[]);
 console.log('PASS offline wardrobe and responsive layouts');
}finally{await browser.close()}
