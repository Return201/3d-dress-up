import assert from 'node:assert/strict';
import {mkdir} from 'node:fs/promises';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {chromium} from 'playwright';
import {createOutfits,looks} from '../src/wardrobe.js';

const {top,bottom,shoes}=looks[0],basic={top,bottom,shoes};
const short=[0,0,0],long=[1,0,0],loafer=[1,6,6];
const empty=()=>createOutfits({dress:short,shoes:loafer});
assert.deepEqual(createOutfits().state,basic);
assert.deepEqual(empty().choose('dress',0,0),{top,bottom,shoes:loafer});
assert.deepEqual(empty().choose('top',0,1),{top:[1,0,0],bottom,shoes:loafer});
assert.deepEqual(empty().choose('bottom',0,1),{top,bottom:[1,0,0],shoes:loafer});
const partial=createOutfits({top:[1,3,3]});
partial.choose('dress',0,1);
assert.deepEqual(partial.choose('dress',0,1),{top:[1,3,3],bottom,shoes});
console.log('PASS default, empty and partial history');

await mkdir('work',{recursive:true});
const browser=await chromium.launch({headless:true,
 executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',
 args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
const errors=[];
try{
 const p=await browser.newPage({viewport:{width:1360,height:880},offline:true,hasTouch:true});
 p.on('pageerror',e=>errors.push(e.message));
 p.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,360))});
 p.on('request',r=>{if(/^https?:/.test(r.url()))errors.push(r.url())});
 await p.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
 await p.waitForFunction(()=>window.qa&&document.querySelector('#loading').hidden,null,{timeout:40000});
 const click=selector=>p.locator(selector).click({timeout:6000});
 const pick=(kind,value)=>click('[data-'+kind+'="'+value+'"]');
 const slot=k=>pick('slot',k),item=i=>pick('item',i);
 const snap=async name=>{
   await p.mouse.move(20,80);
   await p.waitForTimeout(300);
   await p.screenshot({path:'work/dress-'+name+'.png'});
 };
 // Inspect what is actually mounted on each click, independently of the state object.
 await p.evaluate(()=>{
   const {figure,legs,closet}=qa.asset;
   const shared=figure.children.filter(o=>/^SM_(Face|Hair|Detail_17)$/.test(o.name));
   const keep=legs.map(l=>[l.body,l.fabric]);
   window.checkDress=()=>{
     const s=qa.read(),{dress,top,bottom,shoes}=s.outfit;
     const meshes=figure.children;
     const count=prefix=>meshes.filter(o=>o.name.startsWith('SM_'+prefix)).length;
     const check=(ok,msg)=>{if(!ok)throw Error(msg+' '+JSON.stringify(s.outfit)+' '+meshes.map(o=>o.name))};
     check(shared.length===3&&shared.every(o=>meshes.includes(o)),'head or hair changed');
     check(legs.every(({body,fabric},i)=>body===keep[i][0]&&fabric===keep[i][1]&&body.visible&&fabric.visible),'legs replaced');
     check(['Shoe_','Loafer_','RedHeel_','BareFoot_'].every((name,i)=>
       count(name)===(Math.min(shoes[0],3)===i?2:0)),'wrong shoes');
     check(count('Instep_')===(shoes[0]===2?2:0),'wrong foot pose');
     check(meshes.every(o=>o.visible&&o.parent===figure)&&new Set(meshes.map(o=>o.name)).size===meshes.length,'duplicate');
     if(dress){
       check(closet.mode==='dress'&&!top&&!bottom,'conflicting state');
       check(meshes.every(o=>/^SM_(Dress_|Face|Hair|Detail_17|Shoe_|Loafer_|RedHeel_|Instep_|BareFoot_)/.test(o.name)),'split clothing under dress');
       const parts=meshes.filter(o=>o.name.startsWith('SM_Dress_'));
       check(parts.length===18&&parts.every(o=>o.material.side===2),'missing or one-sided dress');
       for(const part of ['Strap_L','Strap_R','Trim']){
         const detail=figure.getObjectByName('SM_Dress_'+part);
         check(detail?.geometry.attributes.color&&!detail.material.transparent,'missing or transparent '+part);
       }
       check(count('Dress_Hem_')===1&&count('Dress_Hem_'+dress[0])===1,'wrong lining');
     }else{
       check(closet.mode==='split'&&top&&bottom&&count('Dress_')===0,'missing half or extra dress');
       check(count('Jacket')===1-top[0]&&count('Sweater_')===4*top[0]&&count('Hand_')===2,'wrong top');
       check(count('Skirt')===1-bottom[0]&&count('Pleat_')===2*bottom[0],'wrong skirt');
       check(count('Sash')===top[0]*(1-bottom[0]),'wrong sash');
     }
     const hem=dress?[8,24][dress[0]]:[7,14][bottom[0]];
     check(legs.every(l=>l.mat.uniforms.range.value.x===hem),'wrong hem');
     const rack=[...document.querySelectorAll('#rack [data-item]')];
     check(rack.length>0&&rack.every(b=>!b.disabled&&!b.matches('[aria-disabled=true]')&&getComputedStyle(b).pointerEvents!=='none'),'blocked card');
     if(s.section!=='outfit'){
       const active=s.outfit[s.section];
       for(const b of rack)check((b.getAttribute('aria-pressed')==='true')===(active?.[0]===+b.dataset.item),'stale highlight');
       check(document.querySelector('#pairInfo').hidden===!!active,'wrong summary');
     }
     return {state:s.outfit,mask:legs.map(l=>l.body.geometry.index.count),denier:s.denier,dye:s.dyeIndex};
   };
 });
 const masks=new Map();
 const verify=async expected=>{
   const r=await p.evaluate(()=>checkDress());
   assert.deepEqual(r.state,expected);
   const n=(expected.dress?2+expected.dress[0]:expected.bottom[0])+(expected.shoes[0]>=2?4:0);
   if(masks.has(n))assert.deepEqual(r.mask,masks.get(n));
   masks.set(n,r.mask);
   assert(r.mask.every(x=>x>0));
   assert.deepEqual([r.denier,r.dye],[20,0]);
 };
 await verify(basic);
 await slot('top');await click('#legs');
 assert(await p.evaluate(()=>qa.read().zoom>1.5));
 await p.evaluate(()=>{
   window.zoomSamples=[];
   const track=()=>{
     zoomSamples.push(qa.read().zoom);
     if(qa.read().zoom!==1)requestAnimationFrame(track);
   };
   track();
 });
 await slot('dress');
 await p.waitForFunction(()=>qa.read().zoom===1);
 assert(await p.evaluate(()=>zoomSamples.every((v,i)=>i===0||v<=zoomSamples[i-1])));
 await verify(basic);await snap('idle');
 assert(await p.evaluate(()=>[...document.querySelectorAll('#rack img')].every(im=>im.naturalWidth>0)));
 await item(0);await verify({dress:short,shoes});await snap('short');
 await item(1);await verify({dress:long,shoes});await snap('long');
 await item(1);await verify(basic);
 // Start with a nonpreset split pair including the extra sash.
 await slot('top');await item(1);await pick('tone',3);await pick('finish',3);
 await slot('bottom');await pick('tone',4);await pick('finish',1);
 await slot('shoes');await item(1);await pick('tone',6);await pick('finish',6);
 const previous={top:[1,3,3],bottom:[0,4,1],shoes:loafer};
 await verify(previous);
 await slot('dress');await item(0);await verify({dress:short,shoes:loafer});
 console.log('PASS 1 split to dress and full framing');
 for(const k of ['top','bottom']){
   await slot(k);await verify({dress:short,shoes:loafer});
   assert.equal(await p.locator('#rack [aria-pressed=true]').count(),0);
   if(k==='top')await snap('restore');
 }
 await slot('dress');await item(1);await verify({dress:long,shoes:loafer});
 await pick('tone',5);await pick('finish',4);
 await item(0);await verify({dress:short,shoes:loafer});
 await item(1);await verify({dress:[1,5,4],shoes:loafer});
 console.log('PASS 2 dress replacement, one lining and independent colours');
 await item(1);await verify(previous);
 console.log('PASS 3 same dress restores both shapes, dye, finish, and sash');
 await item(0);await slot('top');await item(0);
 const switched={...previous,top:[0,3,3]};
 await verify(switched);
 console.log('PASS 4 top exits dress and restores bottom');
 await slot('dress');await item(1);await slot('bottom');await item(1);
 const pair={...switched,bottom:[1,4,1]};
 await verify(pair);
 console.log('PASS 5 bottom exits dress and restores top');
 for(const mask of [0,1,2,3])assert(masks.has(mask));
 for(const side of [0,1])assert.equal(new Set([...masks.values()].map(m=>m[side])).size,4);
 await slot('dress');await item(0);await slot('shoes');await item(0);
 const pump=[0,6,6];
 await verify({dress:short,shoes:pump});
 await item(2);await verify({dress:short,shoes:[2,0,0]});
 await item(4);await verify({dress:short,shoes:[4,0,0]});
 await item(0);await verify({dress:short,shoes:pump});
 await slot('top');await item(0);await verify({...pair,shoes:pump});
 await slot('dress');await item(1);await slot('bottom');await item(1);await verify({...pair,shoes:pump});
 console.log('PASS both leg masks, shoe change in dress and reselecting remembered halves');
 await click('#resetLook');await verify(basic);
 const count=await p.evaluate(()=>{
   let total=0;
   function swap(slot,i){
     document.querySelector('[data-slot="'+slot+'"]').click();
     document.querySelector('[data-item="'+i+'"]').click();
     checkDress();
     total++;
   }
   for(let n=0;n<30;n++){
     swap('dress',0);swap('top',n%2);swap('dress',1);swap('bottom',n%2);
   }
   swap('dress',1);
   return total;
 });
 await p.waitForTimeout(550);
 await verify({dress:[1,5,4],shoes});
 console.log('PASS',count,'immediate changes and delayed final state');
 await click('#shuffle');assert((await p.evaluate(()=>checkDress())).state.top);
 await click('#resetLook');await verify(basic);
 await item(0);await slot('outfit');await item(1);
 await verify({top:[1,0,0],bottom:[1,0,0],shoes:[1,0,0]});
 await pick('page','hosiery');await pick('denier',40);await pick('color',2);
 await pick('page','wardrobe');await slot('dress');
 for(const i of [0,1,1]){
   await item(i);
   const r=await p.evaluate(()=>checkDress());
   assert.deepEqual([r.denier,r.dye],[40,2]);
 }
 await pick('page','hosiery');await pick('denier',20);await pick('color',0);
 await pick('page','wardrobe');
 await click('#resetLook');await slot('dress');
 for(const [width,height] of [[390,844],[320,640],[768,1024],[844,390],[1120,690]]){
   await p.setViewportSize({width,height});
   if(width===390)await snap('mobile-idle');
   await p.locator('[data-item="0"]').tap();
   await verify({dress:short,shoes});
   if(width===390)await snap('mobile');
   const broken=await p.evaluate(()=>{
     const aside=document.querySelector('aside');
     return document.body.scrollWidth>innerWidth||aside.scrollWidth>aside.clientWidth+1||
       [...document.querySelectorAll('#wardrobe button')].some(b=>b.offsetHeight&&b.scrollWidth>b.clientWidth+1);
   });
   assert.equal(broken,false,'overflow '+width);
   await p.locator('[data-slot=bottom]').tap();await verify({dress:short,shoes});
   await p.locator('[data-item="0"]').tap();await verify(basic);
   await p.locator('[data-slot=dress]').tap();
 }
 assert.deepEqual(errors,[]);
 console.log('PASS presets, shuffle, reset, offline previews and touch layouts');
}finally{await browser.close()}
