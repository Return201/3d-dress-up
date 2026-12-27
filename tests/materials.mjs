import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {mkdir} from 'node:fs/promises';
import {yarns} from '../src/textiles.js';
await mkdir('work',{recursive:true});
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
try{
const p=await browser.newPage({viewport:{width:1440,height:950},offline:true});
const errors=[];
p.on('pageerror',e=>{console.log(e);errors.push(e.message)});
p.on('console',m=>{if(m.type()==='error'){errors.push(m.text());console.log(m.text().slice(0,480))}});
p.on('request',r=>{if(r.url().startsWith('http'))errors.push(r.url())});
await p.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
await p.waitForFunction(()=>!!window.qa,null,{timeout:25000});
await p.locator('[data-page="hosiery"]').click();
const snap=async(name,clip)=>{await p.waitForTimeout(230);await p.screenshot({path:'work/'+name+'.png',clip})};
const read=()=>p.evaluate(()=>qa.read());
const click=s=>p.locator(s).click();
const style=(group,value)=>click('[data-'+group+'="'+value+'"]');
await click('#legs');
const {W,H}=await read();
const pt=await p.evaluate(()=>qa.displayPos(34,.05,1));
await style('kind',1);
await p.mouse.move(pt.x,pt.y);await p.mouse.down();await p.mouse.move(pt.x+63,pt.y-12,{steps:5});await p.mouse.up();
await p.waitForFunction(()=>qa.read().cuts.length&&!qa.read().reb,null,{timeout:6000});
await p.waitForTimeout(990);
await snap('baseTear');
const hole=(await read()).cuts[0];
const z=(await read()).zoom;
await click('#detail');
const centered=await p.evaluate(()=>{
  const c=qa.read().cuts[0],attr=qa.asset.legs[c.side].fabric.geometry.getAttribute('position');
  const uv=qa.asset.legs[c.side].fabric.geometry.getAttribute('uv');
  const id=c.j*160+c.i*2;
  const left=qa.asset.focus(c.i/80,uv.getY(id)*70,c.side).pos.fromBufferAttribute(attr,id-1);
  const right=left.clone().fromBufferAttribute(attr,id);
  return qa.project(left.lerp(right,.5));
});
assert(Math.hypot(centered.x-W/2,centered.y-H/2)<1);
await snap('focusTear');
await click('#detail');
assert.equal((await read()).zoom,z);
const anchor={x:pt.x+(pt.x-W/2)/(10/z-1),y:pt.y+(pt.y-H/2)/(10/z-1)};
await p.mouse.move(anchor.x,anchor.y);await p.mouse.wheel(0,-Math.log(10/z)/.0013);
await p.waitForTimeout(210);
const clip={x:Math.round(W/2-219),y:42,width:438,height:H-84};
console.log('zoom',await read());
let ranges=[];
for(const {d} of yarns){
 await style('denier',d);
 const q=await read(),e=q.edges[1];
 assert.equal(q.denier,d);
 assert.equal(q.cuts[0].j,hole.j);assert.equal(q.cuts[0].scale,hole.scale);
 assert.equal(e.rungs>0,d<=40);
 assert(e.rows>0);
 ranges.push(q.range);
 console.log(d,e);
 await snap('black'+d,clip);
}
assert(ranges.every((v,i)=>!i||v>ranges[i-1]));
for(const [ix,name] of [[4,'ivory'],[3,'natural']]){
  await style('color',ix);
  for(const {d} of yarns){
    await style('denier',d);
    await snap(name+d,clip);
  }
}
await style('denier',20);await style('color',0);
await snap('texture');
await click('#undo');assert.equal((await read()).edges[1].rows,0);
assert.deepEqual(errors,[]);
console.log('PASS 8 densities with changing resistance, ladder geometry, 3 dye profiles and undo');
}finally{await browser.close()}
