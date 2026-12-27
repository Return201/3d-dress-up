import {chromium} from 'playwright';
import assert from 'node:assert/strict';
import {resolve} from 'node:path';
import {pathToFileURL} from 'node:url';
import {yarns,recoil,solveTear} from '../src/textiles.js';

for(const m of yarns)for(const kind of [0,1,2]){
  for(const j of [51,123,224,350])for(const scale of [.24,1,1.72]){
    const rows=solveTear({j,kind,seed:j%71,scale,shear:.5,strain:.7},m,28,70/432,[7,58]);
    assert(rows.length>=3);
    assert.equal(rows[0].w,0);assert.equal(rows.at(-1).w,0);
    assert(rows.every(r=>Number.isFinite(r.w)&&r.r>=0&&r.left>=0&&r.right>=0));
    if(m.d>=60)assert(rows.every(r=>!r.ladder));
    if(j===224&&m.d<=40&&scale>=1){
       assert(rows.some(r=>r.ladder>.8&&r.y<0&&r.w>.02));
       assert(rows.some(r=>r.ladder>.8&&r.y>0&&r.w>.02));
    }
  }
  assert(Math.abs(recoil(m,0))<.00001&&Math.abs(recoil(m,.55)-1)<.01);
}
console.log('PASS 288 bounded profiles and spring settling');
const browser=await chromium.launch({executablePath:process.env.CHROME_PATH||'C:/Program Files/Google/Chrome/Application/chrome.exe',headless:true,args:['--enable-unsafe-swiftshader','--use-angle=swiftshader','--disable-background-networking']});
try{
  const page=await browser.newPage({viewport:{width:1380,height:850},offline:true});
  const errors=[];
  page.on('pageerror',e=>errors.push(e.message));
  page.on('console',m=>{if(m.type()==='error')errors.push(m.text().slice(0,250))});
  await page.goto(pathToFileURL(resolve(process.env.WEAVE_HTML||'outputs/index.html')).href+'#qa');
  await page.waitForFunction(()=>!!window.qa,null,{timeout:22000});
  await page.locator('[data-page="hosiery"]').click();
  const read=()=>page.evaluate(()=>qa.read());
  const click=s=>page.locator(s).click();
  let previous=0;
  for(const {d} of yarns){
    await click('[data-denier="'+d+'"]');
    const start=await page.evaluate(()=>qa.displayPos(36,.12,1));
    const r=await read();
    assert(r.range>previous);previous=r.range;
    await page.mouse.move(start.x,start.y);
    await page.mouse.down();
    await page.mouse.move(start.x+.82*r.range,start.y);
    assert.equal((await read()).state,'pull');
    assert.equal((await read()).cuts.length,0);
    await page.mouse.move(start.x+1.09*r.range,start.y);
    await page.mouse.up();
    await page.waitForFunction(()=>!qa.read().reb);
    const q=await read();
    assert.equal(q.cuts.length,1);
    assert.equal(q.edges[1].rungs>0,d<=40);
    console.log('PASS',d+'D',Math.round(q.range)+'px',q.edges[1]);
    await click('#undo');
    assert.equal((await read()).cuts.length,0);
  }
  // Seed narrow openings with enough space to be treated as individual
  // cuts, then switch to thick fabrics to stress adjacent edge constraints.
  await click('[data-denier="10"]');
  const stress=await page.evaluate(()=>{
    const a=qa.asset;
    for(let leg=0;leg<2;leg++)
      for(let i=0;i<14;i++){
        const c=a.newCut((i%7)/7,i<7?18:43,i%3,leg);
        c.scale=1.5;c.shear=.58;c.strain=.76;
      }
    a.refresh();qa.view();
    return a.legs.map(l=>[l.cuts.length,l.trim.rolls.geometry.drawRange.count,l.trim.strings.geometry.drawRange.count]);
  });
  console.log('Buffer stress',stress);
  for(const [size,rolls,threads] of stress)assert(size===14&&rolls>24576&&threads>24576);
  for(const d of [5,40,60,100,15]){
    await click('[data-denier="'+d+'"]');
    const valid=await page.evaluate(()=>qa.asset.legs.every(l=>{
      const g=l.trim.rolls.geometry;
      return g.attributes.position.data.array.every(Number.isFinite)&&l.fabric.geometry.attributes.position.array.every(Number.isFinite);
    }));
    assert(valid);
  }
  await click('#reset');assert.equal((await read()).cuts.length,0);
  assert.deepEqual(errors,[]);
  console.log('PASS 28 simultaneous tears, resizing, style changes and reset');
}finally{await browser.close()}
